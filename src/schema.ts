import * as Schema from 'effect/Schema'
import * as AST from 'effect/SchemaAST'
import { DEFAULT_VERSION_FIELD } from './migration'

/**
 * Add version field to Schema
 *
 * @template T - Original Schema type
 * @param baseSchema - Base Schema
 * @param versions - List of available versions
 * @param versionField - Version field name (default: '_version')
 * @returns Schema with version field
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
 * Create version constraint Schema
 *
 * @param version - Version number
 * @param versionField - Version field name (default: '_version')
 * @returns Schema of version field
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
 * Merge version field into Schema
 *
 * @template T - Original Schema type
 * @param baseSchema - Base Schema
 * @param versionField - Version field name (default: '_version')
 * @returns Schema with version field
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
 * Extract base Schema from versioned Schema
 *
 * Note: This function works by manipulating AST and may fail in future Effect Schema versions.
 * Recommended practice is to keep original base Schema instead of trying to extract from versioned Schema.
 *
 * @template T - Versioned Schema type
 * @param versionedSchema - Schema with version field
 * @param versionField - Version field name (default: '_version')
 * @returns Schema with version field removed
 *
 * @example
 * ```ts
 * // Recommended practice
 * const baseSchema = Schema.Struct({ name: Schema.String })
 * const versioned = addVersionField(baseSchema, ['1', '2'])
 * // Keep reference to baseSchema instead of trying to extract from versioned
 *
 * // If must extract, use this function
 * const extracted = extractBaseSchema(versioned)
 * ```
 */
export const extractBaseSchema = <T extends Record<string, unknown>>(
  versionedSchema: Schema.Schema<T>,
  versionField: string = DEFAULT_VERSION_FIELD,
): Schema.Schema<Omit<T, typeof versionField>> => {
  const ast = versionedSchema.ast

  // Check if TypeLiteral
  if (ast._tag !== 'TypeLiteral') {
    // Fallback to original Schema to avoid throwing exception
    return versionedSchema as unknown as Schema.Schema<Omit<T, typeof versionField>>
  }

  // Use AST.omit to remove version field
  const newAst = AST.omit(ast, [versionField])

  // Return new Schema
  return Schema.make(newAst) as Schema.Schema<Omit<T, typeof versionField>>
}

/**
 * Create multi-version Schema mapping
 *
 * @template T - Configuration type
 * @param schemas - Mapping from version to Schema
 * @param versionField - Version field name (default: '_version')
 * @returns Version Schema mapping
 */
export const createVersionSchemas = <T extends Record<string, unknown>>(
  schemas: Record<string | number, Schema.Schema<Partial<T>> | any>,
  versionField: string = DEFAULT_VERSION_FIELD,
): Record<string | number, Schema.Schema<T>> => {
  const result: Record<string | number, Schema.Schema<T>> = {}

  for (const [version, schema] of Object.entries(schemas)) {
    const versionStruct = Schema.Struct({ [versionField]: Schema.Literal(version) })
    result[version] = Schema.extend(schema, versionStruct) as unknown as Schema.Schema<T>
  }

  return result
}
