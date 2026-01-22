import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'

import { ConfigValidationError } from './errors'
import { MigrationParseError } from './errors'
import { MigrationStepError } from './errors'
import type { MigrationFunction } from './types'
import type { ConfigError } from './errors'
import { validateFlatStructure } from './validation'

/** Default version field name */
export const DEFAULT_VERSION_FIELD = '_version'

/**
 * Parse version parts
 *
 * Parses a version string (e.g., "1.2.3") or number into an array of numbers.
 *
 * @param version - Version number, can be a string or number
 * @returns Array of version parts
 * @throws MigrationParseError when version format is invalid
 */
export const parseVersionParts = (
  version: string | number,
): Effect.Effect<number[], MigrationParseError> => {
  if (typeof version === 'number') {
    return Effect.succeed([version])
  }

  const parts = version.toString().split('.')
  const numericParts: number[] = []

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part === '') {
      return Effect.fail(
        new MigrationParseError({
          message: `Invalid version format: "${version}" contains empty part at position ${i}`,
          version,
          cause: undefined,
        }),
      )
    }
    const num = Number(part)
    if (Number.isNaN(num)) {
      return Effect.fail(
        new MigrationParseError({
          message: `Invalid version format: "${version}" contains non-numeric part at position ${i}`,
          version,
          cause: undefined,
        }),
      )
    }
    numericParts.push(num)
  }

  return Effect.succeed(numericParts)
}

/**
 * Compare two version numbers
 *
 * @param v1 - First version number array
 * @param v2 - Second version number array
 * @returns Comparison result: 1 if v1 > v2, -1 if v1 < v2, 0 if equal
 */
export const compareVersions = (v1: number[], v2: number[]): number => {
  for (let i = 0; i < Math.max(v1.length, v2.length); i++) {
    const n1 = v1[i] ?? 0
    const n2 = v2[i] ?? 0
    if (n1 > n2) return 1
    if (n1 < n2) return -1
  }
  return 0
}

/**
 * Parse and sort version keys
 *
 * @param versions - List of version keys
 * @returns Array of parsed version entries (containing version and parts)
 */
const parseAndSortVersions = (
  versions: Array<string | number>,
): Effect.Effect<Array<{ version: string; parts: number[] }>, MigrationParseError> =>
  Effect.gen(function* () {
    const versionEntries = yield* Effect.all(
      versions.map((version) =>
        parseVersionParts(version).pipe(
          Effect.map((parts) => ({ version: String(version), parts })),
        ),
      ),
      { concurrency: 'unbounded' },
    )

    versionEntries.sort((a, b) => {
      const comparison = compareVersions(a.parts, b.parts)
      return comparison > 0 ? 1 : comparison < 0 ? -1 : 0
    })

    return versionEntries
  })

/**
 * Compute the migration chain to execute
 *
 * @param allVersions - All version entries (sorted)
 * @param currentVersionParts - Current version parts
 * @param targetVersionParts - Target version parts
 * @returns Array of version keys in the migration chain
 */
const computeMigrationChain = (
  allVersions: Array<{ version: string; parts: number[] }>,
  currentVersionParts: number[],
  targetVersionParts: number[],
): string[] => {
  return allVersions
    .filter(
      ({ parts }) =>
        compareVersions(parts, currentVersionParts) > 0 &&
        compareVersions(parts, targetVersionParts) <= 0,
    )
    .map(({ version }) => version)
}

/**
 * Run configuration migrations
 *
 * Executes all migration functions from old version to new version in sequence.
 *
 * @template T - Configuration type
 * @param oldData - Old version configuration data
 * @param targetVersion - Target version number
 * @param migrations - Migration function map, keys are version numbers, values are migration functions
 * @param versionField - Version field name (default: '_version')
 * @returns Migrated configuration data
 * @throws MigrationParseError when version parsing fails
 * @throws MigrationStepError when migration step fails
 */
