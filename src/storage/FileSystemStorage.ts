import type { ConfigOptions, Storage } from '../types'
import type { ConfigError } from '../errors'
import { FileSystem as FileSystemTag } from '@effect/platform/FileSystem'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import type { WatchEvent } from '@effect/platform/FileSystem'
import { Path as PathTag } from '@effect/platform/Path'
import type { Path as PathInterface } from '@effect/platform/Path'
import type { Scope as ScopeInterface } from 'effect/Scope'
import {
  EncryptionFormatError,
  FileWatchError,
  FileNotFoundError,
  PermissionDeniedError,
} from '../errors'
import { StorageTag } from '../types'
import { writeFileAtomic } from '../file'
import {
  deriveKeyFromRedacted,
  encrypt,
  decrypt,
  detectEncryptionMode,
  createFullEncryptionContainer,
  createFieldEncryptionContainer,
} from '../crypto'
import { getSensitiveFieldPaths, encryptFields, decryptFields } from '../sensitive'
import { isPlatformError } from '@effect/platform/Error'
import { parseJsonObject, jsonSerialize } from '../json-utils'
import { validateConfigForSave } from '../validation'
import { configMigrationPipeline } from '../migration'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'
import * as Scope from 'effect/Scope'
import * as Layer from 'effect/Layer'

/**
 * 转换平台错误为配置错误
 *
 * @param path - 文件路径，用于错误消息
 * @returns 错误转换函数
 */
const convertPlatformError = (path: string): ((error: unknown) => ConfigError) => {
  return (error) => {
    if (!isPlatformError(error)) {
      return error as ConfigError
    }

    if (error._tag === 'SystemError' && error.reason === 'NotFound') {
      return new FileNotFoundError({
        message: `文件不存在: ${error}`,
        path,
        cause: error,
      })
    }

    if (error._tag === 'SystemError' && error.reason === 'PermissionDenied') {
      return new PermissionDeniedError({
        message: `权限不足: ${error}`,
        path,
        cause: error,
      })
    }

    return error as ConfigError
  }
}

export interface FileSystemStorageConfig {
  readonly configPath: string
}

/**
 * 文件系统存储实现
 *
 * 使用文件系统作为配置存储后端。
 * 支持加密、Schema 验证、迁移和文件监听。
 */
export class FileSystemStorage<T extends Record<string, unknown>> implements Storage<
  T,
  FileSystemInterface | PathInterface | ScopeInterface
