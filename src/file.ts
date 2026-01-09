import type { ConfigOptions, ConfigError } from './types'
import { ConfigValidationError, EncryptionError, MigrationError, ConfigParseError } from './types'
import type { PlatformError } from '@effect/platform/Error'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as ParseResult from 'effect/ParseResult'
import * as Option from 'effect/Option'
import * as Either from 'effect/Either'
import * as Scope from 'effect/Scope'
import { FileSystem as FileSystemTag } from '@effect/platform/FileSystem'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import { Path as PathTag } from '@effect/platform/Path'
import type { Path as PathInterface } from '@effect/platform/Path'
import * as crypto from 'node:crypto'

import { deriveKey, encrypt, decrypt } from './crypto'
import { runMigrations } from './migration'

/**
 * 验证值是否为扁平结构
 * 仅允许基本类型、null 和数组
 *
 * @param value - 待验证的值
 * @returns 如果是扁平结构返回 true，否则返回 false
 */
export const isFlatValue = (value: unknown): boolean => {
  if (value === null) {
    return true
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return true
  }
  if (Array.isArray(value)) {
    return value.every(isFlatValue)
  }
  return false
}

/**
 * 原子写入文件选项
 */
export interface WriteFileAtomicOptions {
  /** 文件模式（权限） */
  readonly mode?: number
  /** 是否同步到磁盘 */
  readonly fsync?: boolean
  /** 编码方式 */
  readonly encoding?: BufferEncoding
}

/**
 * 计算字符串的 SHA-256 哈希
 */
const computeHash = (data: string): string => {
  return crypto.createHash('sha256').update(data).digest('hex')
}

/**
 * 读取文件的当前哈希值
 */
const readFileHash = (
  path: string,
): Effect.Effect<string | null, ConfigError, FileSystemInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag

    const exists = yield* fs.exists(path)
    if (!exists) {
      return null
    }

    const content = yield* fs.readFileString(path)
    return computeHash(content)
  })

/**
 * 原子写入文件
 *
 * 使用临时文件 + 原子重命名的方式确保写入的原子性
 * 避免写入失败导致文件损坏
 *
 * @param path - 目标文件路径
 * @param data - 要写入的数据
 * @param options - 写入选项
 * @returns 写入完成的 Effect
 */
export const writeFileAtomic = (
  path: string,
  data: string | Buffer,
  options?: WriteFileAtomicOptions,
): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface | Scope.Scope> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag
    const pathModule = yield* PathTag

    const { mode, fsync, encoding } = options ?? {}

    // 确保目录存在
    const dir = pathModule.dirname(path)
    const dirExists = yield* fs.exists(dir)
    if (!dirExists) {
      yield* fs.makeDirectory(dir, { recursive: true })
    }

    // 创建随机临时文件路径，避免并发冲突
    const randomSuffix = crypto.randomUUID()
    const tmpPath = `${dir}${pathModule.sep}${pathModule.basename(path)}.tmp.${randomSuffix}`

    // 直接写入临时文件
    yield* fs.writeFileString(
      tmpPath,
      typeof data === 'string' ? data : data.toString(encoding ?? 'utf-8'),
    )

    // 原子重命名
    let renameResult = yield* Effect.either(fs.rename(tmpPath, path))

    // Windows 兼容性：如果 rename 失败，使用 copy + remove 作为后备方案
    if (Either.isLeft(renameResult)) {
      const error = renameResult.left

      // 尝试使用 copy + remove 的方式（非原子，但更兼容）
      const copyResult = yield* Effect.either(
        fs.copyFile(tmpPath, path).pipe(
          Effect.zipRight(fs.remove(tmpPath)),
          Effect.mapError(
            (platformError) =>
              new ConfigValidationError({
                message: `复制文件失败: ${String(platformError)}`,
                key: path,
              }),
          ),
        ),
      )

      if (Either.isLeft(copyResult)) {
        // 清理临时文件
        yield* Effect.orElse(Effect.either(fs.remove(tmpPath)), () => {
          return Effect.void
        })

        return yield* Effect.fail(error as ConfigError)
      }
    }

    // 如果需要同步到磁盘，对目录进行 fsync 以确保元数据持久化
    if (fsync) {
      yield* Effect.gen(function* () {
        const dirHandle = yield* fs.open(dir, { flag: 'r' })
        yield* dirHandle.sync
      }).pipe(
        Effect.mapError(
          (platformError) =>
            new ConfigValidationError({
              message: `同步目录到磁盘失败: ${String(platformError)}`,
              key: dir,
            }),
        ),
      )
    }
  })

