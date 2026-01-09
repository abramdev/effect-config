import * as Effect from 'effect/Effect'
import type { ConfigError } from './types'
import { MigrationError } from './types'
import type { MigrationFunction } from './types'

/**
 * 比较版本号
 * @returns 1 表示 v1 > v2, -1 表示 v1 < v2, 0 表示相等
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
 * 执行配置迁移
 *
 * @template T - 配置类型
 * @param oldData - 旧配置数据
 * @param currentVersion - 当前版本
 * @param migrations - 迁移函数映射
 * @returns 迁移后的配置数据
 */
export const runMigrations = <T extends Record<string, unknown>>(
  oldData: T,
  currentVersion: string | number | undefined,
  migrations: Record<string | number, MigrationFunction<any>> | undefined,
): Effect.Effect<T, MigrationError> =>
  Effect.gen(function* () {
    if (!currentVersion || !migrations || Object.keys(migrations).length === 0) {
      return oldData
    }

    const oldVersion = (oldData as any)._configVersion as string | number | undefined
    if (oldVersion === currentVersion) {
      return oldData
    }

    let data: T = { ...oldData }

    const versionKeys = Object.keys(migrations).map((v) => v.split('.').map(Number))

    const oldVerParts = oldVersion
      ? typeof oldVersion === 'number'
        ? [oldVersion]
        : oldVersion.toString().split('.').map(Number)
      : []
    const currentVerParts =
      typeof currentVersion === 'number'
        ? [currentVersion]
        : currentVersion.toString().split('.').map(Number)

    for (const versionKey of versionKeys) {
      const migrationKey = versionKey.join('.')
      const migration = migrations[migrationKey]
      if (!migration) {
        continue
      }

      if (
        compareVersions(versionKey, oldVerParts) > 0 &&
        compareVersions(versionKey, currentVerParts) <= 0
      ) {
        data = yield* Effect.mapError(
          migration(data),
          (error) =>
            new MigrationError({
              message: `迁移失败 (${oldVersion ?? 'unknown'} -> ${migrationKey}): ${String(error)}`,
              fromVersion: oldVersion ?? 'unknown',
              toVersion: migrationKey,
            }),
        )
        ;(data as any)._configVersion = migrationKey
      }
    }

    return data
  })
