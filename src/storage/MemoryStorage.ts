import type { ConfigOptions, Storage } from '../types'
import type { ConfigError } from '../errors'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'
import * as Layer from 'effect/Layer'
import { StorageTag } from '../types'

/**
 * In-memory storage implementation
 *
 * Uses memory as configuration storage backend.
 *
 * **Note**:
 * - Data is only stored in memory and will be lost after process exits
 * - Does not support file watching (watch method returns empty Stream)
 * - No external dependencies required
 * - Suitable for testing or temporary configuration scenarios
 */
export class MemoryStorage<T extends Record<string, unknown>> implements Storage<T> {
  private internalConfig: Partial<T>

  /**
   * Create in-memory storage instance
   */
  constructor() {
    this.internalConfig = {}
  }

  /**
   * Load configuration from memory
   *
   * Directly returns internally stored configuration values.
   *
   * @param defaults - Default configuration values, used when internal config is empty
   * @param schema - Optional configuration validation Schema
   * @param options - Configuration options
   * @returns Internally stored configuration data
   */
  readonly load = (
    defaults: T,
    schema?: Schema.Schema<T>,
    _options?: ConfigOptions<T>,
  ): Effect.Effect<T, ConfigError> => {
    const internalConfig = this.internalConfig

    return Effect.gen(function* () {
      let config = { ...defaults, ...internalConfig }

      if (schema) {
        const decoded = yield* Schema.decodeUnknown(schema)(config)
        config = decoded
      }

      return config
    })
  }

  /**
   * Save configuration to memory
   *
   * Directly updates internally stored configuration values.
   *
   * @param config - Configuration object to save
   * @param options - Configuration options
   * @returns Effect after save operation completes
   */
  readonly save = (config: T, _options?: ConfigOptions<T>): Effect.Effect<void, never> =>
    Effect.sync(() => {
      this.internalConfig = { ...config }
    })

  /**
   * Watch for configuration changes
   *
   * **Note**: In-memory storage does not support file watching, this method returns empty Stream.
   *
   * @returns Empty change event Stream
   */
  readonly watch = (): Stream.Stream<never, never, never> => {
    return Stream.empty
  }
}

/**
 * Layer for in-memory storage service
 *
 * @template T - Configuration type
 * @returns Layer for storage service
 */
export const MemoryStorageLive = <T extends Record<string, unknown>>(): Layer.Layer<
  StorageTag,
  never,
  never
> =>
  Layer.effect(
    StorageTag,
    Effect.sync(() => {
      const storage = new MemoryStorage<T>()
      return {
        _tag: 'Storage' as const,
        load: (defaults, schema, options) => storage.load(defaults, schema, options as any),
        save: (config, options) => storage.save(config, options as any),
        watch: () => storage.watch(),
      }
    }),
  )
