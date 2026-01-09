import type { ConfigOptions, ConfigError } from './types'
import { ConfigValidationError, EncryptionError, MigrationError } from './types'
import type { MigrationFunction } from './types'
import type { PlatformError } from '@effect/platform/Error'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as ParseResult from 'effect/ParseResult'
import * as Option from 'effect/Option'
import * as Either from 'effect/Either'
import { FileSystem as FileSystemTag } from '@effect/platform/FileSystem'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import { Path as PathTag } from '@effect/platform/Path'
import type { Path as PathInterface } from '@effect/platform/Path'
import * as crypto from 'node:crypto'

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
 * 验证值是否为扁平结构
 * 仅允许基本类型、null 和数组
 *
 * @param value - 待验证的值
 * @returns 如果是扁平结构返回 true，否则返回 false
 */
const isFlatValue = (value: unknown): boolean => {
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
 * 从密钥派生 32 字节的 AES-256 密钥
 *
 * @param key - 密钥（字符串或字节数组）
 * @returns 返回 32 字节的密钥 Buffer
 */
const deriveKey = (
  key: string | Uint8Array,
): Effect.Effect<Buffer, EncryptionError> =>
  Effect.gen(function* () {
    const isStringKey = typeof key === 'string'
    const isUint8Key = !isStringKey && key.length === 32

    return yield* Effect.match(
      isStringKey,
      () =>
        Effect.gen(function* () {
          const salt = crypto.randomBytes(16)
          return yield* Effect.try({
            try: () =>
              crypto.pbkdf2Sync(key, salt, 100000, 32, 'sha256'),
            catch: (error) =>
              new EncryptionError({
                message: `密钥派生失败: ${error}`,
                operation: 'deriveKey',
              }),
          })
        }),
      () =>
        Effect.match(
          isUint8Key,
          () => Effect.succeed(Buffer.from(key)),
          () =>
            Effect.fail(
              new EncryptionError({
                message: '密钥长度必须是 32 字节',
                operation: 'deriveKey',
              }),
            ),
        ),
    )
  })
        }),
      () =>
        Effect.match(
          isUint8Key,
          () => Effect.succeed(Buffer.from(key)),
          () =>
            Effect.fail(
              new EncryptionError({
                message: '密钥长度必须是 32 字节',
                operation: 'deriveKey',
              }),
            ),
        ),
    )
  })

/**
 * 加密数据（AES-256-GCM）
 *
 * @param data - 要加密的数据
 * @param key - 32 字节的密钥
 * @returns 返回加密后的对象，包含 data、iv、authTag
 */
const encrypt = (
  data: string,
  key: Buffer,
): Effect.Effect<{ data: string; iv: string; authTag: string }, EncryptionError> =>
  Effect.try({
    try: () => {
      const iv = crypto.randomBytes(12)
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
      let encrypted = cipher.update(data, 'utf8', 'hex')
      encrypted += cipher.final('hex')
      const authTag = cipher.getAuthTag()
      return {
        data: encrypted,
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
      }
    },
    catch: (error) =>
      new EncryptionError({
        message: `加密失败: ${error}`,
        operation: 'encrypt',
      }),
  })

/**
 * 解密数据（AES-256-GCM）
 *
 * @param encryptedData - 加密的数据对象
 * @param key - 32 字节的密钥
 * @returns 返回解密后的字符串
 */
const decrypt = (
  encryptedData: { data: string; iv: string; authTag: string },
  key: Buffer,
): Effect.Effect<string, EncryptionError> =>
  Effect.try({
    try: () => {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(encryptedData.iv, 'hex'),
      )
      decipher.setAuthTag(Buffer.from(encryptedData.authTag, 'hex'))
      let decrypted = decipher.update(encryptedData.data, 'hex', 'utf8')
      decrypted += decipher.final('utf8')
      return decrypted
    },
    catch: (error) =>
      new EncryptionError({
        message: `解密失败: ${error}`,
        operation: 'decrypt',
      }),
  })

/**
 * 执行配置迁移
 *
 * @param oldData - 旧配置数据
 * @param currentVersion - 当前版本
 * @param migrations - 迁移函数映射
 * @returns 迁移后的配置数据
 */