export const runMigrations = <T extends Record<string, unknown>>(
  oldData: T,
  targetVersion: string | number | undefined,
  migrations: Record<string | number, MigrationFunction<unknown>> | undefined,
  versionField: string = DEFAULT_VERSION_FIELD,
): Effect.Effect<unknown, MigrationParseError | MigrationStepError> =>
  Effect.gen(function* () {
    if (!targetVersion || !migrations || Object.keys(migrations).length === 0) {
      return oldData
    }

    const oldVersion = oldData[versionField] as string | number | undefined
    if (oldVersion === targetVersion) {
      return oldData
    }

    let data: Record<string, unknown> = { ...oldData }

    const versionEntries = yield* parseAndSortVersions(Object.keys(migrations))
    const oldVerParts = oldVersion ? yield* parseVersionParts(oldVersion) : []
    const targetVerParts = targetVersion ? yield* parseVersionParts(targetVersion) : []

    const migrationChain = computeMigrationChain(versionEntries, oldVerParts, targetVerParts)

    for (const versionKey of migrationChain) {
      const migration = migrations[versionKey]
      if (!migration) {
        continue
      }

      const migratedData = yield* Effect.mapError(
        migration(data),
        (error) =>
          new MigrationStepError({
            message: `Migration failed (${oldVersion ?? 'unknown'} -> ${versionKey}): ${String(error)}`,
            fromVersion: oldVersion ?? 'unknown',
            toVersion: versionKey,
            cause: error,
          }),
      )
      data = migratedData as Record<string, unknown>
      data = { ...data, [versionField]: versionKey }
    }

    return data
  })

/**
 * Validate configuration version
 *
 * Checks if the version in the configuration data matches the expected version.
 *
 * @template T - Configuration type
 * @param data - Configuration data to validate
 * @param expectedVersion - Expected version number
 * @param versionField - Version field name (default: '_version')
 * @returns Effect that passes validation
 * @throws ConfigValidationError when version does not match
 */
export const validateVersion = <T extends Record<string, unknown>>(
  data: T,
  expectedVersion: string | number,
  versionField: string = DEFAULT_VERSION_FIELD,
): Effect.Effect<void, ConfigValidationError> => {
  const actualVersion = data[versionField] as string | number | undefined

  if (actualVersion !== expectedVersion) {
    return Effect.fail(
      new ConfigValidationError({
        message: `Version mismatch: expected ${expectedVersion}, got ${actualVersion}`,
        key: versionField,
        value: actualVersion,
        cause: undefined,
      }),
    )
  }

  return Effect.void
}

/**
 * Version migration definition
 *
 * Each version contains a complete Schema and a migration function from the previous version.
 *
 * @template T - Configuration data type
 */
export interface VersionMigration<T extends Record<string, unknown>> {
  /** Schema for the current version */
  readonly schema: Schema.Schema<T>
  /** Migration function from previous version to current version (not required for initial version) */
  readonly migrateFrom?: (
    prevData: unknown,
  ) => Effect.Effect<T, MigrationParseError | MigrationStepError>
}

/**
 * Version migration map
 *
 * Each version can have a different Schema type.
 */
export type MigrationMap = Record<string | number, VersionMigration<Record<string, unknown>>>

/**
 * Run type-safe configuration migrations
 *
 * Executes all migration steps from current version to target version, each step automatically validates data types.
 *
 * Migration execution rules:
 * 1. Versions must be defined in order (1.0.0, 2.0.0, 3.0.0)
 * 2. Migration chain automatically executes all intermediate version migrations
 * 3. For example: migrating from 1.0.0 to 3.0.0 will automatically execute:
 *    - 1.0.0 -> 2.0.0 (using v2.0.0's migrateFrom)
 *    - 2.0.0 -> 3.0.0 (using v3.0.0's migrateFrom)
 * 4. Skipping versions is not supported
 * 5. Initial version does not need to define migrateFrom
 *
 * @template T - Migration map type
 * @param oldData - Old version configuration data
 * @param targetVersion - Target version number
 * @param migrations - Version migration map
 * @returns Migrated configuration data, type automatically inferred to target version type
 *
 * @example
 * ```typescript
 * const migrations: MigrationMap = {
 *   '1.0.0': {
 *     schema: Schema.Struct({
 *       name: Schema.String,
 *       age: Schema.Number,
 *       _version: Schema.Literal('1.0.0'),
 *     }),
 *   },
 *   '2.0.0': {
 *     schema: Schema.Struct({
 *       username: Schema.String,
 *       userAge: Schema.Number,
 *       theme: Schema.Literal('light', 'dark'),
 *       _version: Schema.Literal('2.0.0'),
 *     }),
 *     migrateFrom: (data) => Effect.sync(() => ({
 *       username: data.name,
 *       userAge: data.age,
 *       theme: 'light',
 *       _version: '2.0.0',
 *     })),
 *   },
 *   '3.0.0': {
 *     schema: Schema.Struct({
 *       username: Schema.String,
 *       userAge: Schema.Number,
 *       theme: Schema.Literal('light', 'dark'),
 *       language: Schema.String,
 *       _version: Schema.Literal('3.0.0'),
 *     }),
 *     migrateFrom: (data) => Effect.sync(() => ({
 *       ...data,
 *       language: 'en',
 *       _version: '3.0.0',
 *     })),
 *   },
 * }
 *
 * // TypeScript automatically infers return type as v3Schema's decoded type
 * const result = await Effect.runPromise(
 *   runMigrationsTyped(oldData, '3.0.0', migrations)
 * )
 * console.log(result.language)  // ✅ Type-safe access
 * ```
 */
