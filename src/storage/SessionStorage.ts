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
 * SessionStorage configuration interface
 */
export interface SessionStorageConfig {
  /** Storage key name, used to identify configuration in sessionStorage */
  readonly storageKey: string
}

/**
 * Get sessionStorage instance
 *
 * Checks browser environment and returns available sessionStorage instance.
 *
 * @returns sessionStorage instance
 */
const getSessionStorage = (): Effect.Effect<WebStorage, ConfigError> => {
  return Effect.try({
    try: () => {
      // Check if in browser environment (via typeof check on global object)
      const globalWindow = typeof globalThis !== 'undefined' ? globalThis : undefined
      const hasWindow = globalWindow && typeof (globalWindow as any).sessionStorage !== 'undefined'

      if (!hasWindow) {
        throw new BrowserStorageUnavailableError({
          message: 'Browser environment unavailable, cannot access sessionStorage API',
          storageType: 'sessionStorage',
          cause: undefined,
        })
      }

      const storage = (globalWindow as any).sessionStorage as WebStorage

      // Test if sessionStorage is actually available
      try {
        const testKey = '__sessionStorage_test__'
        storage.setItem(testKey, 'test')
        storage.removeItem(testKey)
      } catch (error) {
        // Detect DOMException via duck typing
        const err = error as { name?: string; code?: number }
        if (err.code === 22 || err.name === 'QuotaExceededError') {
          throw new BrowserStorageQuotaExceededError({
            message: 'sessionStorage quota exceeded or disabled',
            storageType: 'sessionStorage',
            cause: error,
          })
        }
        if (err.code === 18 || err.name === 'SecurityError') {
          throw new BrowserStorageAccessDeniedError({
            message: 'sessionStorage access denied (possibly in privacy mode)',
            storageType: 'sessionStorage',
            cause: error,
          })
        }
        throw new BrowserStorageUnavailableError({
          message: 'Cannot access sessionStorage',
          storageType: 'sessionStorage',
          cause: error,
        })
      }

      return storage
    },
    catch: (error) => error as ConfigError,
  })
}

/**
 * SessionStorage storage implementation
 *
 * Uses browser's sessionStorage API as configuration storage backend.
 *
 * **Features**:
 * - Data only valid in current session (tab), cleared after tab closes
 * - Data only visible in tab/window that created it
 * - Storage limit typically 5-10MB
 * - Can only store strings, automatically performs JSON serialization/deserialization
 * - Supports Schema validation and data migration
 *
 * **Use cases**:
 * - Temporary session state (e.g., wizard flow, temporary settings)
 * - Page-level temporary configuration
 * - Temporary data that doesn't need persistence
 * - Privacy-sensitive temporary data (automatically cleared after close)
 *
 * **Note**:
 * - Does not support encryption (recommend using other encryption mechanisms in browser environment)
 * - sessionStorage is synchronous API, but operations are usually fast
 * - New tabs/windows don't inherit existing tab's sessionStorage
 * - sessionStorage may be disabled in private mode (incognito mode)
 * - watch functionality not yet available (need to use storage events directly in browser environment)
 *
 * @example
 * ```ts
 * import { SessionStorageLive } from './storage'
 * import { Schema } from '@effect/schema'
 *
 * // Define configuration type
 * interface Config {
 *   wizardStep: number
 *   tempSettings: {
 *     previewMode: boolean
 *   }
 * }
 *
 * const ConfigSchema = Schema.Struct({
 *   wizardStep: Schema.Number,
 *   tempSettings: Schema.Struct({
 *     previewMode: Schema.Boolean,
 *   }),
 * })
 *
 * // Create Layer
 * const storageLayer = SessionStorageLive<Config>({
 *   storageKey: 'my-app-session-config',
 *   schema: ConfigSchema,
 *   configName: 'my-app',
 * })
 *
 * // Use
 * const program = Effect.gen(function* () {
 *   const storage = yield* StorageTag
 *   const config = yield* storage.load(
 *     { wizardStep: 0, tempSettings: { previewMode: false } },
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
 * Create SessionStorage storage service Layer
 *
 * @template T - Configuration type
 * @param options - Configuration options
 * @returns Layer for storage service
 *
 * @example
 * ```ts
 * const storageLayer = SessionStorageLive<MyConfig>({
 *   storageKey: 'my-app-session-config',
 *   schema: MyConfigSchema,
 *   configName: 'my-app',
 * })
 * ```
 */
export const SessionStorageLive = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<StorageTag, never, never> =>
  Layer.effect(
    StorageTag,
    Effect.sync(() => {
      const storageKey = options.configName ?? 'app-config'
      const config: BrowserStorageConfig = {
        storageKey,
        storageType: 'sessionStorage',
      }

      return makeBrowserStorage<T>(config, getSessionStorage)
    }),
  )
