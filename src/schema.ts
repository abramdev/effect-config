import * as Schema from 'effect/Schema'
import * as AST from 'effect/SchemaAST'
import { DEFAULT_VERSION_FIELD } from './migration'

/**
 * 为 Schema 添加版本字段
 *
 * @template T - 原始 Schema 类型
 * @param baseSchema - 基础 Schema
 * @param versions - 可用的版本列表
 * @param versionField - 版本字段名（默认：'_version'）
 * @returns 带有版本字段的 Schema
 */
export const addVersionField = <T extends Record<string, unknown>>(
  baseSchema: Schema.Schema<T>,
  versions: readonly (string | number)[],
  versionField: string = DEFAULT_VERSION_FIELD,
) => {
  const versionSchema = Schema.Union(...versions.map((v) => Schema.Literal(v)))
  const versionStruct = Schema.Struct({ [versionField]: versionSchema })
  return Schema.extend(baseSchema, versionStruct)
}

/**
 * 创建版本约束 Schema
 *
 * @param version - 版本号
 * @param versionField - 版本字段名（默认：'_version'）
 * @returns 版本字段的 Schema
 */
export const createVersionConstraintSchema = (
  version: string | number,
  versionField: string = DEFAULT_VERSION_FIELD,
): Schema.Schema<Record<typeof versionField, string | number>> => {
  return Schema.Struct({
    [versionField]: Schema.Literal(version),
  })
}

/**
 * 合并版本字段到 Schema
 *
 * @template T - 原始 Schema 类型
 * @param baseSchema - 基础 Schema
 * @param versionField - 版本字段名（默认：'_version'）
 * @returns 带有版本字段的 Schema
 */
export const mergeVersionField = <T extends Record<string, unknown>>(
  baseSchema: Schema.Schema<T>,
  versionField: string = DEFAULT_VERSION_FIELD,
) => {
  const versionStruct = Schema.Struct({
    [versionField]: Schema.Union(Schema.String, Schema.Number),
  })
  return Schema.extend(baseSchema, versionStruct)
}

/**
 * 从版本化 Schema 中提取基础 Schema
 *
 * 注意：此函数通过操作 AST 实现，可能在未来的 Effect Schema 版本中失效。
 * 推荐的做法是保留原始的基础 Schema，而不是尝试从版本化 Schema 中提取。
 *
 * @template T - 版本化 Schema 类型
 * @param versionedSchema - 带有版本字段的 Schema
 * @param versionField - 版本字段名（默认：'_version'）
 * @returns 移除版本字段后的 Schema
 *
 * @example
 * ```ts
 * // 推荐的做法
 * const baseSchema = Schema.Struct({ name: Schema.String })
 * const versioned = addVersionField(baseSchema, ['1', '2'])
 * // 保留 baseSchema 的引用，而不是尝试从 versioned 中提取
 *
 * // 如果必须提取，使用此函数
 * const extracted = extractBaseSchema(versioned)
 * ```
 */
export const extractBaseSchema = <T extends Record<string, unknown>>(
  versionedSchema: Schema.Schema<T>,
  versionField: string = DEFAULT_VERSION_FIELD,
): Schema.Schema<Omit<T, typeof versionField>> => {
  const ast = versionedSchema.ast

  // 检查是否是 TypeLiteral
  if (ast._tag !== 'TypeLiteral') {
    // 回退到原始 Schema，避免抛出异常。
    return versionedSchema as unknown as Schema.Schema<Omit<T, typeof versionField>>
  }

  // 使用 AST.omit 来移除版本字段
  const newAst = AST.omit(ast, [versionField])

  // 返回新的 Schema
  return Schema.make(newAst) as Schema.Schema<Omit<T, typeof versionField>>
}

/**
 * 创建多版本 Schema 映射
 *
 * @template T - 配置类型
 * @param schemas - 版本到 Schema 的映射
 * @param versionField - 版本字段名（默认：'_version'）
 * @returns 版本 Schema 映射
 */
export const createVersionSchemas = <T extends Record<string, unknown>>(
  schemas: Record<string | number, Schema.Schema<Partial<T>>>,
  versionField: string = DEFAULT_VERSION_FIELD,
): Record<string | number, Schema.Schema<T>> => {
  const result: Record<string | number, Schema.Schema<T>> = {}

  for (const [version, schema] of Object.entries(schemas)) {
    const versionStruct = Schema.Struct({ [versionField]: Schema.Literal(version) })
    result[version] = Schema.extend(schema, versionStruct) as unknown as Schema.Schema<T>
  }

  return result
}
