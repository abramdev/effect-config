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
  deriveEncryptionKey,
  type EncryptionKey,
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
 * Check if value is flat structure
 *
 * Flat structure refers to basic types, null, or arrays containing only flat values, without nested objects.
 *
 * @param value - Value to check
 * @returns true if flat structure, false otherwise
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
 * Calculate SHA256 hash of data
 *
 * @param data - String data to hash
 * @returns Hash value in hexadecimal format
 */
const computeHash = (data: string): string => {
  return crypto.createHash('sha256').update(data).digest('hex')
}

/**
 * Read file hash
 *
 * @param path - File path
 * @returns SHA256 hash of file content, null if file doesn't exist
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
 * Write file atomically
 *
 * Achieves atomic write by writing to temporary file first, then renaming,
 * ensuring file system is always in consistent state during write.
 *
 * @param path - Target file path
 * @param data - Data to write
 * @param options - Write options
 * @param options.mode - File permission mode
 * @param options.fsync - Whether to sync to disk
 * @param options.encoding - File encoding
 * @returns Effect of write operation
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

    // Get directory and ensure it exists
    const dir = pathModule.dirname(path)
    const dirExists = yield* fs.exists(dir)
    if (!dirExists) {
      yield* fs.makeDirectory(dir, { recursive: true })
    }

    // Create temporary file path
    const randomSuffix = crypto.randomUUID()
    const tmpPath = `${dir}${pathModule.sep}${pathModule.basename(path)}.tmp.${randomSuffix}`

    // Write to temporary file
    yield* fs.writeFileString(
      tmpPath,
      typeof data === 'string' ? data : data.toString(encoding ?? 'utf-8'),
    )

    // Try to rename temporary file
    let renameResult = yield* Effect.either(fs.rename(tmpPath, path))

    // If rename fails (possibly cross-device operation), try copy then delete
    if (Either.isLeft(renameResult)) {
      const error = renameResult.left

      const copyResult = yield* Effect.either(
        fs.copyFile(tmpPath, path).pipe(
          Effect.zipRight(fs.remove(tmpPath)),
          Effect.mapError(
            (platformError) =>
              new FileWriteError({
                message: `Copy file failed: ${String(platformError)}`,
                path,
                cause: platformError,
              }),
          ),
        ),
      )

      if (Either.isLeft(copyResult)) {
        // Clean up temporary file
        yield* Effect.orElse(Effect.either(fs.remove(tmpPath)), () => {
          return Effect.void
        })

        return yield* Effect.fail(error as ConfigError)
      }
    }

    // If fsync needed, sync directory to disk
    if (fsync) {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const dirHandle = yield* fs.open(dir, { flag: 'r' })
          yield* dirHandle.sync
        }).pipe(
          Effect.mapError(
            (platformError) =>
              new FileWriteError({
                message: `Sync directory to disk failed: ${String(platformError)}`,
                path: dir,
                cause: platformError,
              }),
          ),
        ),
      )
    }
  })

/**
 * Write file atomically (with deduplication)
 *
 * Only performs write operation when file content changes,
 * avoiding unnecessary disk I/O.
 *
 * @param path - Target file path
 * @param data - Data to write
 * @param options - Write options
 * @returns true if file was written, false otherwise
 */
export const writeFileAtomicWithDedup = (
  path: string,
  data: string,
  options?: WriteFileAtomicOptions,
): Effect.Effect<boolean, ConfigError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const currentHash = yield* readFileHash(path)
    const newHash = computeHash(data)

    // Content unchanged, no need to write
    if (currentHash === newHash) {
      return false
    }

    yield* writeFileAtomic(path, data, options)

    return true
  })

/**
 * Get full path of configuration file
 *
 * @param options - Configuration options
 * @returns Full path of configuration file
 */
export const getConfigPath = (
  options: ConfigOptions<Record<string, unknown>>,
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
 * Load configuration from file
 *
 * Supports encrypted configuration, field-level encryption, Schema validation, and migration.
 *
 * @template T - Configuration type
 * @param configPath - Configuration file path
 * @param defaults - Default configuration values
 * @param schema - Optional configuration validation Schema
 * @param options - Configuration options
 * @returns Loaded configuration data
 */
export const loadConfigFromFile = <T extends Record<string, unknown>>(
  configPath: string,
  defaults: T,
  schema?: Schema.Schema<T>,
  options?: ConfigOptions<T>,
): Effect.Effect<T, ConfigError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag

    const fileExists = yield* fs.exists(configPath)
    if (!fileExists) {
      return defaults
    }

    // Add retry strategy: exponential backoff for file read operations
    const readEffect = fs.readFileString(configPath).pipe(
      Effect.tap(() =>
        Effect.log('Read configuration file').pipe(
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
            message: `Failed to read configuration file (retried 3 times): ${error.message}`,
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

        const { key: keyBuffer } = yield* deriveEncryptionKey(options.encryptionKey, salt)
        const decrypted = yield* decrypt(encryptedData, keyBuffer)
        content = String(decrypted.data)
      } else if (mode === 'field') {
        const decrypted = yield* decryptFields(jsonContent, options.encryptionKey)
        parsed = decrypted as Partial<T> & Record<string, unknown>
        content = yield* jsonSerialize(parsed, 'Failed to serialize configuration')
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
        console.log(
          `Migration feature disabled, skipping schema validation and version migration: ${configPath}`,
        ),
      )
    }

    return merged as T
  })

/**
 * Save configuration to file
 *
 * Supports encryption, field-level encryption, Schema serialization, and version control.
 * Includes safety checks and backup mechanism for encryption mode switching.
 *
 * @template T - Configuration type
 * @param configPath - Configuration file path
 * @param config - Configuration object to save
 * @param options - Configuration options
 * @returns Effect of save operation
 */
export const saveConfigToFile = <T extends Record<string, unknown>>(
  configPath: string,
  config: T,
  options?: ConfigOptions<T>,
): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag

    let content: string
    let newEncryptionMode: 'none' | 'full' | 'field' = 'none'

    config = yield* validateConfigForSave(config, options?.schema, configPath)

    if (options?.serialize) {
      content = yield* options.serialize(config)
    } else {
      content = yield* jsonSerialize(config, 'Failed to serialize configuration', 2)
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

        content = yield* jsonSerialize(container, 'Failed to serialize encrypted data', 2)
      } else {
        newEncryptionMode = 'full'
        const { key: keyBuffer, salt: saltValue } = yield* deriveEncryptionKey(
          options.encryptionKey,
        )
        const encrypted = yield* encrypt(content, keyBuffer, saltValue)

        const encryptedContainer = createFullEncryptionContainer(encrypted, config, {
          configVersion: options.configVersion,
        })

        content = yield* jsonSerialize(encryptedContainer, 'Failed to serialize encrypted data', 2)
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
            `Detected encryption mode change (${currentMode} -> ${newEncryptionMode}), creating backup`,
          ).pipe(Effect.annotateLogs('backup', backupPath))

          yield* fs.copyFile(configPath, backupPath).pipe(
            Effect.mapError(
              (platformError) =>
                new FileWriteError({
                  message: `Failed to create backup file: ${String(platformError)}`,
                  path: backupPath,
                  cause: platformError,
                }),
            ),
          )
        }
      } catch {
        yield* Effect.logWarning(
          'Failed to parse current configuration file, skipping backup creation',
        )
      }
    }

    // Atomic file write
    yield* Effect.gen(function* () {
      yield* Effect.log('Save configuration file').pipe(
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
