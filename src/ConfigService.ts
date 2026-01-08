import type { ConfigOptions, Config, FlatConfigValue } from './types'
import type { PlatformError } from '@effect/platform/Error'

import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Ref from 'effect/Ref'
import * as Stream from 'effect/Stream'
import * as ParseResult from 'effect/ParseResult'
import { FileSystem as FileSystemTag } from '@effect/platform/FileSystem'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import type { WatchEvent } from '@effect/platform/FileSystem'
import type { Path as PathInterface } from '@effect/platform/Path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'

import { getConfigPath, loadConfigFromFile, saveConfigToFile } from './configFile'

/**
 * Validate if the value is a flat structure
 * Only allows basic types, null, and arrays
 *
 * @param value - The value to validate
 * @returns Returns true if it is a flat structure, otherwise returns false
 */
const isFlatValue = (value: unknown): boolean => {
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

/**
 * Create a config service instance
 *
 * This function creates a config service that supports file persistence.
 * Configurations are automatically loaded from files and saved after modifications.
 *
 * @template T - Config type, must be an object type
 * @param options - Configuration options
 * @param options.defaults - Default config values (optional)
 * @param options.cwd - Config file directory (default: "~/.config/app")
 * @param options.configName - Config file name (default: "config")
 * @param options.fileExtension - File extension (default: "json")
 * @param options.schema - Schema for validating config (optional)
 * @param options.watch - Whether to watch file changes (default: false)
 * @returns Returns an Effect of the config service instance
 */
export const makeConfig = <T extends Record<string, unknown>>(
  options: ConfigOptions<T> = {},
): Effect.Effect<
  Config<T, FileSystemInterface | PathInterface>,
  PlatformError | ParseResult.ParseError,
  FileSystemInterface | PathInterface
> => {
  return Effect.gen(function* () {
    /** Merged config options including defaults */
    const mergedOptions = {
      configName: 'config',
      fileExtension: 'json',
      ...options,
    }

    /** Full path to the config file */
    const configPath = yield* getConfigPath(mergedOptions)

    /** Default values of the config */
    const defaults = mergedOptions.defaults ?? ({} as T)

    /** Schema for validating the config */
    const schema = mergedOptions.schema

    /** Whether to watch file changes */
    const shouldWatch = mergedOptions.watch ?? false

    /** Initial config value */
    const initialConfig = yield* loadConfigFromFile(configPath, defaults, schema)

    /** Reference storing the config */
    const storeRef = yield* Ref.make<T>(initialConfig)

    /** File system instance */
    const fs = yield* FileSystemTag

    /**
     * Save config to file
     *
     * Saves the current configuration to a file
     *
     * @returns Effect of the save operation
     * @throws PlatformError Thrown when file operation fails
     */
    const save = (): Effect.Effect<void, PlatformError, FileSystemInterface | PathInterface> =>
      Ref.get(storeRef).pipe(Effect.flatMap((store) => saveConfigToFile(configPath, store)))

    /**
     * Get config item
     *
     * Gets the config value for the specified key, supports dot notation
     *
     * @param key - Config key to get, supports dot notation
     * @returns Returns Option of config value, None if not exists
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
     * Set config item
     *
     * Sets the config value for the specified key, supports dot notation, and automatically saves to file
     *
     * @param key - Config key to set, supports dot notation
     * @param value - Config value to set, must be basic type, null or array
     * @returns Effect of set operation
     * @throws PlatformError Thrown when file operation fails
     */
    const set = (
      key: string,
      value: FlatConfigValue,
    ): Effect.Effect<void, PlatformError, FileSystemInterface | PathInterface> =>
      Effect.gen(function* () {
        if (!isFlatValue(value)) {
          yield* Effect.dieMessage(
            `Config item "${key}" value must be flat structure (basic types, null or arrays), nested objects are not supported`,
          )
        }
        yield* Ref.update(storeRef, (store) => ({
          ...store,
          [key]: value as T[keyof T],
        }))
        yield* save()
      })

    /**
     * Delete config item
     *
     * Deletes the config for specified key, supports dot notation, and automatically saves to file
     *
     * @param key - Config key to delete, supports dot notation
     * @returns Effect of delete operation
     * @throws PlatformError Thrown when file operation fails
     */
    const remove = (
      key: string,
    ): Effect.Effect<void, PlatformError, FileSystemInterface | PathInterface> =>
      Effect.gen(function* () {
        yield* Ref.update(storeRef, (store) => {
          const { [key]: _, ...rest } = store as any
          return rest as T
        })
        yield* save()
      })

    /**
     * Clear config
     *
     * Resets config to default values and automatically saves to file
     *
     * @returns Effect of clear operation
     * @throws PlatformError Thrown when file operation fails
     */
    const clear = (): Effect.Effect<void, PlatformError, FileSystemInterface | PathInterface> =>
      Effect.gen(function* () {
        yield* Ref.set(storeRef, defaults)
        yield* save()
      })

    /**
     * Check if config item exists
     *
     * Checks if specified key exists in config, supports dot notation
     *
     * @param key - Config key to check, supports dot notation
     * @returns Returns boolean indicating if key exists
     */
    const has = (key: string): Effect.Effect<boolean, never, never> =>
      Ref.get(storeRef).pipe(Effect.map((store) => key in store))

    /**
     * Reload config
     *
     * Reloads config from file and updates in-memory config values
     *
     * @returns Effect of reload operation
     * @throws PlatformError Thrown when file operation fails
     * @throws ParseResult.ParseError Thrown when config parsing fails
     */
    const reload = (): Effect.Effect<
      void,
      PlatformError | ParseResult.ParseError,
      FileSystemInterface
    > =>
      Effect.gen(function* () {
        const loadedConfig = yield* loadConfigFromFile(configPath, defaults, schema)
        yield* Ref.set(storeRef, loadedConfig)
      })

    if (shouldWatch) {
      yield* Effect.fork(
        fs.watch(configPath).pipe(
          Stream.runForEach((event) => {
            if (event._tag === 'Update' || event._tag === 'Create') {
              return reload().pipe(
                Effect.catchAll((error) => Effect.logError(`Failed to reload config: ${error}`)),
              )
            }
            return Effect.void
          }),
        ),
      )
    }

    return {
      get,
      set,
      delete: remove,
      clear,
      has,
      save,
      reload,
    }
  })
}

/**
 * Context Tag for config service
 *
 * Used to get config service instance in Effect context.
 */
export const ConfigTag =
  Context.GenericTag<Config<any, FileSystemInterface | PathInterface>>('Config')

/**
 * Create Layer for config service
 *
 * This Layer provides config service but does not include FileSystem and Path dependencies.
 * These dependencies need to be provided manually when using.
 *
 * @template T - Config type
 * @param options - Configuration options
 * @returns Returns Layer for config service
 */
export const ConfigLive = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<
  Config<T>,
  PlatformError | ParseResult.ParseError,
  FileSystemInterface | PathInterface
> => Layer.effect(ConfigTag as any, makeConfig(options))

/**
 * Create complete Layer for config service (including dependencies)
 *
 * This Layer provides both config service and its dependencies (FileSystem and Path).
 * Can be used directly without additional dependencies.
 *
 * @template T - Config type
 * @param options - Configuration options
 * @returns Returns Layer for config service with all dependencies
 */
export const ConfigLayer = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<Config<T>, PlatformError | ParseResult.ParseError> =>
  Layer.provide(
    ConfigLive(options),
    Layer.mergeAll(NodeFileSystem.layer, NodePath.layer) as any,
  ) as any
