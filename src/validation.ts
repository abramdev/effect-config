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
 * Validates the flat structure of the configuration
 *
 * Checks if all values in the configuration are flat structures (primitive types, null, or arrays)
 * If multiple invalid fields are found, collects all errors and reports them at once
 *
 * @param config - The configuration object to validate
 * @returns Effect of validation result, returns ConfigValidationErrors on failure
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
        message: `Configuration item "${key}" must be flat (primitive types, null, or arrays), nested objects are not supported`,
        key,
        value,
        cause: undefined,
      }),
    )
  }

  const errors = invalidEntries.map(([key, value]) => ({
    key,
    value,
    message: `Configuration item "${key}" must be flat (primitive types, null, or arrays), nested objects are not supported`,
  }))

  return Effect.fail(
    new ConfigValidationErrors({
      errors,
      message: `Found ${errors.length} configuration items that do not meet the flat structure requirement`,
    }),
  )
}

/**
 * Gets the actual type description of a value
 *
 * @param value - The value to check
 * @returns Actual type description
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
 * Derives expected type description from Schema
 *
 * @param schema - The Schema used for validation
 * @param expectedType - Optional type description override
 * @returns Expected type description
 */
const getExpectedType = <A>(schema: Schema.Schema<A>, expectedType?: string): string => {
  return expectedType ?? schema.ast._tag
}

/**
 * Validates the type of configuration values
 *
 * Performs type validation on the specified value using Schema
 *
 * @template A - The type decoded by Schema
 * @param key - Configuration key
 * @param value - Configuration value
 * @param schema - The Schema used for validation
 * @param expectedType - Optional expected type description (for error messages)
 * @returns Effect of validation result, returns TypeValidationError on failure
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
          message: `Configuration item "${key}" expected type ${expectedTypeLabel}, but got ${actualType}`,
          key,
          expectedType: expectedTypeLabel,
          actualValue: value,
          cause: error,
        }),
    ),
  )
}

/**
 * Batch validates configuration types
 *
 * Validates multiple configuration item types using Schema, collecting all errors
 *
 * @param validations - Array of validation rules, each containing key, value, and schema
 * @returns Effect of validation result, returns ConfigValidationErrors on failure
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
          message: `Found ${errors.length} configuration items with type validation failures`,
        }),
      )
    }

    return yield* Effect.void
  })
}

/**
 * Validates required fields
 *
 * Checks if specified keys exist in the configuration and values are not undefined
 *
 * @param config - Configuration object
 * @param requiredKeys - Array of required field keys
 * @returns Effect of validation result, returns ConfigValidationErrors on failure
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
        message: `Required field "${key}" is missing or has value undefined`,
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
      message: `Found ${errors.length} missing required fields`,
    }),
  )
}

// ============================================================================
// Configuration serialization/deserialization validation
// ============================================================================

/**
 * Validates configuration (before save)
 *
 * @template T - Configuration type
 * @param config - The configuration to validate
 * @param schema - Optional Schema
 * @param configPath - Configuration file path (for error messages)
 * @returns Effect of validated configuration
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
          message: `Configuration validation failed${configPath ? ` [${configPath}]` : ''}: ${error}`,
          data: config,
          cause: error,
        }),
    ),
  )
}

/**
 * Decodes configuration (after load)
 *
 * @template T - Configuration type
 * @param config - Configuration to decode
 * @param schema - Optional Schema
 * @returns Effect containing the decoded configuration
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