> {
  /** 存储配置 */
  readonly config: FileSystemStorageConfig

  /**
   * 创建文件系统存储实例
   *
   * @param config - 存储配置
   */
  constructor(config: FileSystemStorageConfig) {
    this.config = config
  }

  /**
   * 从文件加载配置
   *
   * 读取并解析配置文件，支持解密、Schema 验证和迁移。
   *
   * @param defaults - 默认配置值，文件不存在时使用
   * @param schema - 可选的配置验证 Schema
   * @param options - 配置选项
   * @returns 加载的配置数据
   */
  readonly load = (
    defaults: T,
    schema?: Schema.Schema<T>,
    options?: ConfigOptions<T>,
  ): Effect.Effect<T, ConfigError, FileSystemInterface | ScopeInterface> => {
    const configPath = this.config.configPath

    return Effect.gen(function* () {
      const fs = yield* FileSystemTag
      const fileExists = yield* fs.exists(configPath)
      if (!fileExists) {
        return defaults
      }

      let content = yield* fs
        .readFileString(configPath)
        .pipe(Effect.mapError(convertPlatformError(configPath)))

      const shouldDecrypt = options?.encryptionKey !== undefined
      let parsed: Record<string, unknown>

      if (shouldDecrypt) {
        const encryptedData = yield* parseJsonObject<Record<string, unknown>>(content)
        const mode = detectEncryptionMode(encryptedData)

        if (mode === 'full') {
          const encryptedPayload = encryptedData['_encrypted'] as string
          const json = Buffer.from(encryptedPayload, 'base64').toString('utf8')
          const { s } = yield* parseJsonObject<{ s: string; i: string; a: string; d: string }>(json)
          const salt = Buffer.from(s, 'hex')

          const { key: keyBuffer } = yield* deriveKeyFromRedacted(options.encryptionKey, salt)
          const decrypted = yield* decrypt(encryptedPayload, keyBuffer)
          content = String(decrypted.data)
        } else if (mode === 'field') {
          const decrypted = yield* decryptFields(encryptedData, options.encryptionKey)
          parsed = decrypted as Record<string, unknown>
          content = yield* jsonSerialize(parsed, `序列化解密数据失败 [${configPath}]`)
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
        parsed = yield* parseJsonObject<Record<string, unknown>>(content)
      }

      let merged: T = { ...defaults, ...parsed } as T

      const migrationEnabled = options?.enableMigration !== false

      if (migrationEnabled) {
        merged = yield* configMigrationPipeline(merged, {
          schema,
          migrations: options?.migrations,
          configVersion: options?.configVersion,
          enableMigration: true,
        })
      }

      return merged as T
    })
  }

  /**
   * 保存配置到文件
   *
   * 将配置序列化、加密（如果配置了密钥）并写入文件。
   *
   * @param config - 要保存的配置对象
   * @param options - 配置选项
   * @returns 保存操作完成后的 Effect
   */
  readonly save = (
    config: T,
    options?: ConfigOptions<T>,
  ): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface | Scope.Scope> => {
    const configPath = this.config.configPath

    return Effect.gen(function* () {
      config = yield* validateConfigForSave(config, options?.schema, configPath)

      let content: string

      if (options?.serialize) {
        content = yield* options.serialize(config)
      } else {
        content = yield* jsonSerialize(config, `序列化配置失败 [${configPath}]`, 2)
      }

      if (options?.encryptionKey !== undefined) {
        const sensitivePaths = options.schema ? yield* getSensitiveFieldPaths(options.schema) : []

        if (sensitivePaths.length > 0) {
          const encryptedData = yield* encryptFields(
            config as Record<string, unknown>,
            sensitivePaths,
            options.encryptionKey,
          )

          const container = createFieldEncryptionContainer(encryptedData, config, {
            configVersion: options.configVersion,
          })

          content = yield* jsonSerialize(container, `序列化加密数据失败 [${configPath}]`, 2)
        } else {
          const { key: keyBuffer, salt: saltValue } = yield* deriveKeyFromRedacted(
            options.encryptionKey,
          )
          const encrypted = yield* encrypt(content, keyBuffer, saltValue)

          const encryptedContainer = createFullEncryptionContainer(encrypted, config, {
            configVersion: options.configVersion,
          })

          content = yield* jsonSerialize(
            encryptedContainer,
            `序列化加密数据失败 [${configPath}]`,
            2,
          )
        }
      }

      const fsync = options?.fsync ?? true
      yield* writeFileAtomic(configPath, content, { fsync }).pipe(
        Effect.mapError(convertPlatformError(configPath)),
      )
    })
  }

  /**
   * 监听配置文件变更
   *
   * 创建一个文件监听流，当配置文件被修改时触发事件。
   *
   * @returns 文件变更事件 Stream
   */
  readonly watch = (): Stream.Stream<WatchEvent, ConfigError, FileSystemInterface> => {
    const configPath = this.config.configPath

    return Effect.gen(function* () {
      const fs = yield* FileSystemTag
      return fs.watch(configPath).pipe(
        Stream.mapError(
          (error) =>
            new FileWatchError({
              message: `文件监听失败: ${String(error)}`,
              path: configPath,
              cause: error,
            }),
        ),
      )
    }).pipe(Stream.unwrapScoped)
  }
}

/**
 * 创建文件系统存储服务的 Layer
 *
 * @template T - 配置类型
 * @param options - 配置选项
 * @returns 存储服务的 Layer
 */
export const FileSystemStorageLive = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<StorageTag, never, FileSystemInterface | PathInterface | ScopeInterface> =>
  Layer.effect(
    StorageTag,
    Effect.gen(function* () {
      const path = yield* PathTag

      const cwd = options.cwd ?? '~/.config/app'
      const configName = options.configName ?? 'config'
      const fileExtension = options.fileExtension ?? 'json'
      const dir = path.normalize(cwd)
      const configPath = path.join(dir, `${configName}.${fileExtension}`)

      return Object.assign(new FileSystemStorage<T>({ configPath }), {
        _tag: 'Storage' as const,
      })
    }),
  )
