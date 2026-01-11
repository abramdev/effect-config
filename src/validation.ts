import * as Effect from 'effect/Effect'
import * as Either from 'effect/Either'
import * as Schema from 'effect/Schema'
import type { ParseError } from 'effect/ParseResult'

import {
  ConfigValidationErrors,
  TypeValidationError,
  ConfigValidationError,
  RequiredFieldError,
  JsonSerializeError,
} from './errors'
import { isFlatValue } from './file'

/**
 * 验证配置的扁平结构
 *
 * 检查配置中的所有值是否为扁平结构（基本类型、null 或数组）
 * 如果发现多个无效字段，会收集所有错误并一次性报告
 *
 * @param config - 要验证的配置对象
 * @returns 验证结果的 Effect，失败时返回 ConfigValidationErrors
 */
export const validateFlatStructure = (
  config: Record<string, unknown>,
): Effect.Effect<void, ConfigValidationErrors | ConfigValidationError> => {
  const invalidEntries = Object.entries(config).filter(([, value]) => !isFlatValue(value))

  if (invalidEntries.length === 0) {
    return Effect.void
  }

  if (invalidEntries.length === 1) {
    const [key, value] = invalidEntries[0]
    return Effect.fail(
      new ConfigValidationError({
        message: `配置项 "${key}" 的值必须是扁平结构（基本类型、null 或数组），不支持嵌套对象`,
        key,
        value,
        cause: undefined,
      }),
    )
  }

  const errors = invalidEntries.map(([key, value]) => ({
    key,
    value,
    message: `配置项 "${key}" 的值必须是扁平结构（基本类型、null 或数组），不支持嵌套对象`,
  }))

  return Effect.fail(
    new ConfigValidationErrors({
      errors,
      message: `发现 ${errors.length} 个配置项不符合扁平结构要求`,
    }),
  )
}

/**
 * 获取值的实际类型描述
 *
 * @param value - 要检查的值
 * @returns 实际类型描述
 */
const getActualType = (value: unknown): string => {
  if (value === null) {
    return 'null'
  }

  if (Array.isArray(value)) {
    return 'array'
  }

  return typeof value
}

/**
 * 从 Schema 推导期望类型描述
 *
 * @param schema - 用于验证的 Schema
 * @param expectedType - 可选的类型描述覆盖
 * @returns 期望类型描述
 */
const getExpectedType = <A>(schema: Schema.Schema<A>, expectedType?: string): string => {
  return expectedType ?? schema.ast._tag
}

/**
 * 验证配置值的类型
 *
 * 使用 Schema 对指定值进行类型验证
 *
 * @template A - Schema 解码后的类型
 * @param key - 配置键
 * @param value - 配置值
 * @param schema - 用于验证的 Schema
 * @param expectedType - 可选的期望类型描述（用于错误提示）
 * @returns 验证结果的 Effect，失败时返回 TypeValidationError
 */
export const validateType = <A>(
  key: string,
  value: unknown,
  schema: Schema.Schema<A>,
  expectedType?: string,
): Effect.Effect<void, TypeValidationError> => {
  const actualType = getActualType(value)
  const expectedTypeLabel = getExpectedType(schema, expectedType)

  return Schema.decodeUnknown(schema)(value).pipe(
    Effect.asVoid,
    Effect.mapError(
      (error) =>
        new TypeValidationError({
          message: `配置项 "${key}" 的类型应为 ${expectedTypeLabel}，实际为 ${actualType}`,
          key,
          expectedType: expectedTypeLabel,
          actualValue: value,
          cause: error,
        }),
    ),
  )
}

/**
 * 批量验证配置类型
 *
 * 使用 Schema 验证多个配置项的类型，收集所有错误
 *
 * @param validations - 验证规则数组，每个规则包含 key、value 和 schema
 * @returns 验证结果的 Effect，失败时返回 ConfigValidationErrors
 */
export const validateTypes = (
  validations: Array<{
    key: string
    value: unknown
    schema: Schema.Schema<unknown>
    expectedType?: string
  }>,
): Effect.Effect<void, ConfigValidationErrors> => {
  return Effect.gen(function* () {
    const errors: Array<{
      key: string
      value: unknown
      message: string
    }> = []

    for (const { key, value, schema, expectedType } of validations) {
      const result = yield* Effect.either(validateType(key, value, schema, expectedType))
      if (Either.isLeft(result)) {
        const error = result.left
        if (error._tag === 'TypeValidationError') {
          errors.push({
            key,
            value,
            message: error.message,
          })
        }
      }
    }

    if (errors.length > 0) {
      return yield* Effect.fail(
        new ConfigValidationErrors({
          errors,
          message: `发现 ${errors.length} 个配置项类型验证失败`,
        }),
      )
    }

    return yield* Effect.void
  })
}

/**
 * 验证必填字段
 *
 * 检查指定的键是否存在于配置中且值不为 undefined
 *
 * @param config - 配置对象
 * @param requiredKeys - 必填字段的键数组
 * @returns 验证结果的 Effect，失败时返回 ConfigValidationErrors
 */
export const validateRequiredFields = (
  config: Record<string, unknown>,
  requiredKeys: string[],
): Effect.Effect<void, RequiredFieldError | ConfigValidationErrors> => {
  const errors: Array<{
    key: string
    value: unknown
    message: string
  }> = []

  for (const key of requiredKeys) {
    if (!(key in config) || config[key] === undefined) {
      errors.push({
        key,
        value: config[key],
        message: `必填字段 "${key}" 缺失或值为 undefined`,
      })
    }
  }

  if (errors.length === 0) {
    return Effect.void
  }

  if (errors.length === 1) {
    const { key, message } = errors[0]
    return Effect.fail(
      new RequiredFieldError({
        message,
        key,
        cause: undefined,
      }),
    )
  }

  return Effect.fail(
    new ConfigValidationErrors({
      errors,
      message: `发现 ${errors.length} 个必填字段缺失`,
    }),
  )
}

// ============================================================================
// 配置序列化/反序列化验证
// ============================================================================

/**
 * 验证配置（保存前）
 *
 * @template T - 配置类型
 * @param config - 要验证的配置
 * @param schema - 可选的 Schema
 * @param configPath - 配置文件路径（用于错误信息）
 * @returns 验证后的配置 Effect
 */
export const validateConfigForSave = <T>(
  config: T,
  schema?: Schema.Schema<T>,
  configPath?: string,
): Effect.Effect<T, JsonSerializeError> => {
  if (!schema) {
    return Effect.succeed(config)
  }

  return Schema.decodeUnknown(schema)(config).pipe(
    Effect.mapError(
      (error) =>
        new JsonSerializeError({
          message: `配置验证失败${configPath ? ` [${configPath}]` : ''}: ${error}`,
          data: config,
          cause: error,
        }),
    ),
  )
}

/**
 * 解码配置（加载后）
 *
 * @template T - 配置类型
 * @param config - 要解码的配置
 * @param schema - 可选的 Schema
 * @returns 解码后的配置 Effect
 */
export const decodeConfigAfterLoad = <T>(
  config: T,
  schema?: Schema.Schema<T>,
): Effect.Effect<T, ParseError | never> => {
  if (!schema) {
    return Effect.succeed(config)
  }

  return Schema.decodeUnknown(schema)(config)
}