/**
 * 原子写入文件（带哈希去重）
 *
 * 在写入前检查文件内容是否发生变化，避免不必要的写入
 * 适用于高频写入场景，减少 I/O 操作
 *
 * @param path - 目标文件路径
 * @param data - 要写入的数据
 * @param options - 写入选项
 * @returns 返回是否实际执行了写入
 */
export const writeFileAtomicWithDedup = (
  path: string,
  data: string,
  options?: WriteFileAtomicOptions,
): Effect.Effect<boolean, ConfigError, FileSystemInterface | PathInterface | Scope.Scope> =>
  Effect.gen(function* () {
    // 读取当前文件的哈希
    const currentHash = yield* readFileHash(path)

    // 计算新数据的哈希
    const newHash = computeHash(data)

    // 如果哈希相同，跳过写入
    if (currentHash === newHash) {
      return false
    }

    // 执行原子写入
    yield* writeFileAtomic(path, data, options)

    return true
  })

/**
 * 默认扁平配置值 Schema
 * 仅允许基本类型、null 和数组
 */
const FlatConfigValueSchema: Schema.Schema<any> = Schema.Union(
  Schema.String,
  Schema.Number,
  Schema.Boolean,
  Schema.Null,
  Schema.Array(Schema.Unknown),
)

/**
 * 默认扁平配置 Schema
 * 使用动态键值对，值必须是扁平类型
 */
export const defaultFlatConfigSchema = Schema.Record({
  key: Schema.String,
  value: FlatConfigValueSchema,
})

/**
 * 验证配置对象是否为扁平结构
 *
 * @param config - 配置对象
 * @returns 如果结构无效则返回失败 Effect，错误类型为 ConfigValidationError
 */
const validateFlatStructure = (
  config: Record<string, unknown>,
): Effect.Effect<void, ConfigValidationError> => {
  const entries = Object.entries(config)
  for (const [key, value] of entries) {
    if (!isFlatValue(value)) {
      return Effect.fail(
        new ConfigValidationError({
          message: `配置项 "${key}" 的值必须是扁平结构（基本类型、null 或数组），不支持嵌套对象`,
          key,
          value,
        }),
      )
    }
  }
  return Effect.void
}

/**
 * 获取配置文件的完整路径
 *
 * @param options - 配置选项，包含配置文件名、目录等
 * @returns 返回配置文件的完整路径
 */
export const getConfigPath = (
  options: ConfigOptions<any>,
): Effect.Effect<string, never, PathInterface> =>
  Effect.gen(function* () {
    const path = yield* PathTag
    const cwd = options.cwd ?? '~/.config/app'
    const configName = options.configName ?? 'config'
    const fileExtension = options.fileExtension ?? 'json'
    const dir = path.normalize(cwd)
    return path.join(dir, `${configName}.${fileExtension}`)
  })

/**
 * 从文件加载配置
 *
 * 如果配置文件不存在，返回默认值。
 * 如果文件存在但解析失败，也返回默认值。
 *
 * @template T - 配置类型
 * @param configPath - 配置文件路径
 * @param defaults - 默认配置值
 * @param schema - 可选的配置验证 Schema
 * @param options - 配置选项
 * @returns 返回加载的配置，失败时返回默认值
 */
