/**
 * E2E Tests: Migration Workflows
 *
 * End-to-end tests for configuration migration:
 * - Version to version migration
 * - Multi-step migrations (v1 -> v2 -> v3)
 * - Migration with file persistence
 * - Migration error handling
 * - Migration chain validation
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { MigrationFunction } from '../src/types'
import { MigrationMap, validateMigrationChain, runMigrationsTyped } from '../src/migration'
import { MigrationStepError } from '../src/errors'

describe('e2e: migration workflows', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-migration-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  type V2Config = {
    readonly name: string
    readonly debug: boolean
    readonly logLevel: 'error' | 'warn' | 'info' | 'debug'
    readonly _version: string
  }

  type V3Config = {
    readonly name: string
    readonly debug: boolean
    readonly logLevel: 'error' | 'warn' | 'info' | 'debug'
    readonly environment: 'development' | 'production' | 'test'
    readonly _version: string
  }

  type ComplexV2Config = {
    readonly totalUsers: number
    readonly adminName: string
    readonly isActive: boolean
    readonly _version: string
  }

  const createMigrationMap = (): MigrationMap => ({
    '1.0.0': {
      schema: Schema.Struct({
        appName: Schema.String,
        debugMode: Schema.Boolean,
        _version: Schema.Literal('1.0.0'),
      }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
    },
    '2.0.0': {
      schema: Schema.Struct({
        name: Schema.String,
        debug: Schema.Boolean,
        logLevel: Schema.Literal('error', 'warn', 'info', 'debug'),
        _version: Schema.Literal('2.0.0'),
      }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
      migrateFrom: (prevData) =>
        Effect.gen(function* () {
          const v1 = yield* Schema.decodeUnknown(
            Schema.Struct({
              appName: Schema.String,
              debugMode: Schema.Boolean,
              _version: Schema.Literal('1.0.0'),
            }),
          )(prevData).pipe(
            Effect.mapError(
              (e) =>
                new MigrationStepError({
                  message: e.message,
                  fromVersion: '1.0.0',
                  toVersion: '2.0.0',
                  cause: e,
                }),
            ),
          )

          return {
            name: v1.appName,
            debug: v1.debugMode,
            logLevel: 'info' as const,
            _version: '2.0.0' as const,
          }
        }),
    },
    '3.0.0': {
      schema: Schema.Struct({
        name: Schema.String,
        debug: Schema.Boolean,
        logLevel: Schema.Literal('error', 'warn', 'info', 'debug'),
        environment: Schema.Literal('development', 'production', 'test'),
        _version: Schema.Literal('3.0.0'),
      }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
      migrateFrom: (prevData) =>
        Effect.gen(function* () {
          const v2 = yield* Schema.decodeUnknown(
            Schema.Struct({
              name: Schema.String,
              debug: Schema.Boolean,
              logLevel: Schema.Literal('error', 'warn', 'info', 'debug'),
              _version: Schema.Literal('2.0.0'),
            }),
          )(prevData).pipe(
            Effect.mapError(
              (e) =>
                new MigrationStepError({
                  message: e.message,
                  fromVersion: '2.0.0',
                  toVersion: '3.0.0',
                  cause: e,
                }),
            ),
          )

          return {
            ...v2,
            environment: 'development' as const,
            _version: '3.0.0' as const,
          }
        }),
    },
  })

  // Create plain migration functions for makeConfigService
  // makeConfigService expects Record<string | number, MigrationFunction> not MigrationMap
  const createMigrationFunctions = (): Record<string, MigrationFunction<unknown>> => ({
    '2.0.0': (data: unknown) =>
      Effect.succeed({
        appName: (data as { appName: string; debugMode: boolean }).appName,
        debug: (data as { appName: string; debugMode: boolean }).debugMode,
        logLevel: 'info',
        _version: '2.0.0',
      }),
    '3.0.0': (data: unknown) =>
      Effect.succeed({
        appName: (data as { appName: string; debug: boolean; logLevel: string }).appName,
        debug: (data as { appName: string; debug: boolean; logLevel: string }).debug,
        logLevel: (data as { appName: string; debug: boolean; logLevel: string }).logLevel,
        environment: 'development',
        _version: '3.0.0',
      }),
  })

  it('should validate migration chain', async () => {
    const migrations = createMigrationMap()

    const program = Effect.gen(function* () {
      const result = yield* Effect.either(validateMigrationChain(migrations))

      return result._tag === 'Right'
        ? { valid: true }
        : { valid: false, error: result.left.message }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.valid).toBe(true)
  })

  it('should detect invalid migration chain (initial version with migrateFrom)', async () => {
    const invalidMigrations: MigrationMap = {
      '1.0.0': {
        schema: Schema.Struct({
          value: Schema.String,
          _version: Schema.Literal('1.0.0'),
        }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
        // Invalid: initial version should not have migrateFrom
        migrateFrom: () => Effect.succeed({ value: 'migrated', _version: '1.0.0' as const }),
      },
      '2.0.0': {
        schema: Schema.Struct({
          value: Schema.String,
          _version: Schema.Literal('2.0.0'),
        }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
        migrateFrom: () => Effect.succeed({ value: 'migrated', _version: '2.0.0' as const }),
      },
    }

    const program = Effect.gen(function* () {
      const result = yield* Effect.either(validateMigrationChain(invalidMigrations))

      return result._tag === 'Left' ? { valid: false, error: result.left.message } : { valid: true }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.valid).toBe(false)
    expect(result.error).toContain('Initial version')
    expect(result.error).toContain('should not define migrateFrom')
  })

  it('should detect invalid migration chain (missing migrateFrom)', async () => {
    const invalidMigrations: MigrationMap = {
      '1.0.0': {
        schema: Schema.Struct({
          value: Schema.String,
          _version: Schema.Literal('1.0.0'),
        }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
      },
      '2.0.0': {
        schema: Schema.Struct({
          value: Schema.String,
          _version: Schema.Literal('2.0.0'),
        }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
        // Invalid: missing migrateFrom
      },
    }

    const program = Effect.gen(function* () {
      const result = yield* Effect.either(validateMigrationChain(invalidMigrations))

      return result._tag === 'Left' ? { valid: false, error: result.left.message } : { valid: true }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.valid).toBe(false)
    expect(result.error).toContain('is missing migrateFrom')
  })

  it('should migrate from v1.0.0 to v2.0.0', async () => {
    const migrations = createMigrationMap()

    const v1Config = {
      appName: 'MyApp',
      debugMode: true,
      _version: '1.0.0' as const,
    }

    const program = Effect.gen(function* () {
      const migrated = (yield* runMigrationsTyped(v1Config, '2.0.0', migrations)) as V2Config

      return {
        name: migrated.name,
        debug: migrated.debug,
        logLevel: migrated.logLevel,
        version: migrated._version,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('MyApp')
    expect(result.debug).toBe(true)
    expect(result.logLevel).toBe('info')
    expect(result.version).toBe('2.0.0')
  })

  it('should migrate from v1.0.0 to v3.0.0 (multi-step)', async () => {
    const migrations = createMigrationMap()

    const v1Config = {
      appName: 'TestApp',
      debugMode: false,
      _version: '1.0.0' as const,
    }

    const program = Effect.gen(function* () {
      const migrated = (yield* runMigrationsTyped(v1Config, '3.0.0', migrations)) as V3Config

      return {
        name: migrated.name,
        debug: migrated.debug,
        logLevel: migrated.logLevel,
        environment: migrated.environment,
        version: migrated._version,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('TestApp')
    expect(result.debug).toBe(false)
    expect(result.logLevel).toBe('info')
    expect(result.environment).toBe('development')
    expect(result.version).toBe('3.0.0')
  })

  it('should migrate through all versions (v1 -> v3)', async () => {
    const migrations = createMigrationMap()

    const v1Config = {
      appName: 'LegacyApp',
      debugMode: true,
      _version: '1.0.0' as const,
    }

    const program = Effect.gen(function* () {
      const migrated = (yield* runMigrationsTyped(v1Config, '3.0.0', migrations)) as V3Config

      return {
        name: migrated.name,
        debug: migrated.debug,
        logLevel: migrated.logLevel,
        environment: migrated.environment,
        version: migrated._version,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('LegacyApp')
    expect(result.debug).toBe(true)
    expect(result.logLevel).toBe('info')
    expect(result.environment).toBe('development')
    expect(result.version).toBe('3.0.0')
  })

  it('should migrate from v2.0.0 to v3.0.0 (partial migration)', async () => {
    const migrations = createMigrationMap()

    const v2Config = {
      name: 'PartialApp',
      debug: false,
      logLevel: 'error' as const,
      _version: '2.0.0' as const,
    }

    const program = Effect.gen(function* () {
      const migrated = (yield* runMigrationsTyped(v2Config, '3.0.0', migrations)) as V3Config

      return {
        name: migrated.name,
        debug: migrated.debug,
        logLevel: migrated.logLevel,
        environment: migrated.environment,
        version: migrated._version,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('PartialApp')
    expect(result.debug).toBe(false)
    expect(result.logLevel).toBe('error')
    expect(result.environment).toBe('development')
    expect(result.version).toBe('3.0.0')
  })

  it('should auto-migrate on config service load', async () => {
    const migrationFunctions = createMigrationFunctions()

    // Write old version config to file
    const oldConfig = {
      appName: 'AutoMigrateApp',
      debugMode: true,
      _version: '1.0.0' as const,
    }
    await writeFile(configPath, JSON.stringify(oldConfig, null, 2))

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        configVersion: '3.0.0',
        migrations: migrationFunctions,
        defaults: {
          appName: 'Default',
          debug: false,
          logLevel: 'info',
          environment: 'development',
          _version: '3.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      // After auto-migration, should have new structure in memory
      const appName = yield* config.get('appName')
      const debug = yield* config.get('debug')
      const logLevel = yield* config.get('logLevel')
      const environment = yield* config.get('environment')

      // Save to persist migrated data
      yield* config.save()

      return {
        appName: Option.getOrElse(appName, () => 'NOT_FOUND'),
        debug: Option.getOrElse(debug, () => false),
        logLevel: Option.getOrElse(logLevel, () => 'info'),
        environment: Option.getOrElse(environment, () => 'development'),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.appName).toBe('AutoMigrateApp')
    expect(result.debug).toBe(true)
    expect(result.logLevel).toBe('info')
    expect(result.environment).toBe('development')

    // Verify file was updated after explicit save
    const fileContent = await readFile(configPath, 'utf-8')
    const savedConfig = JSON.parse(fileContent)
    expect(savedConfig._version).toBe('3.0.0')
  })

  it('should skip schema validation when enableMigration is false', async () => {
    /** Invalid configuration content */
    const invalidConfig = {
      count: 'not-number',
    }
    /** Validation Schema */
    const countSchema = Schema.Struct({
      count: Schema.Number,
    })

    await writeFile(configPath, JSON.stringify(invalidConfig, null, 2))

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: countSchema,
        enableMigration: false,
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const count = yield* config.get('count')

      return Option.getOrElse(count, () => 'NOT_FOUND')
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result).toBe('not-number')
  })

  it('should persist migrated config to file', async () => {
    const migrationFunctions = createMigrationFunctions()

    // Write v1 config
    const v1Config = {
      appName: 'PersistApp',
      debugMode: false,
      _version: '1.0.0' as const,
    }
    await writeFile(configPath, JSON.stringify(v1Config, null, 2))

    // Load and migrate to v3
    const loadProgram = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        configVersion: '3.0.0',
        migrations: migrationFunctions,
        defaults: {
          appName: 'Default',
          debug: false,
          logLevel: 'info',
          environment: 'development',
          _version: '3.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      // Save to persist migrated data
      yield* config.save()
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    await Effect.runPromise(loadProgram)

    // Verify file was updated with v3 structure
    const fileContent = await readFile(configPath, 'utf-8')
    const savedConfig = JSON.parse(fileContent)

    expect(savedConfig._version).toBe('3.0.0')
    expect(savedConfig.appName).toBe('PersistApp')
    expect(savedConfig.debug).toBe(false)
    expect(savedConfig.logLevel).toBe('info')
    expect(savedConfig.environment).toBe('development')
  })

  it('should handle migration with complex data transformations', async () => {
    const complexMigrations: MigrationMap = {
      '1.0.0': {
        schema: Schema.Struct({
          userCount: Schema.Number,
          adminName: Schema.String,
          _version: Schema.Literal('1.0.0'),
        }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
      },
      '2.0.0': {
        schema: Schema.Struct({
          totalUsers: Schema.Number,
          adminName: Schema.String,
          isActive: Schema.Boolean,
          _version: Schema.Literal('2.0.0'),
        }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>,
        migrateFrom: (prevData) =>
          Effect.gen(function* () {
            const v1 = yield* Schema.decodeUnknown(
              Schema.Struct({
                userCount: Schema.Number,
                adminName: Schema.String,
                _version: Schema.Literal('1.0.0'),
              }),
            )(prevData).pipe(
              Effect.mapError(
                (e) =>
                  new MigrationStepError({
                    message: e.message,
                    fromVersion: '1.0.0',
                    toVersion: '2.0.0',
                    cause: e,
                  }),
              ),
            )

            return {
              totalUsers: v1.userCount * 2,
              adminName: v1.adminName,
              isActive: true,
              _version: '2.0.0' as const,
            }
          }),
      },
    }

    const v1Config = {
      userCount: 5,
      adminName: 'Alice',
      _version: '1.0.0' as const,
    }

    const program = Effect.gen(function* () {
      const migrated = (yield* runMigrationsTyped(
        v1Config,
        '2.0.0',
        complexMigrations,
      )) as ComplexV2Config

      return {
        totalUsers: migrated.totalUsers,
        adminName: migrated.adminName,
        isActive: migrated.isActive,
        version: migrated._version,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.totalUsers).toBe(10) // 5 * 2
    expect(result.adminName).toBe('Alice')
    expect(result.isActive).toBe(true)
    expect(result.version).toBe('2.0.0')
  })

  it('should handle current version (no migration needed)', async () => {
    const migrations = createMigrationMap()

    const v3Config = {
      name: 'CurrentApp',
      debug: true,
      logLevel: 'debug' as const,
      environment: 'production' as const,
      _version: '3.0.0' as const,
    }

    const program = Effect.gen(function* () {
      const migrated = (yield* runMigrationsTyped(v3Config, '3.0.0', migrations)) as V3Config

      return {
        name: migrated.name,
        debug: migrated.debug,
        logLevel: migrated.logLevel,
        environment: migrated.environment,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    // Should return the same config
    expect(result.name).toBe('CurrentApp')
    expect(result.debug).toBe(true)
    expect(result.logLevel).toBe('debug')
    expect(result.environment).toBe('production')
  })
})
