import * as Effect from 'effect/Effect'
import { JsonParseError, JsonSerializeError } from './errors'

/**
 * 安全的 JSON 解析（带 Effect 包装）
 *
 * @template T - 解析后的类型
 * @param content - JSON 字符串内容
 * @param errorContext - 错误上下文描述
 * @returns 解析结果的 Effect
 */
export const jsonParse = <T = unknown>(
  content: string,
  errorContext?: string,
): Effect.Effect<T, JsonParseError> =>
  Effect.try({
    try: () => JSON.parse(content) as T,
    catch: (error) =>
      new JsonParseError({
        message: `${errorContext ? `${errorContext}: ` : ''}解析失败: ${error}`,
        content: content.substring(0, 200),
        cause: error,
      }),
  })

/**
 * 安全的 JSON 序列化（带 Effect 包装）
 *
 * @template T - 要序列化的数据类型
 * @param data - 要序列化的数据
 * @param errorContext - 错误上下文描述
 * @param indent - 缩进空格数（美化输出）
 * @returns JSON 字符串的 Effect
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
        message: `${errorContext ? `${errorContext}: ` : ''}序列化失败: ${error}`,
        data,
        cause: error,
      }),
  })

/**
 * 安全的 JSON 字符串解析（无类型断言）
 *
 * @param content - JSON 字符串内容
 * @returns 解析后的字符串 Effect
 */
export const parseJsonString = (content: string): Effect.Effect<string, JsonParseError> =>
  jsonParse<string>(content, '解析配置失败')

/**
 * 安全的 JSON 对象解析
 *
 * @template T - 对象类型
 * @param content - JSON 字符串内容
 * @returns 解析后的对象 Effect
 */
export const parseJsonObject = <T extends Record<string, unknown> = Record<string, unknown>>(
  content: string,
): Effect.Effect<T, JsonParseError> => jsonParse<T>(content, '解析配置失败')
