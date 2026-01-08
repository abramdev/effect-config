import type { ConfigOptions } from './types'
import type { PlatformError } from '@effect/platform/Error'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as ParseResult from 'effect/ParseResult'
import * as Option from 'effect/Option'
import { FileSystem as FileSystemTag } from '@effect/platform/FileSystem'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import { Path as PathTag } from '@effect/platform/Path'
import type { Path as PathInterface } from '@effect/platform/Path'

/**
 * Default flat config value Schema
 * Only allows basic types, null, and arrays
 */
const FlatConfigValueSchema: Schema.Schema<any> = Schema.Union(
  Schema.String,
  Schema.Number,
  Schema.Boolean,
  Schema.Null,
  Schema.Array(Schema.Unknown),
)

/**
 * Default flat config Schema
 * Uses dynamic key-value pairs, values must be flat types
 */
export const defaultFlatConfigSchema = Schema.Record({
  key: Schema.String,
  value: FlatConfigValueSchema,
})

/**
 * Validate if value is a flat structure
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
 * Validate if config object is a flat structure
 *
 * @param config - Config object
 * @returns Returns void if config is a flat structure, otherwise throws ParseError
 */
const validateFlatStructure = (config: Record<string, unknown>): Effect.Effect<void, never> => {
  const entries = Object.entries(config)
  for (const [key, value] of entries) {
    if (!isFlatValue(value)) {
      throw new Error(`配置项 "${key}" 的值必须是扁平结构（基本类型、null 或数组），不支持嵌套对象`)
    }
  }
  return Effect.void
}

/**
 * Get the full path to the config file
 *
 * @param options - Config options, includes config file name, directory, etc.
 * @returns Returns the full path to the config file
 */
export const getConfigPath = (
  options: ConfigOptions<any>,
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
 * Load config from file
 *
 * If config file does not exist, returns default values.
 * If file exists but parsing fails, also returns default values.
 *
 * @template T - Config type
 * @param configPath - Config file path
 * @param defaults - Default config values
 * @param schema - Optional schema for validating config
 * @returns Returns loaded config, or defaults on failure
 */
export const loadConfigFromFile = <T extends Record<string, unknown>>(
  configPath: string,
  defaults: T,
  schema?: Schema.Schema<T>,
): Effect.Effect<T, PlatformError | ParseResult.ParseError, FileSystemInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag

    const fileExists = yield* fs.exists(configPath)
    if (!fileExists) {
      return defaults
    }

    const content = yield* fs.readFileString(configPath)
    const parsed = JSON.parse(content)
    const merged = { ...defaults, ...parsed }

    if (schema) {
      return yield* Schema.decodeUnknown(schema)(merged)
    }

    yield* validateFlatStructure(merged)
    return merged
  })

/**
 * Save config to file
 *
 * If the directory of the config file does not exist, it will be automatically created (including parent directories).
 * Config is saved in JSON format with 2-space indentation.
 *
 * @template T - Config type
 * @param configPath - Config file path
 * @param config - Config object to save
 * @returns Effect after save is complete
 */
export const saveConfigToFile = <T extends Record<string, unknown>>(
  configPath: string,
  config: T,
): Effect.Effect<void, PlatformError, FileSystemInterface | PathInterface> =>
  Effect.gen(function* () {
    const fs = yield* FileSystemTag
    const path = yield* PathTag

    const dir = path.dirname(configPath)
    const dirExists = yield* fs.exists(dir)
    if (!dirExists) {
      yield* fs.makeDirectory(dir, { recursive: true })
    }

    const content = JSON.stringify(config, null, 2)
    yield* fs.writeFileString(configPath, content)
  })
