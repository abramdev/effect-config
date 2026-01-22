/**
 * Test Utilities
 *
 * Helper functions for E2E tests to handle common type-safe patterns
 */

import * as Option from 'effect/Option'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { pipe } from 'effect/Function'
import { MigrationStepError, MigrationParseError } from '../src/errors'
import type { MigrationError } from '../src/errors'
import type { ParseError } from 'effect/ParseResult'

/**
 * Safely get value from Option with default
 *
 * @param option - Option to unwrap
 * @param defaultValue - Default value if Option is None
 * @returns Value from Option or default
 */
export const getOptValue = <T>(option: Option.Option<T>, defaultValue: T): T => {
  return Option.getOrElse(() => defaultValue)(option)
}

/**
 * Assert Option is Some and return value
 *
 * Use this in tests when you expect Option to always have a value
 *
 * @param option - Option to unwrap
 * @returns Value from Option
 * @throws Error if Option is None
 */
export const expectSome = <T>(option: Option.Option<T>): T => {
  if (Option.isSome(option)) {
    return option.value
  }
  throw new Error('Expected Option to be Some, but got None')
}

/**
 * Map array of Options to array of values using default
 *
 * @param options - Array of Options
 * @param defaultValue - Default value for None
 * @returns Array of values
 */
export const mapOptionsWithDefault = <T>(
  options: readonly Option.Option<T>[],
  defaultValue: T,
): T[] => {
  return options.map((opt) => getOptValue(opt, defaultValue))
}

/**
 * Decode unknown value using Schema
 *
 * @param schema - Schema to decode with
 * @param value - Unknown value to decode
 * @returns Effect of decoded value
 */
export const decodeUnknown = <T, I, R>(
  schema: Schema.Schema<T, I, R>,
  value: unknown,
): Effect.Effect<T, ParseError> => {
  return Schema.decodeUnknown(schema)(value) as Effect.Effect<T, ParseError>
}

/**
 * Create a typed Schema with proper type assertion
 *
 * Ensures Schema has correct [TypeId] property
 *
 * @param schema - Schema to type
 * @returns Typed Schema
 */
export const createTypedSchema = <T, I, R>(
  schema: Schema.Schema<T, I, R>,
): Schema.Schema<T, I, R> => {
  return schema
}

/**
 * Wrap migration error with proper MigrationStepError
 *
 * @param effect - Effect that may fail with ParseError or MigrationError
 * @param fromVersion - Source version
 * @param toVersion - Target version
 * @returns Effect with wrapped error
 */
export const wrapMigrationError = <T>(
  effect: Effect.Effect<T, ParseError | MigrationError>,
  fromVersion: string,
  toVersion: string,
): Effect.Effect<T, MigrationError> => {
  return Effect.mapError(effect, (error) => {
    if (error._tag === 'MigrationStepError' || error._tag === 'MigrationParseError') {
      return error
    }
    return new MigrationStepError({
      message: `Migration failed (${fromVersion} -> ${toVersion}): ${error.message}`,
      fromVersion,
      toVersion,
      cause: error,
    })
  })
}

/**
 * Create a migration function with proper error handling
 *
 * @param schema - Schema for previous version
 * @param transform - Transform function
 * @param fromVersion - Source version
 * @param toVersion - Target version
 * @returns Migration function
 */
export const createMigrationFunction = <Prev, Next>(
  schema: Schema.Schema<Prev, unknown, never>,
  transform: (prev: Prev) => Next,
  fromVersion: string,
  toVersion: string,
): ((prevData: unknown) => Effect.Effect<Next, MigrationError>) => {
  return (prevData: unknown) =>
    pipe(
      Schema.decodeUnknown(schema)(prevData),
      Effect.mapError(
        (error) =>
          new MigrationStepError({
            message: `Failed to decode previous version (${fromVersion})`,
            fromVersion,
            toVersion,
            cause: error,
          }),
      ),
      Effect.map(transform),
      Effect.mapError((error: unknown) => {
        if (
          typeof error === 'object' &&
          error !== null &&
          '_tag' in error &&
          (error._tag === 'MigrationStepError' || error._tag === 'MigrationParseError')
        ) {
          return error as MigrationError
        }
        return new MigrationStepError({
          message: `Migration transform failed (${fromVersion} -> ${toVersion})`,
          fromVersion,
          toVersion,
          cause: error,
        })
      }),
    )
}

/**
 * Safely access property of unknown object
 *
 * @param obj - Unknown object
 * @param key - Property key
 * @returns Option of property value
 */
export const getUnknownProperty = <K extends string | number>(
  obj: unknown,
  key: K,
): Option.Option<unknown> => {
  if (typeof obj === 'object' && obj !== null && !Array.isArray(obj)) {
    if (key in obj) {
      return Option.some((obj as Record<string, unknown>)[String(key)])
    }
  }
  return Option.none()
}

/**
 * Type guard for string
 */
export const isString = (value: unknown): value is string => {
  return typeof value === 'string'
}

/**
 * Type guard for number
 */
export const isNumber = (value: unknown): value is number => {
  return typeof value === 'number' && !Number.isNaN(value)
}

/**
 * Type guard for boolean
 */
export const isBoolean = (value: unknown): value is boolean => {
  return typeof value === 'boolean'
}

/**
 * Type guard for object
 */
export const isObject = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Type guard for array
 */
export const isArray = (value: unknown): value is unknown[] => {
  return Array.isArray(value)
}