const runMigrations = <T extends Record<string, unknown>>(
  oldData: any,
  currentVersion: string | number | undefined,
  migrations: Record<string | number, MigrationFunction<any>> | undefined,
): Effect.Effect<T, ConfigError> =>
  Effect.gen(function* () {
    if (!currentVersion || !migrations || Object.keys(migrations).length === 0) {
      return oldData as T
    }

    const oldVersion = oldData._configVersion
    if (oldVersion === currentVersion) {
      return oldData as T
    }

    let data: any = { ...oldData }

    const versionKeys = Object.keys(migrations).map((v) => {
      if (typeof v === 'number') {
        return v
      }
      return v.split('.').map(Number)
    })

    const oldVerParts =
      typeof oldVersion === 'number' ? [oldVersion] : oldVersion.toString().split('.').map(Number)
    const currentVerParts =
      typeof currentVersion === 'number'
        ? [currentVersion]
        : currentVersion.toString().split('.').map(Number)

    for (const versionKey of versionKeys) {
      const migrationKey = versionKey.toString()
      const migration = migrations[migrationKey]
      if (!migration) {
        continue
      }

      const migrationVerParts =
        typeof versionKey === 'number' ? [versionKey] : versionKey.toString().split('.').map(Number)

      if (
        compareVersions(migrationVerParts, oldVerParts) > 0 &&
        compareVersions(migrationVerParts, currentVerParts) <= 0
      ) {
        data = yield* migration(data)
        data._configVersion = migrationKey
      }
    }

    return data as T
  })

/**
 * 比较版本号
 * @returns 1 表示 v1 > v2, -1 表示 v1 < v2, 0 表示相等
 */
const compareVersions = (v1: number[], v2: number[]): number => {
  for (let i = 0; i < Math.max(v1.length, v2.length); i++) {
    const n1 = v1[i] ?? 0
    const n2 = v2[i] ?? 0
    if (n1 > n2) return 1
    if (n1 < n2) return -1
  }
  return 0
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
    let parsed: any

    if (shouldDecrypt) {
      if (options?.encryptionKey === undefined) {
        return defaults
      }

      const keyBuffer = yield* deriveKey(options.encryptionKey)
      const encryptedData = JSON.parse(content)

      if (!encryptedData.data || !encryptedData.iv || !encryptedData.authTag) {
        yield* Effect.logError('加密数据格式无效，将使用默认值')
        return defaults
      }

      content = yield* decrypt(encryptedData, keyBuffer)
    }

    if (options?.deserialize) {
      parsed = yield* options.deserialize(content)
    } else {
      parsed = JSON.parse(content)
    }

    let merged: any = { ...defaults, ...parsed }

    if (schema) {
      const decoded = yield* Schema.decodeUnknown(schema)(merged)
      merged = decoded
    }

    const validateResult = yield* Effect.either(validateFlatStructure(merged))
    if (Either.isLeft(validateResult)) {
      const error = validateResult.left

      if (options?.clearInvalidConfig) {
        yield* Effect.logError(`配置验证失败: ${error.message}，清除文件并使用默认值`)
        yield* fs.remove(configPath)
        return defaults
      }

      yield* Effect.logError(`配置验证失败: ${error.message}`)
    }

    if (options?.migrations && options?.configVersion) {
      merged = yield* runMigrations(merged, options.configVersion, options.migrations)
      if (merged._configVersion !== options.configVersion) {
        merged._configVersion = options.configVersion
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
): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag
    const path = yield* PathTag

    const dir = path.dirname(configPath)
    const dirExists = yield* fs.exists(dir)
    if (!dirExists) {
      yield* fs.makeDirectory(dir, { recursive: true })
    }

    let content: string

    if (options?.serialize) {
      content = yield* options.serialize(config)
    } else {
      content = JSON.stringify(config, null, 2)
    }

    if (options?.encryptionKey !== undefined) {
      const keyBuffer = yield* deriveKey(options.encryptionKey)
      const encrypted = yield* encrypt(content, keyBuffer)

      const encryptedContainer = {
        data: encrypted.data,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        salt: crypto.randomBytes(16).toString('hex'),
        _configVersion: config._configVersion || options.configVersion,
      }

      content = JSON.stringify(encryptedContainer, null, 2)
    }

    yield* fs.writeFileString(configPath, content)
  })