export const runMigrationsTyped = <const T extends MigrationMap>(
  oldData: unknown,
  targetVersion: keyof T,
  migrations: T,
): Effect.Effect<unknown, MigrationParseError | MigrationStepError> =>
  Effect.gen(function* () {
    const currentVersion =
      typeof oldData === 'object' &&
      oldData !== null &&
      !Array.isArray(oldData) &&
      DEFAULT_VERSION_FIELD in oldData
        ? (oldData as Record<string, unknown>)[DEFAULT_VERSION_FIELD]
        : undefined

    // Normalize current version to supported types.
    const currentVersionValue =
      typeof currentVersion === 'string' || typeof currentVersion === 'number'
        ? currentVersion
        : undefined

    if (!currentVersionValue || currentVersionValue === targetVersion) {
      const targetMigration = migrations[targetVersion]
      if (targetMigration?.schema) {
        return yield* Effect.mapError(
          Schema.decodeUnknown(targetMigration.schema)(oldData),
          (error) =>
            new MigrationStepError({
              message: `验证失败 (${String(targetVersion)})`,
              fromVersion: String(currentVersionValue ?? 'unknown'),
              toVersion: String(targetVersion),
              cause: error,
            }),
        )
      }
      // The fallback type is unknown, but data structure is correct at runtime
      // This is safe because migrations ensure data integrity
      return oldData as unknown
    }

    const versionEntries = yield* parseAndSortVersions(Object.keys(migrations))
    const currentVersionParts = yield* parseVersionParts(currentVersionValue)
    const targetVersionParts = yield* parseVersionParts(targetVersion as string | number)
    const migrationChain = computeMigrationChain(
      versionEntries,
      currentVersionParts,
      targetVersionParts,
    )

    let data: unknown = oldData

    for (const version of migrationChain) {
      const migration = migrations[version]

      if (migration?.migrateFrom) {
        const migrationMessage = `Migration failed (${String(currentVersionValue)} -> ${String(version)})`

        data = yield* Effect.mapError(
          migration.migrateFrom(data),
          (error) =>
            new MigrationStepError({
              message: migrationMessage,
              fromVersion: String(currentVersionValue),
              toVersion: String(version),
              cause: error,
            }),
        )

        // Ensure version field aligns with the executed step.
        if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
          data = {
            ...(data as Record<string, unknown>),
            [DEFAULT_VERSION_FIELD]: String(version),
          }
        }
      }
    }

    const targetMigration = migrations[targetVersion]
    const targetVersionKey = String(targetVersion)

    if (
      targetMigration &&
      migrationChain.length > 0 &&
      String(migrationChain[migrationChain.length - 1]) === targetVersionKey &&
      typeof data === 'object' &&
      data !== null &&
      !Array.isArray(data)
    ) {
      data = {
        ...(data as Record<string, unknown>),
        [DEFAULT_VERSION_FIELD]: targetVersionKey,
      }
    }

    if (targetMigration?.schema) {
      return yield* Effect.mapError(
        Schema.decodeUnknown(targetMigration.schema)(data),
        (error) =>
          new MigrationStepError({
            message: `验证失败 (${String(targetVersion)})`,
            fromVersion: String(currentVersionValue),
            toVersion: String(targetVersion),
            cause: error,
          }),
      )
    }

    // The fallback type is unknown, but data structure is correct at runtime
    // This is safe because migrations ensure data integrity
    return data as unknown
  })

