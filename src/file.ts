import type { ConfigOptions } from './types'
import type { ConfigError } from './errors'
import { EncryptionFormatError, FileReadError, FileWriteError } from './errors'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Either from 'effect/Either'
import * as Schedule from 'effect/Schedule'
import { FileSystem as FileSystemTag } from '@effect/platform/FileSystem'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import { Path as PathTag } from '@effect/platform/Path'
import type { Path as PathInterface } from '@effect/platform/Path'
import * as crypto from 'node:crypto'

import {
  deriveKeyFromRedacted,
  encrypt,
  decrypt,
  detectEncryptionMode,
  createFullEncryptionContainer,
  createFieldEncryptionContainer,
} from './crypto'
import { getSensitiveFieldPaths, encryptFields, decryptFields } from './sensitive'
import { parseJsonObject, jsonSerialize } from './json-utils'
import { validateConfigForSave } from './validation'
import { configMigrationPipeline } from './migration'

/**
 * 判断值是否为扁平结构
 *
 * 扁平结构指基本类型、null 或仅包含扁平值的数组，不包含嵌套对象。
 *
 * @param value - 要检查的值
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

export interface WriteFileAtomicOptions {
  readonly mode?: number
  readonly fsync?: boolean
  readonly encoding?: BufferEncoding
}

/**
 * 计算数据的 SHA256 哈希值
 *
 * @param data - 要计算哈希的字符串数据
 * @returns 十六进制格式的哈希值
 */
const computeHash = (data: string): string => {
  return crypto.createHash('sha256').update(data).digest('hex')
}

/**
 * 读取文件的哈希值
 *
 * @param path - 文件路径
 * @returns 文件内容的 SHA256 哈希值，文件不存在时返回 null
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
 * 原子性地写入文件
 *
 * 通过先写入临时文件再重命名的方式实现原子性写入，
 * 确保文件系统在写入过程中始终处于一致状态。
 *
 * @param path - 目标文件路径
 * @param data - 要写入的数据
 * @param options - 写入选项
 * @param options.mode - 文件权限模式
 * @param options.fsync - 是否同步到磁盘
 * @param options.encoding - 文件编码
 * @returns 写入操作的 Effect
 */
export const writeFileAtomic = (
  path: string,
  data: string | Buffer,
  options?: WriteFileAtomicOptions,
): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag
    const pathModule = yield* PathTag

    const { fsync, encoding } = options ?? {}

    // 获取目录并确保存在
    const dir = pathModule.dirname(path)
    const dirExists = yield* fs.exists(dir)
    if (!dirExists) {
      yield* fs.makeDirectory(dir, { recursive: true })
    }

    // 创建临时文件路径
    const randomSuffix = crypto.randomUUID()
    const tmpPath = `${dir}${pathModule.sep}${pathModule.basename(path)}.tmp.${randomSuffix}`

    // 写入临时文件
    yield* fs.writeFileString(
      tmpPath,
      typeof data === 'string' ? data : data.toString(encoding ?? 'utf-8'),
    )

    // 尝试重命名临时文件
    let renameResult = yield* Effect.either(fs.rename(tmpPath, path))

    // 如果重命名失败（可能是跨设备操作），尝试复制后删除
    if (Either.isLeft(renameResult)) {
      const error = renameResult.left

      const copyResult = yield* Effect.either(
        fs.copyFile(tmpPath, path).pipe(
          Effect.zipRight(fs.remove(tmpPath)),
          Effect.mapError(
            (platformError) =>
              new FileWriteError({
                message: `复制文件失败: ${String(platformError)}`,
                path,
                cause: platformError,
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

    // 如果需要 fsync，同步目录到磁盘
    if (fsync) {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const dirHandle = yield* fs.open(dir, { flag: 'r' })
          yield* dirHandle.sync
        }).pipe(
          Effect.mapError(
            (platformError) =>
              new FileWriteError({
                message: `同步目录到磁盘失败: ${String(platformError)}`,
                path: dir,
                cause: platformError,
              }),
          ),
        ),
      )
    }
  })

/**
 * 原子性地写入文件（带去重）
 *
 * 只有当文件内容发生变化时才执行写入操作，
 * 避免不必要的磁盘 I/O。
 *
 * @param path - 目标文件路径
 * @param data - 要写入的数据
 * @param options - 写入选项
 * @returns 如果文件已写入返回 true，否则返回 false
 */
export const writeFileAtomicWithDedup = (
  path: string,
  data: string,
  options?: WriteFileAtomicOptions,
): Effect.Effect<boolean, ConfigError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const currentHash = yield* readFileHash(path)
    const newHash = computeHash(data)

    // 内容未变化，无需写入
    if (currentHash === newHash) {
      return false
    }

    yield* writeFileAtomic(path, data, options)

    return true
  })

