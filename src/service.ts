import type { Scope as ScopeInterface } from 'effect/Scope'

import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as PubSub from 'effect/PubSub'
import * as Ref from 'effect/Ref'
import * as Stream from 'effect/Stream'

import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'

import type {
  ConfigChangeEvent,
  ConfigOptions,
  ConfigService,
  FlatConfigValue,
  OnDidAnyChangeCallback,
  OnDidChangeCallback,
  Storage,
  Unsubscribe,
} from './types'
import type { ConfigError } from './errors'
import { ConfigValidationError } from './errors'
import { StorageTag } from './types'
import { isFlatValue } from './file'

/**
 * Create a configuration service instance
 *
 * This function creates a configuration service with persistence support.
 * Configuration is automatically loaded from storage and saved after modifications.
 *
 * @template T - Configuration type, must be an object type
 * @param options - Configuration options
 * @param options.defaults - Default configuration values (optional)
 * @param options.configName - Configuration file name (default: "config")
 * @param options.fileExtension - File extension (default: "json")
 * @param options.schema - Configuration validation Schema (optional)
 * @param options.watch - Whether to watch for file changes (default: false)
 * @returns Effect returning configuration service instance
 */
export const makeConfigService = <T extends Record<string, unknown>, R = never>(
  options: ConfigOptions<T>,
): Effect.Effect<ConfigService<T, R>, ConfigError, R | ScopeInterface | StorageTag> => {
  return Effect.gen(function* () {
    /** Merged configuration options with defaults */
    const mergedOptions = {
      configName: 'config',
      fileExtension: 'json',
      ...options,
    }

    /** Default configuration values */
    const defaults = mergedOptions.defaults ?? ({} as T)

    /** Configuration validation Schema */
    const schema = mergedOptions.schema

    /** Whether to watch for file changes */
    const shouldWatch = mergedOptions.watch ?? false

    /** Auto-save debounce time */
    const debounceMs = mergedOptions.debounceMs ?? 0

    /** Whether to enable auto-save */
    const autoSave = mergedOptions.autoSave ?? true

    /** Storage service */
    const storage = (yield* StorageTag) as Storage<T, R>

    /** Initial configuration value */
    const initialConfig = yield* storage.load(defaults, schema, mergedOptions)

    /** Reference to stored configuration */
    const storeRef = yield* Ref.make<T>(initialConfig)

    /** Reference to debounce timer Fiber */
    const timerRef = yield* Ref.make<Option.Option<Fiber.RuntimeFiber<void, ConfigError>>>(
      Option.none(),
    )

    /** Reference to change listeners */
    const listenersRef = yield* Ref.make<Map<string, Set<OnDidChangeCallback<FlatConfigValue>>>>(
      new Map(),
    )

    /** Reference to global change listeners */
    const globalListenersRef = yield* Ref.make<Set<OnDidAnyChangeCallback<T>>>(new Set())

    /** PubSub event queue capacity */
    const eventCapacity = mergedOptions.eventQueueCapacity ?? 1000
    /** Whether to use sliding strategy for events */
    const useSliding = mergedOptions.useSlidingEvents ?? false

    /** PubSub for specific key change events */
    const keyEventPubSub = yield* useSliding
      ? PubSub.sliding<ConfigChangeEvent<T>>(eventCapacity)
      : PubSub.bounded<ConfigChangeEvent<T>>(eventCapacity)

    /** PubSub for global change events */
    const globalEventPubSub = yield* useSliding
      ? PubSub.sliding<ConfigChangeEvent<T>>(eventCapacity)
      : PubSub.bounded<ConfigChangeEvent<T>>(eventCapacity)

    /**
     * Save configuration
     *
     * Save current configuration to storage
     *
     * @returns Effect for save operation
     */
    const save = (): Effect.Effect<void, ConfigError, R> =>
      Effect.gen(function* () {
        const store = yield* Ref.get(storeRef)
        yield* storage.save(store, mergedOptions)
      })

    /**
     * Debounced save configuration
     *
     * Debounce save operations to avoid frequent writes
     *
     * @returns Effect for debounced save operation
     */
    const debouncedSave = (): Effect.Effect<void, ConfigError, R> =>
      Effect.gen(function* () {
        // Cancel any existing timer
        const currentTimer = yield* Ref.get(timerRef)
        if (Option.isSome(currentTimer)) {
          yield* Fiber.interrupt(currentTimer.value)
        }

        if (debounceMs <= 0) {
          // No debounce, save immediately
          yield* save()
        } else {
          // Create new debounce timer
          const timer = yield* Effect.fork(Effect.sleep(debounceMs).pipe(Effect.zipRight(save())))
          yield* Ref.set(timerRef, Option.some(timer))
        }
      })

    /**
     * Notify listeners of changes
     */
    const notifyChange = (
      key: string,
      newValue: FlatConfigValue | undefined,
      oldValue: FlatConfigValue | undefined,
    ): Effect.Effect<void, never, never> =>
      Effect.gen(function* () {
        const currentConfig = yield* Ref.get(storeRef)

        // Define change event
        const event: ConfigChangeEvent<T> = {
          key,
          newValue,
          oldValue,
          config: currentConfig,
        }

        // Notify specific key listeners (old callback system)
        const listeners = yield* Ref.get(listenersRef)
        const keyListeners = listeners.get(key)
        if (keyListeners) {
          for (const callback of keyListeners) {
            const result = callback(newValue, oldValue)
            // If callback returns Effect, execute it
            if (result !== undefined && typeof result === 'object' && '_op' in result) {
              yield* result as Effect.Effect<void>
            }
          }
        }

        // Notify global listeners (old callback system)
        const globalListeners = yield* Ref.get(globalListenersRef)
        for (const callback of globalListeners) {
          const result = callback(event)
          // If callback returns Effect, execute it
          if (result !== undefined && typeof result === 'object' && '_op' in result) {
            yield* result as Effect.Effect<void>
          }
        }

        // Publish to PubSub (new event system)
        yield* PubSub.publish(keyEventPubSub, event)
        yield* PubSub.publish(globalEventPubSub, event)
      })

    /**
     * Get configuration item
     *
     * Get configuration value for specified key using flat structure
     *
     * @param key - Configuration key using flat naming convention
     * @returns Option of configuration value, None if not exists
     */
    const get = (key: string): Effect.Effect<Option.Option<FlatConfigValue>, never, never> =>
      Ref.get(storeRef).pipe(
        Effect.map((store) => {
          const value = store[key as keyof T]
          if (key in store) {
            return Option.some(value as FlatConfigValue)
          }
          return Option.none()
        }),
      )

    /**
     * Set configuration item
     *
     * Supports two calling patterns:
     * 1. Set single key-value: set('key', value)
     * 2. Batch set multiple key-values: set({ key1: value1, key2: value2 })
     *
     * @param keyOrItems - Configuration key or object with multiple key-value pairs
     * @param value - Configuration value (used only when first parameter is a string)
     * @returns Effect for set operation
     */
    const set = (
      keyOrItems: string | Record<string, FlatConfigValue>,
      value?: FlatConfigValue,
    ): Effect.Effect<void, ConfigError, R> =>
      Effect.gen(function* () {
        if (typeof keyOrItems === 'string') {
          if (value === undefined) {
            return yield* Effect.fail(
              new ConfigValidationError({
                message: `Configuration value for "${keyOrItems}" cannot be undefined`,
                key: keyOrItems,
                value,
              }),
            )
          }

          if (!isFlatValue(value)) {
            return yield* Effect.fail(
              new ConfigValidationError({
                message: `Configuration value for "${keyOrItems}" must be a flat structure (primitive type, null, or array), nested objects are not supported`,
                key: keyOrItems,
                value,
              }),
            )
          }

          const oldValue = yield* Ref.get(storeRef).pipe(
            Effect.map((store) => store[keyOrItems as keyof T]),
          )

          yield* Ref.update(storeRef, (store) => ({
            ...store,
            [keyOrItems]: value as T[keyof T],
          }))

          yield* notifyChange(keyOrItems, value, oldValue as FlatConfigValue | undefined)
        } else {
          const items = keyOrItems

          for (const [key, itemValue] of Object.entries(items)) {
            if (!isFlatValue(itemValue)) {
              return yield* Effect.fail(
                new ConfigValidationError({
                  message: `Configuration value for "${key}" must be a flat structure (primitive type, null, or array), nested objects are not supported`,
                  key,
                  value: itemValue,
                }),
              )
            }
          }

          const oldValues = yield* Ref.get(storeRef).pipe(
            Effect.map((store) => {
              const result: Record<string, FlatConfigValue | undefined> = {}
              for (const key of Object.keys(items)) {
                result[key] = store[key as keyof T] as FlatConfigValue | undefined
              }
              return result
            }),
          )

          yield* Ref.update(storeRef, (store) => ({
            ...store,
            ...Object.fromEntries(
              Object.entries(items).map(([key, itemValue]) => [key, itemValue as T[keyof T]]),
            ),
          }))

          for (const [key, itemValue] of Object.entries(items)) {
            yield* notifyChange(key, itemValue, oldValues[key])
          }
        }

        if (autoSave) {
          yield* debouncedSave()
        }
      })

    /**
     * Delete configuration item
     *
     * Delete configuration for specified key using flat structure, auto-save
     *
     * @param key - Configuration key using flat naming convention
     * @returns Effect for delete operation
     */
    const remove = (key: string): Effect.Effect<void, ConfigError, R> =>
      Effect.gen(function* () {
        const oldValue = yield* Ref.get(storeRef).pipe(Effect.map((store) => store[key as keyof T]))

        yield* Ref.update(storeRef, (store) => {
          const entries = Object.entries(store as Record<string, unknown>)
          const filtered = entries.filter(([k]) => k !== key)
          return Object.fromEntries(filtered) as T
        })

        yield* notifyChange(key, undefined, oldValue as FlatConfigValue | undefined)

        if (autoSave) {
          yield* debouncedSave()
        }
      })

    /**
     * Clear configuration
     *
     * Reset configuration to default values, auto-save
     *
     * @returns Effect for clear operation
     */
    const clear = (): Effect.Effect<void, ConfigError, R> =>
      Effect.gen(function* () {
        // Get current configuration for comparison
        const currentConfig = yield* Ref.get(storeRef)

        // Compare changes
        const changes: Array<{
          key: string
          newValue: FlatConfigValue | undefined
          oldValue: FlatConfigValue | undefined
        }> = []

        for (const key of Object.keys(currentConfig)) {
          const oldValue = currentConfig[key as keyof T] as FlatConfigValue
          const newValue = defaults[key] as FlatConfigValue | undefined

          // Only record if value changed
          if (oldValue !== newValue) {
            changes.push({ key, newValue, oldValue })
          }
        }

        // Check for new keys (exist in defaults but not in current config)
        for (const key of Object.keys(defaults)) {
          if (!(key in currentConfig)) {
            const newValue = defaults[key] as FlatConfigValue
            changes.push({ key, newValue, oldValue: undefined })
          }
        }

        // Update storage to defaults
        yield* Ref.set(storeRef, defaults)

        // Notify all changes
        for (const change of changes) {
          yield* notifyChange(change.key, change.newValue, change.oldValue)
        }

        if (autoSave) {
          yield* debouncedSave()
        }
      })

    /**
     * Check if configuration item exists
     *
     * Check if specified key exists in configuration using flat structure
     *
     * @param key - Configuration key using flat naming convention
     * @returns Boolean indicating if key exists
     */
    const has = (key: string): Effect.Effect<boolean, never, never> =>
      Ref.get(storeRef).pipe(Effect.map((store) => key in store))

    /**
     * Reload configuration
     *
     * Reload configuration from storage and update in-memory values
     *
     * @returns Effect for reload operation
     */
    const reload = (): Effect.Effect<void, ConfigError, R> =>
      Effect.gen(function* () {
        // Get current configuration for comparison
        const currentConfig = yield* Ref.get(storeRef)

        // Load new configuration from storage
        const loadedConfig = yield* storage.load(defaults, schema, mergedOptions)

        // Compare changes
        const changes: Array<{
          key: string
          newValue: FlatConfigValue | undefined
          oldValue: FlatConfigValue | undefined
        }> = []

        for (const key of Object.keys(loadedConfig)) {
          const oldValue = currentConfig[key as keyof T] as FlatConfigValue | undefined
          const newValue = loadedConfig[key as keyof T] as FlatConfigValue | undefined

          // Only record if value changed
          if (oldValue !== newValue) {
            changes.push({ key, newValue, oldValue })
          }
        }

        // Check for deleted keys
        for (const key of Object.keys(currentConfig)) {
          if (!(key in loadedConfig)) {
            const oldValue = currentConfig[key as keyof T] as FlatConfigValue
            changes.push({ key, newValue: undefined, oldValue })
          }
        }

        // Update storage
        yield* Ref.set(storeRef, loadedConfig)

        // Notify all changes
        for (const change of changes) {
          yield* notifyChange(change.key, change.newValue, change.oldValue)
        }
      })

    if (shouldWatch) {
      // Use controlled Fiber to bind watch lifecycle
      yield* Effect.forkScoped(
        storage.watch().pipe(
          Stream.runForEach((event) => {
            if (event._tag === 'Update' || event._tag === 'Create') {
              return reload().pipe(
                Effect.catchAllCause((cause) =>
                  Effect.logError('Failed to reload config').pipe(
                    Effect.annotateLogs('event', event._tag),
                    Effect.annotateLogs('cause', String(cause)),
                  ),
                ),
              )
            }
            if (event._tag === 'Remove') {
              // Keep current state when file is deleted, don't reload
              // This ensures in-memory config remains available even if config file is accidentally deleted
              return Effect.log('Config file deleted, preserving in-memory state').pipe(
                Effect.annotateLogs('event', 'file_deleted'),
                Effect.annotateLogs('action', 'preserve_state'),
              )
            }
            return Effect.void
          }),
        ),
      )
    }

    /**
     * Listen for changes to specific key
     */
    const onChange = (
      key: string,
      callback: OnDidChangeCallback<FlatConfigValue>,
    ): Effect.Effect<Unsubscribe, never, never> =>
      Effect.gen(function* () {
        yield* Ref.update(listenersRef, (listeners) => {
          const keyListeners = listeners.get(key) ?? new Set()
          keyListeners.add(callback)
          listeners.set(key, keyListeners)
          return listeners
        })

        return Effect.gen(function* () {
          yield* Ref.update(listenersRef, (listeners) => {
            const keyListeners = listeners.get(key)
            if (keyListeners) {
              keyListeners.delete(callback)
              if (keyListeners.size === 0) {
                listeners.delete(key)
              }
            }
            return listeners
          })
        })
      })

    /**
     * Listen for any configuration changes
     */
    const onAnyChange = (
      callback: OnDidAnyChangeCallback<T>,
    ): Effect.Effect<Unsubscribe, never, never> =>
      Effect.gen(function* () {
        yield* Ref.update(globalListenersRef, (listeners) => {
          listeners.add(callback)
          return listeners
        })

        return Effect.gen(function* () {
          yield* Ref.update(globalListenersRef, (listeners) => {
            listeners.delete(callback)
            return listeners
          })
        })
      })

    /**
     * Subscribe to specific key change events using Stream
     *
     * Create a change event stream filtered to specified key
     *
     * @param key - Configuration key to listen to
     * @returns Stream of change events for specified key
     */
    const onChangeStream = (
      key: string,
    ): Stream.Stream<ConfigChangeEvent<T>, never, ScopeInterface> =>
      Stream.unwrapScoped(
        Effect.gen(function* () {
          const dequeue = yield* PubSub.subscribe(keyEventPubSub)
          return Stream.fromQueue(dequeue, {
            shutdown: false,
          }).pipe(Stream.filter((event) => event.key === key))
        }),
      )

    /**
     * Subscribe to all configuration change events using Stream
     *
     * Create a stream containing all configuration change events
     *
     * @returns Stream of all configuration change events
     */
    const onAnyChangeStream = (): Stream.Stream<ConfigChangeEvent<T>, never, ScopeInterface> =>
      Stream.unwrapScoped(
        Effect.gen(function* () {
          const dequeue = yield* PubSub.subscribe(globalEventPubSub)
          return Stream.fromQueue(dequeue, {
            shutdown: false,
          })
        }),
      )

    return {
      get,
      set,
      delete: remove,
      clear,
      has,
      save,
      reload,
      onChange,
      onAnyChange,
      onChangeStream,
      onAnyChangeStream,
    }
  })
}

