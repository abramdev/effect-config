import type { ConfigOptions, Storage } from '../types'
import type { ConfigError } from '../errors'
import type { WatchEvent } from '@effect/platform/FileSystem'
import {
  BrowserStorageUnavailableError,
  BrowserStorageQuotaExceededError,
  BrowserStorageAccessDeniedError,
  BrowserStorageWatchError,
} from '../errors'
import { parseJsonObject, jsonSerialize } from '../json-utils'
import { validateConfigForSave } from '../validation'
import { configMigrationPipeline } from '../migration'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'

/**
 * Browser storage type
 */
export type BrowserStorageType = 'localStorage' | 'sessionStorage'

/**
 * Browser storage configuration interface
 */
export interface BrowserStorageConfig {
  /** Storage key name, used to identify configuration in Web Storage */
  readonly storageKey: string
  /** Storage type */
  readonly storageType: BrowserStorageType
}

/**
 * Web Storage API interface (for type annotations, avoiding global DOM dependency)
 */
export interface WebStorage {
  readonly length: number
  clear(): void
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  key(index: number): string | null
}

/**
 * Convert DOMException to configuration error
 *
 * @param storageType - Storage type
 * @param operation - Operation type
 * @returns Error conversion function
 */
const convertDOMException =
  (storageType: BrowserStorageType, operation: 'read' | 'write' | 'delete') =>
  (error: unknown): ConfigError => {
    // Check if DOMException (via duck typing detection)
    const isDOMException =
      error instanceof Object && 'name' in error && ('code' in error || 'message' in error)

    if (!isDOMException) {
      return error as ConfigError
    }

    const err = error as { name?: string; code?: number; message?: string }

    if (err.code === 22 || err.name === 'QuotaExceededError') {
      return new BrowserStorageQuotaExceededError({
        message: `${storageType} quota exceeded, cannot complete ${operation} operation`,
        storageType,
        cause: error,
      })
    }

    if (err.code === 18 || err.name === 'SecurityError') {
      return new BrowserStorageAccessDeniedError({
        message: `${storageType} access denied, cannot complete ${operation} operation`,
        storageType,
        cause: error,
      })
    }

    return new BrowserStorageUnavailableError({
      message: `${storageType} unavailable: ${String(error)}`,
      storageType,
      cause: error,
    })
  }

/**
 * Create browser storage service
 *
 * Factory function providing Web Storage API-based configuration storage.
 * Supports Schema validation and migration, but not encryption (recommend using other encryption mechanisms in browser environment).
 *
 * **Note**:
 * - LocalStorage: Persistent data storage, unless user manually clears
 * - SessionStorage: Data only valid in current session (tab), cleared after close
 * - Storage limit typically 5-10MB
 * - Can only store strings, requires JSON serialization
 * - Synchronous API, operations block main thread (but usually fast)
 *
 * @param config - Storage configuration
 * @param getWebStorage - Function to get Web Storage instance
 * @returns Browser storage service
 */
export const makeBrowserStorage = <T extends Record<string, unknown>>(
  config: BrowserStorageConfig,
  getWebStorage: () => Effect.Effect<WebStorage, ConfigError>,
): Storage<T> => {
  const storageKey = config.storageKey
  const storageType = config.storageType

  return {
    /**
     * Load configuration from browser storage
     *
     * Reads and parses stored configuration, supports Schema validation and migration.
     *
     * @param defaults - Default configuration values, used when no data in storage
     * @param schema - Optional configuration validation Schema
     * @param options - Configuration options
     * @returns Loaded configuration data
     */
    load: (
      defaults: T,
      schema?: Schema.Schema<T>,
      options?: ConfigOptions<T>,
    ): Effect.Effect<T, ConfigError> => {
      return Effect.gen(function* () {
        const storage = yield* getWebStorage()

        const content = yield* Effect.try({
          try: () => storage.getItem(storageKey),
          catch: convertDOMException(storageType, 'read'),
        })

        if (content === null) {
          return defaults
        }

        let parsed: Record<string, unknown>

        // Note: Browser storage does not support decryption yet, implement encryption at application layer if needed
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
    },

    /**
     * Save configuration to browser storage
     *
     * Serializes configuration and writes to storage.
     *
     * @param config - Configuration object to save
     * @param options - Configuration options
     * @returns Effect after save operation completes
     */
    save: (configData: T, options?: ConfigOptions<T>): Effect.Effect<void, ConfigError> => {
      return Effect.gen(function* () {
        const storage = yield* getWebStorage()

        const validatedConfig = yield* validateConfigForSave(
          configData,
          options?.schema,
          `${storageType}:${storageKey}`,
        )

        // Note: Browser storage does not support encryption yet, implement encryption at application layer if needed
        let content: string

        if (options?.serialize) {
          content = yield* options.serialize(validatedConfig)
        } else {
          content = yield* jsonSerialize(
            validatedConfig,
            `Failed to serialize configuration [${storageKey}]`,
            2,
          )
        }

        yield* Effect.try({
          try: () => storage.setItem(storageKey, content),
          catch: convertDOMException(storageType, 'write'),
        })
      })
    },

    /**
     * Watch for storage changes
     *
     * Creates a change event stream that triggers when other tabs/windows modify the same storage item.
     *
     * **Note**:
     * - storage event only triggers when **other** tabs/windows modify storage
     * - Modifications on current page do not trigger events
     * - SessionStorage only triggers between different iframes/workers in same tab
     *
     * @returns Storage change event Stream
     */
    watch: (): Stream.Stream<WatchEvent, ConfigError> => {
      return Stream.fromEffect(
        Effect.gen(function* () {
          return yield* new BrowserStorageWatchError({
            message: `Browser storage does not support watch functionality yet, as this project is not configured with DOM type support. For this feature, please use Web Storage API's storage events directly in browser environment`,
            storageType: storageType,
            cause: undefined,
          }) as ConfigError
        }),
      )
    },
  }
}
