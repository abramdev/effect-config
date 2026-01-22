import { describe, it, expect } from 'vitest'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import type { Schema as SchemaType } from 'effect/Schema'
import {
  compareVersions,
  runMigrations,
  parseVersionParts,
  runMigrationsTyped,
  validateMigrationChain,
  type MigrationMap,
} from '../src/migration'
import { MigrationStepError, MigrationParseError } from '../src/errors'

describe('migration', () => {
  describe('parseVersionParts', () => {
    it('should parse numeric version', async () => {
      const result = await Effect.runPromise(parseVersionParts(1))
      expect(result).toEqual([1])
    })

    it('should parse simple string version', async () => {
      const result = await Effect.runPromise(parseVersionParts('1.2.3'))
      expect(result).toEqual([1, 2, 3])
    })

    it('should parse version with multiple parts', async () => {
      const result = await Effect.runPromise(parseVersionParts('1.2.3.4.5'))
      expect(result).toEqual([1, 2, 3, 4, 5])
    })

    it('should parse version with zeros', async () => {
      const result = await Effect.runPromise(parseVersionParts('1.0.0'))
      expect(result).toEqual([1, 0, 0])
    })

    it('should fail on empty part', async () => {
      const result = await Effect.runPromise(Effect.either(parseVersionParts('1..3')))
      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationParseError)
        expect(result.left.message).toContain('empty part')
      }
    })

    it('should fail on empty part at start', async () => {
      const result = await Effect.runPromise(Effect.either(parseVersionParts('.1.2')))
      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationParseError)
        expect(result.left.message).toContain('empty part')
      }
    })

    it('should fail on empty part at end', async () => {
      const result = await Effect.runPromise(Effect.either(parseVersionParts('1.2.')))
      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationParseError)
        expect(result.left.message).toContain('empty part')
      }
    })

    it('should fail on non-numeric part', async () => {
      const result = await Effect.runPromise(Effect.either(parseVersionParts('1.a.3')))
      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationParseError)
        expect(result.left.message).toContain('non-numeric part')
      }
    })

    it('should parse single part string version', async () => {
      const result = await Effect.runPromise(parseVersionParts('1'))
      expect(result).toEqual([1])
    })

    it('should parse two part string version', async () => {
      const result = await Effect.runPromise(parseVersionParts('1.2'))
      expect(result).toEqual([1, 2])
    })
  })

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
      const oldData = { _version: '1.0.0', key: 'value' }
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
        _version: '1.0.0',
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
        _version: '2.0.0',
      })
    })

    it('should skip migrations before old version', async () => {
      const oldData = { _version: '2.0.0', field1: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, skipped: 'true' })),
        '3.0.0': (data: any) => Effect.sync(() => ({ ...data, field2: 'added' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, '3.0.0', migrations))

      expect(result).toEqual({
        field1: 'value',
        field2: 'added',
        _version: '3.0.0',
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
        _version: '2',
      })
    })

    it('should handle mixed version format', async () => {
      const oldData = { field1: 'value' }
      const migrations = {
        '1.0.0': (data: any) => Effect.sync(() => ({ ...data, v1: 'done' })),
        2: (data: any) => Effect.sync(() => ({ ...data, v2: 'done' })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, 2, migrations))

      expect(result).toEqual({
        field1: 'value',
        v1: 'done',
        v2: 'done',
        _version: '2',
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
      expect((result as any)._version).toBe('3.0.0')
    })

    it('should fail on migration error', async () => {
      const oldData = { field: 'value' }
      const migrations: Record<string | number, any> = {
        '1.0.0': () =>
          Effect.fail(
            new MigrationStepError({
              message: 'Migration failed',
              fromVersion: 'unknown',
              toVersion: '1.0.0',
              cause: undefined,
            }),
          ),
      }

      const result = await Effect.runPromise(
        Effect.either(runMigrations(oldData, '1.0.0', migrations)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationStepError)
        expect(result.left.message).toContain('Migration failed')
      }
    })

    it('should handle version without dots', async () => {
      const oldData = { _version: '1', field: 'value' }
      const migrations = {
        '1': (data: any) => Effect.sync(() => ({ ...data, migrated: true })),
        '2': (data: any) => Effect.sync(() => ({ ...data, migrated2: true })),
      }

      const result = await Effect.runPromise(runMigrations(oldData, 2, migrations))

      expect(result).toEqual({
        field: 'value',
        migrated2: true,
        _version: '2',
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
        _version: '2.0.0',
      })
    })

    it('should handle missing _version field', async () => {
      const migrations: MigrationMap = {
        '1.0.0': {
          schema: Schema.Struct({
            name: Schema.String,
            _version: Schema.Literal('1.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
        '2.0.0': {
          schema: Schema.Struct({
            username: Schema.String,
            _version: Schema.Literal('2.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
          migrateFrom: (data) =>
            Effect.sync(() => ({
              username: (data as any).name,
              _version: '2.0.0',
            })),
        },
      }
      const oldData = { name: 'test', _version: '1.0.0' }
      const result = await Effect.runPromise(runMigrationsTyped(oldData, '2.0.0', migrations))
      expect((result as any).username).toBe('test')
    })

    it('should stop at target version', async () => {
      const migrations: MigrationMap = {
        '1.0.0': {
          schema: Schema.Struct({
            name: Schema.String,
            _version: Schema.Literal('1.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
        '2.0.0': {
          schema: Schema.Struct({
            username: Schema.String,
            _version: Schema.Literal('2.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
          migrateFrom: (data) =>
            Effect.sync(() => ({
              username: (data as any).name,
              _version: '2.0.0',
            })),
        },
        '3.0.0': {
          schema: Schema.Struct({
            username: Schema.String,
            age: Schema.Number,
            _version: Schema.Literal('3.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
          migrateFrom: (data) =>
            Effect.sync(() => ({
              ...(data as any),
              age: 30,
              _version: '3.0.0',
            })),
        },
      }
      const oldData = { name: 'test', _version: '1.0.0' }
      const result = await Effect.runPromise(runMigrationsTyped(oldData, '2.0.0', migrations))
      expect((result as any)._version).toBe('2.0.0')
      expect((result as any).age).toBeUndefined()
    })

    it('should fail on migration error', async () => {
      const migrations: MigrationMap = {
        '1.0.0': {
          schema: Schema.Struct({
            name: Schema.String,
            _version: Schema.Literal('1.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
        '2.0.0': {
          schema: Schema.Struct({
            username: Schema.String,
            _version: Schema.Literal('2.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
          migrateFrom: () =>
            Effect.fail(
              new MigrationStepError({
                message: 'Migration failed',
                fromVersion: '1.0.0',
                toVersion: '2.0.0',
                cause: undefined,
              }),
            ),
        },
      }
      const oldData = { name: 'test', _version: '1.0.0' }
      const result = await Effect.runPromise(
        Effect.either(runMigrationsTyped(oldData, '2.0.0', migrations)),
      )
      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationStepError)
        expect(result.left.message).toContain('Migration failed')
      }
    })
  })

  describe('validateMigrationChain', () => {
    it('should pass with valid migration chain', async () => {
      const migrations: MigrationMap = {
        '1.0.0': {
          schema: Schema.Struct({
            name: Schema.String,
            _version: Schema.Literal('1.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
        '2.0.0': {
          schema: Schema.Struct({
            username: Schema.String,
            _version: Schema.Literal('2.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
          migrateFrom: () =>
            Effect.sync(() => ({
              username: 'test',
              _version: '2.0.0',
            })),
        },
      }
      const result = await Effect.runPromise(validateMigrationChain(migrations))
      expect(result).toBeUndefined()
    })

    it('should pass with single version', async () => {
      const migrations: MigrationMap = {
        '1.0.0': {
          schema: Schema.Struct({
            name: Schema.String,
            _version: Schema.Literal('1.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
      }
      const result = await Effect.runPromise(validateMigrationChain(migrations))
      expect(result).toBeUndefined()
    })

    it('should pass with empty migration map', async () => {
      const migrations: MigrationMap = {}
      const result = await Effect.runPromise(validateMigrationChain(migrations))
      expect(result).toBeUndefined()
    })

    it('should fail when first version has migrateFrom', async () => {
      const migrations: MigrationMap = {
        '1.0.0': {
          schema: Schema.Struct({
            name: Schema.String,
            _version: Schema.Literal('1.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
          migrateFrom: () =>
            Effect.sync(() => ({
              name: 'test',
              _version: '1.0.0',
            })),
        },
      }
      const result = await Effect.runPromise(Effect.either(validateMigrationChain(migrations)))
      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationStepError)
        expect(result.left.message).toContain('should not define migrateFrom')
      }
    })

    it('should fail when middle version has no migrateFrom', async () => {
      const migrations: MigrationMap = {
        '1.0.0': {
          schema: Schema.Struct({
            name: Schema.String,
            _version: Schema.Literal('1.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
        '2.0.0': {
          schema: Schema.Struct({
            username: Schema.String,
            _version: Schema.Literal('2.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
        '3.0.0': {
          schema: Schema.Struct({
            username: Schema.String,
            language: Schema.String,
            _version: Schema.Literal('3.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
          migrateFrom: () =>
            Effect.sync(() => ({
              username: 'test',
              language: 'en',
              _version: '3.0.0',
            })),
        },
      }
      const result = await Effect.runPromise(Effect.either(validateMigrationChain(migrations)))
      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationStepError)
        expect(result.left.message).toContain('is missing migrateFrom')
      }
    })

    it('should fail when last version has no migrateFrom', async () => {
      const migrations: MigrationMap = {
        '1.0.0': {
          schema: Schema.Struct({
            name: Schema.String,
            _version: Schema.Literal('1.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
        '2.0.0': {
          schema: Schema.Struct({
            username: Schema.String,
            _version: Schema.Literal('2.0.0'),
          }) as unknown as SchemaType<Record<string, unknown>, Record<string, unknown>, never>,
        },
      }
      const result = await Effect.runPromise(Effect.either(validateMigrationChain(migrations)))
      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(MigrationStepError)
        expect(result.left.message).toContain('is missing migrateFrom')
      }
    })
  })
})
