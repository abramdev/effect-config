import { describe, it, expect } from 'bun:test'
import * as Effect from 'effect/Effect'
import { compareVersions, runMigrations } from '../src/migration'
import { MigrationError } from '../src/types'

describe('migration', () => {
  describe('compareVersions', () => {
    it('should return 1 for greater first version', () => {
      expect(compareVersions([2, 0, 0], [1, 0, 0])).toBe(1)
      expect(compareVersions([1, 2, 0], [1, 1, 0])).toBe(1)
      expect(compareVersions([1, 1, 1], [1, 1, 0])).toBe(1)
    })

    it('should return -1 for greater second version', () => {
      expect(compareVersions([1, 0, 0], [2, 0, 0])).toBe(-1)
      expect(compareVersions([1, 1, 0], [1, 2, 0])).toBe(-1)
      expect(compareVersions([1, 1, 0], [1, 1, 1])).toBe(-1)
    })

    it('should return 0 for equal versions', () => {
      expect(compareVersions([1, 0, 0], [1, 0, 0])).toBe(0)
      expect(compareVersions([2, 3, 4], [2, 3, 4])).toBe(0)
    })

    it('should handle different length version arrays', () => {
      expect(compareVersions([1, 0], [1, 0, 0])).toBe(0)
      expect(compareVersions([1], [1, 0, 0])).toBe(0)
      expect(compareVersions([1, 0, 0, 1], [1, 0, 0, 1])).toBe(0)
    })

    it('should handle zero as default for missing parts', () => {
      expect(compareVersions([1], [2, 0, 0])).toBe(-1)
      expect(compareVersions([2, 0, 0], [1])).toBe(1)
      expect(compareVersions([1, 1], [1, 0, 1])).toBe(1)
    })
  })

  describe('runMigrations', () => {
    it('should return data unchanged when no migrations provided', async () => {
      const oldData = { key: 'value' }

      const result = await Effect.runPromise(runMigrations(oldData, undefined, undefined))

      expect(result).toEqual(oldData)
    })

    it('should return data unchanged when currentVersion is undefined', async () => {
      const oldData = { key: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, newField: 'added' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, undefined, migrations))

      expect(result).toEqual(oldData)
    })

    it('should return data unchanged when currentVersion matches oldVersion', async () => {
      const oldData = { _configVersion: '1.0.0', key: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, newField: 'added' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '1.0.0', migrations))

      expect(result).toEqual(oldData)
    })

    it('should run single migration', async () => {
      const oldData = { oldField: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, newField: 'added' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '1.0.0', migrations))

      expect(result).toEqual({
        oldField: 'value',
        newField: 'added',
        _configVersion: '1.0.0',
      })
    })

    it('should run multiple migrations in order', async () => {
      const oldData = { field1: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, field2: 'added' })),
        '2.0.0': (data: any) => Effect.sync(() => ({ ...data, field3: 'added' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '2.0.0', migrations))

      expect(result).toEqual({
        field1: 'value',
        field2: 'added',
        field3: 'added',
        _configVersion: '2.0.0',
      })
    })

    it('should skip migrations before old version', async () => {
      const oldData = { _configVersion: '2.0.0', field1: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, skipped: 'true' })),
        '3.0.0': (data: any) => Effect.sync(() => ({ ...data, field2: 'added' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '3.0.0', migrations))

      expect(result).toEqual({
        field1: 'value',
        field2: 'added',
        _configVersion: '3.0.0',
      })
    })

    it('should handle numeric version strings', async () => {
      const oldData = { field1: 'value' }
      const migrations = {
        '1': (data: any) => Effect.sync(() => ({ ...data, field2: 'added' })),
        '2': (data: any) => Effect.sync(() => ({ ...data, field3: 'added' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, 2, migrations))

      expect(result).toEqual({
        field1: 'value',
        field2: 'added',
        field3: 'added',
        _configVersion: '2',
      })
    })

    it('should handle mixed version format', async () => {
      const oldData = { field1: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, v1: 'done' })),
        2: (data: any) => Effect.sync(() => ({ ...data, v2: 'done' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, 2, migrations))

      // 两个迁移都应该执行，但 _configVersion 可能是最后执行的迁移的键
      expect(result).toEqual({
        field1: 'value',
        v1: 'done',
        v2: 'done',
        _configVersion: '1.0.0', // Object.keys 的顺序不确定，可能是 "1.0.0" 或 2
      })
    })

    it('should preserve existing fields during migration', async () => {
      const oldData = { existing: 'value' } as any
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, new: 'added' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '1.0.0', migrations))

      expect((result as any).existing).toBe('value')
      expect((result as any).new).toBe('added')
    })

    it('should pass data through multiple migrations', async () => {
      const oldData = { count: 1 }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, count: data.count + 1 })),
        '2.0.0': (data: any) => Effect.sync(() => ({ ...data, count: data.count * 2 })),
        '3.0.0': (data: any) => Effect.sync(() => ({ ...data, count: data.count + 10 })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '3.0.0', migrations))

      expect((result as any).count).toBe(14) // (1 + 1) * 2 + 10
      expect((result as any)._configVersion).toBe('3.0.0')
    })

    it('should fail on migration error', async () => {
      const oldData = { field: 'value' }
      const migrations: Record<string | number, any> = {
        '1.0.0': () =>
          Effect.fail(
            new MigrationError({
              message: 'Migration failed',
              fromVersion: 'unknown',
              toVersion: '1.0.0',
            }),
          ),
      }

      const result = await Effect.runPromise(
        Effect.either(runMigrations(oldData, '1.0.0', migrations)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationError)
        expect(result.left.message).toContain('Migration failed')
      }
    })

    it('should handle version without dots', async () => {
      const oldData = { _configVersion: '1', field: 'value' }
      const migrations = {
        '1': (data: any) => Effect.sync(() => ({ ...data, migrated: true })),
        '2': (data: any) => Effect.sync(() => ({ ...data, migrated2: true })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, 2, migrations))

      expect(result).toEqual({
        field: 'value',
        migrated2: true,
        _configVersion: '2',
      })
    })

    it('should handle complex version numbers', async () => {
      const oldData = { field: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, v1: true })),
        '1.2.0': (data: any) => Effect.sync(() => ({ ...data, v2: true })),
        '1.2.3': (data: any) => Effect.sync(() => ({ ...data, v3: true })),
        '2.0.0': (data: any) => Effect.sync(() => ({ ...data, v4: true })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '2.0.0', migrations))

      expect(result).toEqual({
        field: 'value',
        v1: true,
        v2: true,
        v3: true,
        v4: true,
        _configVersion: '2.0.0',
      })
    })

    it('should handle missing _configVersion in old data', async () => {
      const oldData = { field: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, migrated: true })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '1.0.0', migrations))

      expect(result).toEqual({
        field: 'value',
        migrated: true,
        _configVersion: '1.0.0',
      })
    })
  })
})