/**
 * 获取配置文件的完整路径
 *
 * @param options - 配置选项
 * @returns 配置文件的完整路径
 */
export const getConfigPath = (
  options: ConfigOptions<Record<string, unknown>, FileSystemInterface | PathInterface>,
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
 * 支持加密配置、字段级加密、Schema 验证和迁移。
 *
 * @template T - 配置类型
 * @param configPath - 配置文件路径
 * @param defaults - 默认配置值
 * @param schema - 可选的配置验证 Schema
 * @param options - 配置选项
 * @returns 加载的配置数据
 */
export const loadConfigFromFile = <T extends Record<string, unknown>>(
  configPath: string,
  defaults: T,
  schema?: Schema.Schema<T>,
  options?: ConfigOptions<T, FileSystemInterface | PathInterface>,
): Effect.Effect<T, ConfigError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag

    const fileExists = yield* fs.exists(configPath)
    if (!fileExists) {
      return defaults
    }

    // 添加重试策略：对文件读取操作进行指数退避重试
    const readEffect = fs.readFileString(configPath).pipe(
      Effect.tap(() =>
        Effect.log('读取配置文件').pipe(
          Effect.annotateLogs('path', configPath),
          Effect.annotateLogs('action', 'read_config'),
        ),
      ),
      Effect.retry(Schedule.exponential(100, 2)),
    )
    let content = yield* Effect.catchIf(
      readEffect,
      (error: any) => error._tag === 'PlatformError',
      (error: any) =>
        Effect.fail(
          new FileReadError({
            message: `读取配置文件失败（已重试3次）: ${error.message}`,
            path: configPath,
            cause: error,
          }),
        ),
    )

    const shouldDecrypt = options?.encryptionKey !== undefined
    let parsed: Partial<T> & Record<string, unknown>

    if (shouldDecrypt) {
      const jsonContent = yield* parseJsonObject<Record<string, unknown>>(content)
      const mode = detectEncryptionMode(jsonContent)

      if (mode === 'full') {
        const encryptedData = jsonContent['_encrypted'] as string
        const json = Buffer.from(encryptedData, 'base64').toString('utf8')
        const { s } = yield* parseJsonObject<{ s: string; i: string; a: string; d: string }>(json)
        const salt = Buffer.from(s, 'hex')

        const { key: keyBuffer } = yield* deriveKeyFromRedacted(options.encryptionKey, salt)
        const decrypted = yield* decrypt(encryptedData, keyBuffer)
        content = String(decrypted.data)
      } else if (mode === 'field') {
        const decrypted = yield* decryptFields(jsonContent, options.encryptionKey)
        parsed = decrypted as Partial<T> & Record<string, unknown>
        content = yield* jsonSerialize(parsed, '序列化配置失败')
      } else {
        return yield* Effect.fail(
          new EncryptionFormatError({
            message: '加密数据格式无效',
            operation: 'decrypt',
            cause: undefined,
          }),
        )
      }
    }

    if (options?.deserialize) {
      parsed = yield* options.deserialize(content)
    } else {
      parsed = yield* parseJsonObject<Partial<T> & Record<string, unknown>>(content)
    }

    const migrationEnabled = options?.enableMigration !== false

    let merged: T = { ...defaults, ...parsed } as T

    if (migrationEnabled) {
      merged = yield* configMigrationPipeline(merged, {
        schema,
        migrations: options?.migrations,
        configVersion: options?.configVersion,
        enableMigration: true,
      })
    } else {
      yield* Effect.sync(() =>
        console.log(`迁移功能已禁用，跳过 schema 验证和版本迁移: ${configPath}`),
      )
    }

    return merged as T
  })

