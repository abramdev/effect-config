/* eslint-disable @typescript-eslint/no-this-alias */

import type { ConfigOptions, ConfigError, Storage } from '../types'
import { ConfigValidationError, EncryptionError, MigrationError, ConfigParseError } from '../types'
import type { MigrationFunction } from '../types'
import { isFlatValue } from '../file'
import { deriveKey, encrypt, decrypt } from '../crypto'
import { runMigrations } from '../migration'
import { writeFileAtomic, type WriteFileAtomicOptions } from '../file'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Option from 'effect/Option'
import * as Either from 'effect/Either'
import * as Stream from 'effect/Stream'
import * as Exit from 'effect/Exit'
import * as Scope from 'effect/Scope'
import { FileSystem as FileSystemTag } from '@effect/platform/FileSystem'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import type { WatchEvent } from '@effect/platform/FileSystem'
import { Path as PathTag } from '@effect/platform/Path'
import type { Path as PathInterface } from '@effect/platform/Path'
import type { PlatformError } from '@effect/platform/Error'

/**
 * FileSystemStorage 配置
 */
export interface FileSystemStorageConfig {
  readonly configPath: string
  readonly fs: FileSystemInterface
  readonly path: PathInterface
}

/**
 * 文件系统存储实现
 *
 * 使用文件系统作为配置持久化后端。
 *
 * 特性：
 * - 支持 JSON 和自定义序列化
 * - 支持 AES-256-GCM 加密
 * - 支持配置迁移
 * - 支持原子写入（临时文件 + 原子重命名）
 * - 支持文件变更监听（需 ParcelWatcher）
 */
export class FileSystemStorage<T extends Record<string, unknown>> implements Storage<
  T,
  FileSystemInterface | PathInterface | Scope.Scope
> {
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
   * 验证配置对象是否为扁平结构
   *
   * @param config - 配置对象
   * @returns 如果结构无效则返回失败 Effect，错误类型为 ConfigValidationError
   */
  private validateFlatStructure = (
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
   * 从文件加载配置
   *
   * 如果配置文件不存在，返回默认值。
   * 如果文件存在但解析失败，也返回默认值。
   *
   * @param defaults - 默认配置值
   * @param schema - 可选的配置验证 Schema
   * @param options - 配置选项
   * @returns 返回加载的配置，失败时返回默认值
   */
  readonly load = (
    defaults: T,
    schema?: Schema.Schema<T>,
    options?: ConfigOptions<T>,
  ): Effect.Effect<T, ConfigError, FileSystemInterface | Scope.Scope> => {
    const { fs, path } = this.config
    const configPath = this.config.configPath
    const config = this

    return Effect.gen(function* () {
      const fileExists = yield* fs.exists(configPath)
      if (!fileExists) {
        return defaults
      }

      let content = yield* fs.readFileString(configPath)

      const shouldDecrypt = options?.encryptionKey !== undefined
      let parsed: any

      if (shouldDecrypt) {
        const encryptedData = yield* Effect.try({
          try: () => JSON.parse(content) as any,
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

      let merged: any = { ...defaults, ...parsed }

      if (schema) {
        const decoded = yield* Schema.decodeUnknown(schema)(merged)
        merged = decoded
      }

      yield* config.validateFlatStructure(merged)

      if (options?.migrations && options?.configVersion) {
        merged = yield* runMigrations(merged, options.configVersion, options.migrations)
        if (merged._configVersion !== options.configVersion) {
          merged._configVersion = options.configVersion
        }
      }

      return merged as T
    })
  }

  /**
   * 保存配置到文件
   *
   * 如果配置文件目录不存在，将自动创建（包括父目录）。
   * 配置以 JSON 格式保存，使用 2 空格缩进。
   * 使用原子写入策略：先写入临时文件，再原子重命名替换原文件，确保写入失败时原文件不受影响。
   *
   * @param config - 要保存的配置对象
   * @param options - 配置选项
   * @returns 保存完成后的 Effect
   */
  readonly save = (
    config: T,
    options?: ConfigOptions<T>,
  ): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface | Scope.Scope> => {
    const storage = this
    const configPath = storage.config.configPath

    return Effect.gen(function* () {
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

      // 使用统一的原子写入函数
      yield* writeFileAtomic(configPath, content, { fsync: false })
    })
  }

  /**
   * 监听文件变更
   *
   * 创建一个流，用于监听配置文件的变更事件。
   *
   * **注意**：此功能需要使用 ParcelWatcher。使用时需要提供 ParcelWatcher.layer：
   *
   * @example
   * ```typescript
   * import { ConfigLayer } from './config'
   * import { ParcelWatcher } from '@effect/platform-node'
   *
   * const layer = Layer.provide(ConfigLayer(options), ParcelWatcher.layer)
   * ```
   *
   * @returns 返回文件系统变更事件的 Stream
   */
  readonly watch = (): Stream.Stream<WatchEvent, ConfigError, FileSystemInterface> => {
    const { fs, configPath } = this.config

    return fs.watch(configPath).pipe(
      Stream.mapError(
        (error) =>
          new ConfigValidationError({
            message: `文件监听失败: ${String(error)}`,
            key: configPath,
          }),
      ),
    )
  }
}
