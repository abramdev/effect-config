import type { ConfigOptions } from '../types'
import type { ConfigError } from '../errors'
import { makeBrowserStorage, type BrowserStorageConfig, type WebStorage } from './BrowserStorage'
import {
  BrowserStorageUnavailableError,
  BrowserStorageQuotaExceededError,
  BrowserStorageAccessDeniedError,
} from '../errors'
import { StorageTag } from '../types'

import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

/**
 * LocalStorage configuration interface
 */
export interface LocalStorageConfig {
  /** Storage key name, used to identify configuration in localStorage */
  readonly storageKey: string
}

/**
 * Get localStorage instance
 *
 * Checks browser environment and returns available localStorage instance.
 *
 * @returns localStorage instance
 */
const getLocalStorage = (): Effect.Effect<WebStorage, ConfigError> => {
  return Effect.try({
    try: () => {
      // Check if in browser environment (via typeof check on global object)
      const globalWindow = typeof globalThis !== 'undefined' ? globalThis : undefined
      const hasWindow = globalWindow && typeof (globalWindow as any).localStorage !== 'undefined'

      if (!hasWindow) {
        throw new BrowserStorageUnavailableError({
          message: 'Browser environment unavailable, cannot access localStorage API',
          storageType: 'localStorage',
          cause: undefined,
        })
      }

      const storage = (globalWindow as any).localStorage as WebStorage

      // Test if localStorage is actually available
      try {
        const testKey = '__localStorage_test__'
        storage.setItem(testKey, 'test')
        storage.removeItem(testKey)
      } catch (error) {
        // Detect DOMException via duck typing
        const err = error as { name?: string; code?: number }
        if (err.code === 22 || err.name === 'QuotaExceededError') {
          throw new BrowserStorageQuotaExceededError({
            message: 'localStorage quota exceeded or disabled',
            storageType: 'localStorage',
            cause: error,
          })
        }
        if (err.code === 18 || err.name === 'SecurityError') {
          throw new BrowserStorageAccessDeniedError({
            message: 'localStorage access denied (possibly in privacy mode)',
            storageType: 'localStorage',
            cause: error,
          })
        }
        throw new BrowserStorageUnavailableError({
          message: 'Cannot access localStorage',
          storageType: 'localStorage',
          cause: error,
        })
      }

      return storage
    },
    catch: (error) => error as ConfigError,
  })
}

/**
 * LocalStorage storage implementation
 *
 * Uses browser's localStorage API as configuration storage backend.
 *
 * **Features**:
 * - Persistent data storage, unless user manually clears browser data
 * - Data shared across all same-origin tabs and windows
 * - Storage limit typically 5-10MB
 * - Can only store strings, automatically performs JSON serialization/deserialization
 * - Supports Schema validation and data migration
 *
 * **Note**:
 * - Does not support encryption (recommend using other encryption mechanisms in browser environment)
 * - localStorage is synchronous API, but operations are usually fast
 * - localStorage may be disabled in private mode (incognito mode)
 * - watch functionality not yet available (need to use storage events directly in browser environment)
 *
 * @example
 * ```ts
 * import { LocalStorageLive } from './storage'
 * import { Schema } from '@effect/schema'
 *
 * // Define configuration type
 * interface Config {
 *   theme: 'light' | 'dark'
 *   fontSize: number
 * }
 *
 * const ConfigSchema = Schema.Struct({
 *   theme: Schema.Literal('light', 'dark'),
 *   fontSize: Schema.Number,
 * })
 *
 * // Create Layer
 * const storageLayer = LocalStorageLive<Config>({
 *   storageKey: 'my-app-config',
 *   schema: ConfigSchema,
 *   configName: 'my-app',
 * })
 *
 * // Use
 * const program = Effect.gen(function* () {
 *   const storage = yield* StorageTag
 *   const config = yield* storage.load(
 *     { theme: 'light', fontSize: 14 },
 *     ConfigSchema
 *   )
 *   console.log(config)
 * })
 *
 * program.pipe(
 *   Effect.provide(storageLayer),
 *   Effect.runPromise
 * )
 * ```
 */

/**
 * Create LocalStorage storage service Layer
 *
 * @template T - Configuration type
 * @param options - Configuration options
 * @returns Layer for storage service
 *
 * @example
 * ```ts
 * const storageLayer = LocalStorageLive<MyConfig>({
 *   storageKey: 'my-app-config',
 *   schema: MyConfigSchema,
 *   configName: 'my-app',
 * })
 * ```
 */
export const LocalStorageLive = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<StorageTag, never, never> =>
  Layer.effect(
    StorageTag,
    Effect.sync(() => {
      const storageKey = options.configName ?? 'app-config'
      const config: BrowserStorageConfig = {
        storageKey,
        storageType: 'localStorage',
      }

      return makeBrowserStorage<T>(config, getLocalStorage)
    }),
  )
