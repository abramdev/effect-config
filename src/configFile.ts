import type { ConfigOptions, ConfigError } from './types'
import { ConfigValidationError } from './types'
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
 * 默认扁平配置值 Schema
 * 仅允许基本类型、null 和数组
 */
const FlatConfigValueSchema: Schema.Schema<any> = Schema.Union(
  Schema.String,
  Schema.Number,
  Schema.Boolean,
  Schema.Null,
  Schema.Array(Schema.Unknown),
)

/**
 * 默认扁平配置 Schema
 * 使用动态键值对，值必须是扁平类型
 */
export const defaultFlatConfigSchema = Schema.Record({
  key: Schema.String,
  value: FlatConfigValueSchema,
})

/**
 * 验证值是否为扁平结构
 * 仅允许基本类型、null 和数组
 *
 * @param value - 待验证的值
 * @returns 如果是扁平结构返回 true，否则返回 false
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
 * 验证配置对象是否为扁平结构
 *
 * @param config - 配置对象
 * @returns 如果结构无效则返回失败 Effect，错误类型为 ConfigValidationError
 */
const validateFlatStructure = (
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
 * 获取配置文件的完整路径
 *
 * @param options - 配置选项，包含配置文件名、目录等
 * @returns 返回配置文件的完整路径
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
 * 从文件加载配置
 *
 * 如果配置文件不存在，返回默认值。
 * 如果文件存在但解析失败，也返回默认值。
 *
 * @template T - 配置类型
 * @param configPath - 配置文件路径
 * @param defaults - 默认配置值
 * @param schema - 可选的配置验证 Schema
 * @returns 返回加载的配置，失败时返回默认值
 */
export const loadConfigFromFile = <T extends Record<string, unknown>>(
  configPath: string,
  defaults: T,
  schema?: Schema.Schema<T>,
): Effect.Effect<T, ConfigError, FileSystemInterface> =>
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
 * 保存配置到文件
 *
 * 如果配置文件目录不存在，将自动创建（包括父目录）。
 * 配置以 JSON 格式保存，使用 2 空格缩进。
 *
 * @template T - 配置类型
 * @param configPath - 配置文件路径
 * @param config - 要保存的配置对象
 * @returns 保存完成后的 Effect
 */
export const saveConfigToFile = <T extends Record<string, unknown>>(
  configPath: string,
  config: T,
): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface> =>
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
