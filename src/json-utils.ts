import * as Effect from 'effect/Effect'
import { JsonParseError, JsonSerializeError } from './errors'

/**
 * Safe JSON parsing (with Effect wrapping)
 *
 * @template T - Parsed type
 * @param content - JSON string content
 * @param errorContext - Error context description
 * @returns Effect of parsed result
 */
export const jsonParse = <T = unknown>(
  content: string,
  errorContext?: string,
): Effect.Effect<T, JsonParseError> =>
  Effect.try({
    try: () => JSON.parse(content) as T,
    catch: (error) =>
      new JsonParseError({
        message: `${errorContext ? `${errorContext}: ` : ''}Parse failed: ${error}`,
        content: content.substring(0, 200),
        cause: error,
      }),
  })

/**
 * Safe JSON serialization (with Effect wrapping)
 *
 * @template T - Data type to serialize
 * @param data - Data to serialize
 * @param errorContext - Error context description
 * @param indent - Number of spaces for indentation (pretty print)
 * @returns Effect of JSON string
 */
export const jsonSerialize = <T>(
  data: T,
  errorContext?: string,
  indent?: number,
): Effect.Effect<string, JsonSerializeError> =>
  Effect.try({
    try: () => JSON.stringify(data, null, indent),
    catch: (error) =>
      new JsonSerializeError({
        message: `${errorContext ? `${errorContext}: ` : ''}Serialize failed: ${error}`,
        data,
        cause: error,
      }),
  })

/**
 * Safe JSON string parsing (without type assertion)
 *
 * @param content - JSON string content
 * @returns Effect of parsed string
 */
export const parseJsonString = (content: string): Effect.Effect<string, JsonParseError> =>
  jsonParse<string>(content, 'Failed to parse configuration')

/**
 * Safe JSON object parsing
 *
 * @template T - Object type
 * @param content - JSON string content
 * @returns Effect of parsed object
 */
export const parseJsonObject = <T extends Record<string, unknown> = Record<string, unknown>>(
  content: string,
): Effect.Effect<T, JsonParseError> => jsonParse<T>(content, 'Failed to parse configuration')
