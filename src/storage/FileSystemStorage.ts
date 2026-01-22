import type { ConfigOptions, Storage } from '../types'
import type { ConfigError } from '../errors'
import { FileSystem as FileSystemTag } from '@effect/platform/FileSystem'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import type { WatchEvent } from '@effect/platform/FileSystem'
import { Path as PathTag } from '@effect/platform/Path'
import type { Path as PathInterface } from '@effect/platform/Path'
import {
  EncryptionFormatError,
  FileWatchError,
  FileNotFoundError,
  PermissionDeniedError,
} from '../errors'
import { StorageTag } from '../types'
import { writeFileAtomic } from '../file'
import {
  deriveEncryptionKey,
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
import * as Layer from 'effect/Layer'

/**
 * Convert platform error to configuration error
 *
 * @param path - File path, used for error message
 * @returns Error conversion function
 */
const convertPlatformError = (path: string): ((error: unknown) => ConfigError) => {
  return (error) => {
    if (!isPlatformError(error)) {
      return error as ConfigError
    }

    if (error._tag === 'SystemError' && error.reason === 'NotFound') {
      return new FileNotFoundError({
        message: `File not found: ${error}`,
        path,
        cause: error,
      })
    }

    if (error._tag === 'SystemError' && error.reason === 'PermissionDenied') {
      return new PermissionDeniedError({
        message: `Permission denied: ${error}`,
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
 * File system storage implementation
 *
 * Uses file system as configuration storage backend.
 * Supports encryption, Schema validation, migration, and file watching.
 */
export class FileSystemStorage<T extends Record<string, unknown>> implements Storage<
  T,
  FileSystemInterface | PathInterface
> {
  /** Storage configuration */
  readonly config: FileSystemStorageConfig

  /**
   * Create file system storage instance
   *
   * @param config - Storage configuration
   */
  constructor(config: FileSystemStorageConfig) {
    this.config = config
  }

  /**
   * Load configuration from file
   *
   * Reads and parses configuration file, supports decryption, Schema validation, and migration.
   *
   * @param defaults - Default configuration values, used when file doesn't exist
   * @param schema - Optional configuration validation Schema
   * @param options - Configuration options
   * @returns Loaded configuration data
   */
  readonly load = (
    defaults: T,
    schema?: Schema.Schema<T>,
    options?: ConfigOptions<T>,
  ): Effect.Effect<T, ConfigError, FileSystemInterface> => {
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

          const { key: keyBuffer } = yield* deriveEncryptionKey(options.encryptionKey, salt)
          const decrypted = yield* decrypt(encryptedPayload, keyBuffer)
          content = String(decrypted.data)
        } else if (mode === 'field') {
          const decrypted = yield* decryptFields(encryptedData, options.encryptionKey)
          parsed = decrypted as Record<string, unknown>
          content = yield* jsonSerialize(
            parsed,
            `Failed to serialize decrypted data [${configPath}]`,
          )
        } else {
          return yield* Effect.fail(
            new EncryptionFormatError({
              message: 'Invalid encrypted data format',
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
   * Save configuration to file
   *
   * Serializes configuration, encrypts (if key configured), and writes to file.
   *
   * @param config - Configuration object to save
   * @param options - Configuration options
   * @returns Effect after save operation completes
   */
  readonly save = (
    config: T,
    options?: ConfigOptions<T>,
  ): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface> => {
    const configPath = this.config.configPath

    return Effect.gen(function* () {
      config = yield* validateConfigForSave(config, options?.schema, configPath)

      let content: string

      if (options?.serialize) {
        content = yield* options.serialize(config)
      } else {
        content = yield* jsonSerialize(
          config,
          `Failed to serialize configuration [${configPath}]`,
          2,
        )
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

          content = yield* jsonSerialize(
            container,
            `Failed to serialize encrypted data [${configPath}]`,
            2,
          )
        } else {
          const { key: keyBuffer, salt: saltValue } = yield* deriveEncryptionKey(
            options.encryptionKey,
          )
          const encrypted = yield* encrypt(content, keyBuffer, saltValue)

          const encryptedContainer = createFullEncryptionContainer(encrypted, config, {
            configVersion: options.configVersion,
          })

          content = yield* jsonSerialize(
            encryptedContainer,
            `Failed to serialize encrypted data [${configPath}]`,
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
   * Watch for configuration file changes
   *
   * Creates a file watching stream that triggers events when configuration file is modified.
   *
   * @returns File change event Stream
   */
  readonly watch = (): Stream.Stream<WatchEvent, ConfigError, FileSystemInterface> => {
    const configPath = this.config.configPath

    return Effect.gen(function* () {
      const fs = yield* FileSystemTag
      return fs.watch(configPath).pipe(
        Stream.mapError(
          (error) =>
            new FileWatchError({
              message: `File watch failed: ${String(error)}`,
              path: configPath,
              cause: error,
            }),
        ),
      )
    }).pipe(Stream.unwrapScoped)
  }
}

/**
 * Create file system storage service Layer
 *
 * @template T - Configuration type
 * @param options - Configuration options
 * @returns Layer for storage service
 */
export const FileSystemStorageLive = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<StorageTag, never, FileSystemInterface | PathInterface> =>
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
