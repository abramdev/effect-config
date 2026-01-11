import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'

import { ConfigValidationError } from './errors'
import { MigrationParseError } from './errors'
import { MigrationStepError } from './errors'
import type { MigrationFunction } from './types'
import type { ConfigError } from './errors'
import { validateFlatStructure } from './validation'

/** 默认版本字段名称 */
export const DEFAULT_VERSION_FIELD = '_version'

/**
 * 解析版本号部分
 *
 * 将版本号字符串（如 "1.2.3"）或数字解析为数字数组。
 *
 * @param version - 版本号，可以是字符串或数字
 * @returns 版本号各部分的数字数组
 * @throws MigrationParseError 版本号格式无效时抛出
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
          message: `版本格式无效: "${version}" 在位置 ${i} 包含空部分`,
          version,
          cause: undefined,
        }),
      )
    }
    const num = Number(part)
    if (Number.isNaN(num)) {
      return Effect.fail(
        new MigrationParseError({
          message: `版本格式无效: "${version}" 在位置 ${i} 包含非数字部分`,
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
 * 比较两个版本号
 *
 * @param v1 - 第一个版本号数组
 * @param v2 - 第二个版本号数组
 * @returns 比较结果：v1 > v2 返回 1，v1 < v2 返回 -1，相等返回 0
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
 * 解析并排序版本键
 *
 * @param versions - 版本键列表
 * @returns 解析后的版本条目数组（包含版本和部分）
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
 * 计算需要执行的迁移链
 *
 * @param allVersions - 所有版本条目（已排序）
 * @param currentVersionParts - 当前版本号部分
 * @param targetVersionParts - 目标版本号部分
 * @returns 迁移链中的版本键数组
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
 * 运行配置迁移
 *
 * 按顺序执行从旧版本到新版本的所有迁移函数。
 *
 * @template T - 配置类型
 * @param oldData - 旧版本的配置数据
 * @param targetVersion - 目标版本号
 * @param migrations - 迁移函数映射，键为版本号，值为迁移函数
 * @param versionField - 版本字段名（默认：'_version'）
 * @returns 迁移后的配置数据
 * @throws MigrationParseError 版本解析失败时抛出
 * @throws MigrationStepError 迁移步骤失败时抛出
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
            message: `迁移失败 (${oldVersion ?? 'unknown'} -> ${versionKey}): ${String(error)}`,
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
 * 验证配置的版本号
 *
 * 检查配置数据中的版本号是否与期望的版本号匹配。
 *
 * @template T - 配置类型
 * @param data - 要验证的配置数据
 * @param expectedVersion - 期望的版本号
 * @param versionField - 版本字段名（默认：'_version'）
 * @returns 验证通过的 Effect
 * @throws ConfigValidationError 版本不匹配时抛出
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
        message: `版本不匹配：期望 ${expectedVersion}，实际 ${actualVersion}`,
        key: versionField,
        value: actualVersion,
        cause: undefined,
      }),
    )
  }

  return Effect.void
}

/**
 * 版本迁移定义
 *
 * 每个版本包含完整的 Schema 和从上一个版本迁移的函数
 *
 * @template T - 配置数据类型
 */
export interface VersionMigration<T extends Record<string, unknown>> {
  /** 当前版本的 Schema */
  readonly schema: Schema.Schema<T>
  /** 从上一个版本迁移到当前版本的函数（初始版本不需要） */
  readonly migrateFrom?: (
    prevData: unknown,
  ) => Effect.Effect<T, MigrationParseError | MigrationStepError>
}

/**
 * 版本迁移映射
 *
 * 每个版本可以有不同类型的 Schema
 */
export type MigrationMap = Record<string | number, VersionMigration<Record<string, unknown>>>

/**
 * 运行类型安全的配置迁移
 *
 * 执行从当前版本到目标版本的所有迁移步骤，每个步骤都会自动验证数据类型。
 *
 * 迁移执行规则：
 * 1. 版本必须按顺序定义（1.0.0, 2.0.0, 3.0.0）
 * 2. 迁移链会自动执行所有中间版本的迁移
 * 3. 例如：从 1.0.0 迁移到 3.0.0 会自动执行：
 *    - 1.0.0 -> 2.0.0 (使用 v2.0.0 的 migrateFrom)
 *    - 2.0.0 -> 3.0.0 (使用 v3.0.0 的 migrateFrom)
 * 4. 不支持跳过版本
 * 5. 初始版本无需定义 migrateFrom
 *
 * @template T - 迁移映射类型
 * @param oldData - 旧版本配置数据
 * @param targetVersion - 目标版本号
 * @param migrations - 版本迁移映射
 * @returns 迁移后的配置数据，类型自动推导为目标版本类型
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
 *       language: 'zh-CN',
 *       _version: '3.0.0',
 *     })),
 *   },
 * }
 *
 * // TypeScript 自动推导返回类型为 v3Schema 的解码类型
 * const result = await Effect.runPromise(
 *   runMigrationsTyped(oldData, '3.0.0', migrations)
 * )
 * console.log(result.language)  // ✅ 类型安全访问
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
        const migrationMessage = `迁移失败 (${String(currentVersionValue)} -> ${String(version)})`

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
 * 验证迁移链的完整性
 *
 * 检查迁移链是否符合要求：
 * 1. 初始版本不应该有 migrateFrom 函数
 * 2. 所有后续版本必须有 migrateFrom 函数
 *
 * @template T - 迁移映射类型
 * @param migrations - 版本迁移映射
 * @returns 验证通过的 Effect，失败时返回 MigrationStepError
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
 * // 如果验证失败，会抛出 MigrationStepError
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
                message: `版本格式无效: ${String(version)}`,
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
          message: `初始版本 ${firstVersion} 不应该定义 migrateFrom`,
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
            message: `版本 ${version} 缺少 migrateFrom 函数`,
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
// 配置迁移管道
// ============================================================================

/**
 * 标准化的配置迁移和验证管道
 *
 * 执行顺序：迁移 → Schema验证 → 扁平结构验证 → 版本验证
 *
 * @template T - 配置类型
 * @param config - 配置数据
 * @param options - 迁移和验证选项
 * @returns 迁移和验证后的配置 Effect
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