/**
 * Configuration service Context Tag
 *
 * Used to get configuration service instance in Effect context.
 */
export class ConfigTag extends Context.Tag('Config')<
  ConfigTag,
  ConfigService<Record<string, unknown>, unknown>
>() {}

/**
 * Create configuration service Layer
 *
 * This Layer provides configuration service.
 * Storage service must be provided manually when using.
 *
 * @template T - Configuration type
 * @template R - Storage dependency type
 * @param options - Configuration options
 * @returns Layer for configuration service
 */
export const ConfigLive = <T extends Record<string, unknown>, R = never>(
  options: ConfigOptions<T>,
): Layer.Layer<ConfigTag, ConfigError, StorageTag | R> =>
  Layer.scoped(ConfigTag, makeConfigService<T, R>(options))

/**
 * Create complete configuration service Layer (includes all dependencies)
 *
 * This Layer provides configuration service, Storage, and platform dependencies.
 *
 * @template T - Configuration type
 * @template R - Storage dependency type
 * @param options - Configuration options
 * @param storageLayer - Storage service Layer
 * @returns Layer for configuration service including all dependencies
 */
export const ConfigLayer = <T extends Record<string, unknown>, R>(
  options: ConfigOptions<T>,
  storageLayer: Layer.Layer<StorageTag, never, R>,
): Layer.Layer<ConfigTag, ConfigError, R> => {
  /** Platform dependencies Layer */
  const platformLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)
  /** Merged Storage Layer */
  const storageLive = Layer.provide(storageLayer, platformLayer)

  return Layer.provide(ConfigLive(options), storageLive)
}