/**
 * 保存配置到文件
 *
 * 支持加密、字段级加密、Schema 序列化和版本控制。
 * 包含加密模式切换的安全检测和备份机制。
 *
 * @template T - 配置类型
 * @param configPath - 配置文件路径
 * @param config - 要保存的配置对象
 * @param options - 配置选项
 * @returns 保存操作的 Effect
 */
export const saveConfigToFile = <T extends Record<string, unknown>>(
  configPath: string,
  config: T,
  options?: ConfigOptions<T, FileSystemInterface | PathInterface>,
): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag

    let content: string
    let newEncryptionMode: 'none' | 'full' | 'field' = 'none'

    config = yield* validateConfigForSave(config, options?.schema, configPath)

    if (options?.serialize) {
      content = yield* options.serialize(config)
    } else {
      content = yield* jsonSerialize(config, '序列化配置失败', 2)
    }

    if (options?.encryptionKey !== undefined) {
      const sensitivePaths = options.schema ? yield* getSensitiveFieldPaths(options.schema) : []

      if (sensitivePaths.length > 0) {
        newEncryptionMode = 'field'
        const encryptedData = yield* encryptFields(
          config as Record<string, unknown>,
          sensitivePaths,
          options.encryptionKey,
        )

        const container = createFieldEncryptionContainer(encryptedData, config, {
          configVersion: options.configVersion,
        })

        content = yield* jsonSerialize(container, '序列化加密数据失败', 2)
      } else {
        newEncryptionMode = 'full'
        const { key: keyBuffer, salt: saltValue } = yield* deriveKeyFromRedacted(
          options.encryptionKey,
        )
        const encrypted = yield* encrypt(content, keyBuffer, saltValue)

        const encryptedContainer = createFullEncryptionContainer(encrypted, config, {
          configVersion: options.configVersion,
        })

        content = yield* jsonSerialize(encryptedContainer, '序列化加密数据失败', 2)
      }
    }

    const fileExists = yield* fs.exists(configPath)
    if (fileExists && options?.encryptionKey !== undefined) {
      const currentContent = yield* fs.readFileString(configPath)
      try {
        const currentJson = yield* parseJsonObject<Record<string, unknown>>(currentContent)
        const currentMode = detectEncryptionMode(currentJson)

        if (currentMode !== newEncryptionMode) {
          const backupPath = `${configPath}.backup.${Date.now()}`
          yield* Effect.log(
            `检测到加密模式变化 (${currentMode} -> ${newEncryptionMode}), 创建备份`,
          ).pipe(Effect.annotateLogs('backup', backupPath))

          yield* fs.copyFile(configPath, backupPath).pipe(
            Effect.mapError(
              (platformError) =>
                new FileWriteError({
                  message: `创建备份文件失败: ${String(platformError)}`,
                  path: backupPath,
                  cause: platformError,
                }),
            ),
          )
        }
      } catch {
        yield* Effect.logWarning('无法解析当前配置文件，跳过备份创建')
      }
    }

    // 原子性写入文件
    yield* Effect.gen(function* () {
      yield* Effect.log('保存配置文件').pipe(
        Effect.annotateLogs('path', configPath),
        Effect.annotateLogs('action', 'save_config'),
        Effect.annotateLogs('hasEncryption', options?.encryptionKey !== undefined),
        Effect.annotateLogs('encryptionMode', newEncryptionMode),
      )
      // Default to safe fsync behavior
      const fsync = options?.fsync ?? true
      yield* writeFileAtomic(configPath, content, { fsync })
    })
  })