export const loadConfigFromFile = <T extends Record<string, unknown>>(
  configPath: string,
  defaults: T,
  schema?: Schema.Schema<T>,
  options?: ConfigOptions<T>,
): Effect.Effect<T, ConfigError, FileSystemInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag

    const fileExists = yield* fs.exists(configPath)
    if (!fileExists) {
      return defaults
    }

    let content = yield* fs.readFileString(configPath)

    const shouldDecrypt = options?.encryptionKey !== undefined
    let parsed: Partial<T> & Record<string, unknown>

    if (shouldDecrypt) {
      const encryptedData = yield* Effect.try({
        try: () =>
          JSON.parse(content) as {
            data: string
            iv: string
            authTag: string
            salt: string
          },
        catch: (error) =>
          new ConfigParseError({
            message: `解析加密数据失败: ${error}`,
            content,
          }),
      })

      if (
        !encryptedData.data ||
        !encryptedData.iv ||
        !encryptedData.authTag ||
        !encryptedData.salt
      ) {
        return yield* Effect.fail(
          new EncryptionError({
            message: '加密数据格式无效：缺少必需字段',
            operation: 'decrypt',
          }),
        )
      }

      const salt = Buffer.from(encryptedData.salt, 'hex')
      const { key: keyBuffer } = yield* deriveKey(options.encryptionKey, salt)

      content = yield* decrypt(encryptedData, keyBuffer)
    }

    if (options?.deserialize) {
      parsed = yield* options.deserialize(content)
    } else {
      parsed = yield* Effect.try({
        try: () => JSON.parse(content),
        catch: (error) =>
          new ConfigParseError({
            message: `解析配置失败: ${error}`,
            content,
          }),
      })
    }

    let merged: T = { ...defaults, ...parsed } as T

    if (schema) {
      const decoded = yield* Schema.decodeUnknown(schema)(merged)
      merged = decoded
    }

    yield* validateFlatStructure(merged)

    if (options?.migrations && options?.configVersion) {
      merged = yield* runMigrations(merged, options.configVersion, options.migrations)
      if ((merged as any)._configVersion !== options.configVersion) {
        ;(merged as any)._configVersion = options.configVersion
      }
    }

    return merged as T
  })

/**
 * 保存配置到文件
 *
 * 如果配置文件目录不存在，将自动创建（包括父目录）。
 * 配置以 JSON 格式保存，使用 2 空格缩进。
 *
 * @template T - 配置类型
 * @param configPath - 配置文件路径
 * @param config - 要保存的配置对象
 * @param options - 配置选项
 * @returns 保存完成后的 Effect
 */
export const saveConfigToFile = <T extends Record<string, unknown>>(
  configPath: string,
  config: T,
  options?: ConfigOptions<T>,
): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface | Scope.Scope> =>
  Effect.gen(function* () {
    let content: string

    if (options?.serialize) {
      content = yield* options.serialize(config)
    } else {
      content = yield* Effect.try({
        try: () => JSON.stringify(config, null, 2),
        catch: (error) =>
          new ConfigParseError({
            message: `序列化配置失败: ${error}`,
          }),
      })
    }

    if (options?.encryptionKey !== undefined) {
      const { key: keyBuffer, salt: saltValue } = yield* deriveKey(options.encryptionKey)
      const encrypted = yield* encrypt(content, keyBuffer)

      const encryptedContainer = {
        data: encrypted.data,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        salt: saltValue.toString('hex'),
        _configVersion: config._configVersion || options.configVersion,
      }

      content = yield* Effect.try({
        try: () => JSON.stringify(encryptedContainer, null, 2),
        catch: (error) =>
          new ConfigParseError({
            message: `序列化加密数据失败: ${error}`,
          }),
      })
    }

    // 使用原子写入函数，确保写入安全
    yield* writeFileAtomic(configPath, content, { fsync: false })
  })