/**
 * Validate migration chain integrity
 *
 * Checks if the migration chain meets requirements:
 * 1. Initial version should not have a migrateFrom function
 * 2. All subsequent versions must have a migrateFrom function
 *
 * @template T - Migration map type
 * @param migrations - Version migration map
 * @returns Effect that passes validation, returns MigrationStepError on failure
 *
 * @example
 * ```typescript
 * const migrations: MigrationMap = {
 *   '1.0.0': { schema: v1Schema },
 *   '2.0.0': { schema: v2Schema, migrateFrom: ... },
 *   '3.0.0': { schema: v3Schema, migrateFrom: ... },
 * }
 *
 * const result = await Effect.runPromise(validateMigrationChain(migrations))
 * // Throws MigrationStepError if validation fails
 * ```
 */
export const validateMigrationChain = <T extends MigrationMap>(
  migrations: T,
): Effect.Effect<void, MigrationStepError> =>
  Effect.gen(function* () {
    const versionEntries = yield* Effect.all(
      Object.keys(migrations).map((version) =>
        parseVersionParts(version).pipe(
          Effect.mapError(
            (error) =>
              new MigrationStepError({
                message: `Invalid version format: ${String(version)}`,
                fromVersion: 'unknown',
                toVersion: String(version),
                cause: error,
              }),
          ),
          Effect.map((parts) => ({ version, parts })),
        ),
      ),
      { concurrency: 'unbounded' },
    )

    versionEntries.sort((a, b) => {
      const comparison = compareVersions(a.parts, b.parts)
      return comparison > 0 ? 1 : comparison < 0 ? -1 : 0
    })

    const versionKeys = versionEntries.map((entry) => entry.version)

    if (versionKeys.length === 0) {
      return yield* Effect.void
    }

    const firstVersion = versionKeys[0]
    const firstMigration = migrations[firstVersion as keyof T]

    if (firstMigration?.migrateFrom) {
      return yield* Effect.fail(
        new MigrationStepError({
          message: `Initial version ${firstVersion} should not define migrateFrom`,
          fromVersion: 'unknown',
          toVersion: firstVersion,
          cause: undefined,
        }),
      )
    }

    for (let i = 1; i < versionKeys.length; i++) {
      const version = versionKeys[i]
      const migration = migrations[version as keyof T]

      if (!migration?.migrateFrom) {
        return yield* Effect.fail(
          new MigrationStepError({
            message: `Version ${version} is missing migrateFrom function`,
            fromVersion: 'unknown',
            toVersion: version,
            cause: undefined,
          }),
        )
      }
    }

    return yield* Effect.void
  })

// ============================================================================
// Configuration Migration Pipeline
// ============================================================================

/**
 * Standardized configuration migration and validation pipeline
 *
 * Execution order: migration → schema validation → flat structure validation → version validation
 *
 * @template T - Configuration type
 * @param config - Configuration data
 * @param options - Migration and validation options
 * @returns Effect of migrated and validated configuration
 */
export const configMigrationPipeline = <T extends Record<string, unknown>>(
  config: T,
  options: {
    schema?: Schema.Schema<T>
    migrations?: Record<string | number, MigrationFunction<unknown>>
    configVersion?: string | number
    enableMigration?: boolean
  },
): Effect.Effect<T, ConfigError> =>
  Effect.gen(function* () {
    const { schema, migrations, configVersion, enableMigration = true } = options

    if (!enableMigration) {
      return config
    }

    let result: T = config

    if (migrations && configVersion) {
      result = (yield* runMigrations(result, configVersion, migrations)) as T
      yield* validateVersion(result, configVersion)
    }

    if (schema) {
      const decoded = yield* Schema.decodeUnknown(schema)(result)
      result = decoded
    }

    yield* validateFlatStructure(result)

    return result
  })
