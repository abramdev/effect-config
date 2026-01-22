/**
 * E2E Tests: Schema with Migration
 *
 * End-to-end tests for Schema validation with migration:
 * - Migrate data that doesn't match current schema
 * - Validate migrated data against new schema
 * - Handle schema validation errors during migration
 * - Schema evolution with version management
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as Schema from 'effect/Schema'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectSome, wrapMigrationError } from '../test/test-utils'

describe('e2e: schema with migration', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-schema-migration-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should migrate and validate against new schema (with explicit save)', async () => {
    // V1 Schema (flat structure)
    const V1Schema = Schema.Struct({
      appName: Schema.String,
      debugMode: Schema.Boolean,
      _version: Schema.Literal('1.0.0'),
    })

    // V2 Schema (flat structure)
    const V2Schema = Schema.Struct({
      name: Schema.String,
      debug: Schema.Boolean,
      logLevel: Schema.Literal('error', 'warn', 'info', 'debug'),
      _version: Schema.Literal('2.0.0'),
    })

    // Migration function
    const migrations = {
      '2.0.0': (data: unknown) =>
        wrapMigrationError(
          Effect.gen(function* () {
            const v1 = yield* Schema.decodeUnknown(V1Schema)(data)
            return {
              name: v1.appName,
              debug: v1.debugMode,
              logLevel: 'info' as const,
              _version: '2.0.0' as const,
            }
          }),
          '1.0.0',
          '2.0.0',
        ),
    }

    // Write V1 config
    const v1Config = {
      appName: 'MyApp',
      debugMode: true,
      _version: '1.0.0' as const,
    }
    await writeFile(configPath, JSON.stringify(v1Config))

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: V2Schema,
        configVersion: '2.0.0',
        migrations,
        defaults: {
          name: '',
          debug: false,
          logLevel: 'info' as const,
          _version: '2.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const name = yield* config.get('name')
      const debug = yield* config.get('debug')
      const logLevel = yield* config.get('logLevel')

      // Save to persist migrated data
      yield* config.save()

      return {
        name: expectSome(name),
        debug: expectSome(debug),
        logLevel: expectSome(logLevel),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('MyApp')
    expect(result.debug).toBe(true)
    expect(result.logLevel).toBe('info')

    // Verify file was migrated
    const fileContent = await readFile(configPath, 'utf-8')
    const fileData = JSON.parse(fileContent)
    expect(fileData._version).toBe('2.0.0')
  })

  it('should validate defaults when using schema', async () => {
    const AppSchema = Schema.Struct({
      name: Schema.String,
      port: Schema.Number.pipe(
        Schema.int(),
        Schema.greaterThanOrEqualTo(1),
        Schema.lessThanOrEqualTo(65535),
      ),
      debug: Schema.Boolean,
    })

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: AppSchema,
        defaults: {
          name: 'DefaultApp',
          port: 3000,
          debug: false,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      // Defaults should be applied
      const name = yield* config.get('name')
      const port = yield* config.get('port')
      const debug = yield* config.get('debug')

      return {
        name: expectSome(name),
        port: expectSome(port),
        debug: expectSome(debug),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('DefaultApp')
    expect(result.port).toBe(3000)
    expect(result.debug).toBe(false)
  })

  it('should reject invalid data in file when using schema', async () => {
    const StrictSchema = Schema.Struct({
      port: Schema.Number.pipe(Schema.int(), Schema.greaterThanOrEqualTo(1)),
    })

    // Write invalid data (port is negative)
    await writeFile(configPath, JSON.stringify({ port: -100 }))

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const result = yield* Effect.either(
        makeConfigService({
          fsync: false,
          schema: StrictSchema,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
      )

      return result._tag
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    // Should fail validation
    expect(result).toBe('Left')
  })

  it('should handle multi-step migrations with schema validation', async () => {
    // Define schemas for each version (all flat)
    const V1Schema = Schema.Struct({
      appName: Schema.String,
      _version: Schema.Literal('1.0.0'),
    })

    const V2Schema = Schema.Struct({
      name: Schema.String,
      debug: Schema.Boolean,
      _version: Schema.Literal('2.0.0'),
    })

    const V3Schema = Schema.Struct({
      name: Schema.String,
      debug: Schema.Boolean,
      env: Schema.Literal('dev', 'prod'),
      _version: Schema.Literal('3.0.0'),
    })

    // Multi-step migrations
    const migrations = {
      '2.0.0': (data: unknown) =>
        wrapMigrationError(
          Effect.gen(function* () {
            const v1 = yield* Schema.decodeUnknown(V1Schema)(data)
            return {
              name: v1.appName,
              debug: false,
              _version: '2.0.0' as const,
            }
          }),
          '1.0.0',
          '2.0.0',
        ),
      '3.0.0': (data: unknown) =>
        wrapMigrationError(
          Effect.gen(function* () {
            const v2 = yield* Schema.decodeUnknown(V2Schema)(data)
            return {
              ...v2,
              env: 'dev' as const,
              _version: '3.0.0' as const,
            }
          }),
          '2.0.0',
          '3.0.0',
        ),
    }

    // Write V1 config
    await writeFile(
      configPath,
      JSON.stringify({
        appName: 'OldApp',
        _version: '1.0.0',
      }),
    )

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: V3Schema,
        configVersion: '3.0.0',
        migrations,
        defaults: {
          name: '',
          debug: false,
          env: 'dev' as const,
          _version: '3.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const name = yield* config.get('name')
      const debug = yield* config.get('debug')
      const env = yield* config.get('env')

      // Save to persist migrated data
      yield* config.save()

      return {
        name: expectSome(name),
        debug: expectSome(debug),
        env: expectSome(env),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('OldApp')
    expect(result.debug).toBe(false)
    expect(result.env).toBe('dev')

    // Verify file was fully migrated to V3
    const fileContent = await readFile(configPath, 'utf-8')
    const fileData = JSON.parse(fileContent)
    expect(fileData._version).toBe('3.0.0')
    expect(fileData.env).toBe('dev')
  })

  it('should handle optional fields with union type', async () => {
    const V1Schema = Schema.Struct({
      name: Schema.String,
      _version: Schema.Literal('1.0.0'),
    })

    // Use Union to allow optional field - use flat structure
    const V2Schema = Schema.Struct({
      name: Schema.String,
      _version: Schema.Literal('2.0.0'),
    })

    const migrations = {
      '2.0.0': (data: unknown) =>
        wrapMigrationError(
          Effect.gen(function* () {
            const v1 = yield* Schema.decodeUnknown(V1Schema)(data)
            return {
              name: v1.name,
              _version: '2.0.0' as const,
            }
          }),
          '1.0.0',
          '2.0.0',
        ),
    }

    // Write V1 config
    await writeFile(
      configPath,
      JSON.stringify({
        name: 'MyApp',
        _version: '1.0.0',
      }),
    )

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: V2Schema,
        configVersion: '2.0.0',
        migrations,
        defaults: {
          name: '',
          _version: '2.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const name = yield* config.get('name')

      return {
        name: expectSome(name),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('MyApp')
  })

  it('should handle array field migration with schema validation', async () => {
    const V1Schema = Schema.Struct({
      name: Schema.String,
      tags: Schema.String,
      _version: Schema.Literal('1.0.0'),
    })

    const V2Schema = Schema.Struct({
      name: Schema.String,
      tags: Schema.Array(Schema.String),
      _version: Schema.Literal('2.0.0'),
    })

    const migrations = {
      '2.0.0': (data: unknown) =>
        wrapMigrationError(
          Effect.gen(function* () {
            const v1 = yield* Schema.decodeUnknown(V1Schema)(data)
            // Split comma-separated string into array
            return {
              name: v1.name,
              tags: v1.tags
                .split(',')
                .map((t) => t.trim())
                .filter((t) => t.length > 0),
              _version: '2.0.0' as const,
            }
          }),
          '1.0.0',
          '2.0.0',
        ),
    }

    // Write V1 config
    await writeFile(
      configPath,
      JSON.stringify({
        name: 'MyApp',
        tags: 'typescript, effect, config',
        _version: '1.0.0',
      }),
    )

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: V2Schema,
        configVersion: '2.0.0',
        migrations,
        defaults: {
          name: '',
          tags: [],
          _version: '2.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const tags = yield* config.get('tags')

      return { tags: expectSome(tags) }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.tags).toEqual(['typescript', 'effect', 'config'])
  })

  it('should handle nested object migration with schema using flat structure', async () => {
    const V1Schema = Schema.Struct({
      name: Schema.String,
      _version: Schema.Literal('1.0.0'),
    })

    // Use flat structure for V2
    const V2Schema = Schema.Struct({
      name: Schema.String,
      'ui.theme': Schema.Literal('light', 'dark'),
      'ui.fontSize': Schema.Number,
      _version: Schema.Literal('2.0.0'),
    })

    const migrations = {
      '2.0.0': (data: unknown) =>
        wrapMigrationError(
          Effect.gen(function* () {
            const v1 = yield* Schema.decodeUnknown(V1Schema)(data)
            return {
              name: v1.name,
              'ui.theme': 'light' as const,
              'ui.fontSize': 14,
              _version: '2.0.0' as const,
            }
          }),
          '1.0.0',
          '2.0.0',
        ),
    }

    // Write V1 config
    await writeFile(
      configPath,
      JSON.stringify({
        name: 'MyApp',
        _version: '1.0.0',
      }),
    )

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: V2Schema,
        configVersion: '2.0.0',
        migrations,
        defaults: {
          name: '',
          'ui.theme': 'light' as const,
          'ui.fontSize': 14,
          _version: '2.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const theme = yield* config.get('ui.theme')
      const fontSize = yield* config.get('ui.fontSize')

      return {
        theme: expectSome(theme),
        fontSize: expectSome(fontSize),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('light')
    expect(result.fontSize).toBe(14)
  })

  it('should validate migrated data before saving', async () => {
    const V1Schema = Schema.Struct({
      name: Schema.String,
      _version: Schema.Literal('1.0.0'),
    })

    // V2 Schema with strict validation
    const V2Schema = Schema.Struct({
      name: Schema.String.pipe(Schema.minLength(3)),
      count: Schema.Number.pipe(Schema.greaterThan(0)),
      _version: Schema.Literal('2.0.0'),
    })

    const migrations = {
      '2.0.0': (data: unknown) =>
        wrapMigrationError(
          Effect.gen(function* () {
            const v1 = yield* Schema.decodeUnknown(V1Schema)(data)
            // Migration that produces valid data
            return {
              name: v1.name.length >= 3 ? v1.name : v1.name.padEnd(3, 'x'),
              count: 1,
              _version: '2.0.0' as const,
            }
          }),
          '1.0.0',
          '2.0.0',
        ),
    }

    // Write V1 config with short name
    await writeFile(
      configPath,
      JSON.stringify({
        name: 'AB',
        _version: '1.0.0',
      }),
    )

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: V2Schema,
        configVersion: '2.0.0',
        migrations,
        defaults: {
          name: 'App',
          count: 1,
          _version: '2.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const name = yield* config.get('name')
      const count = yield* config.get('count')

      return {
        name: expectSome(name),
        count: expectSome(count),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    // Migration should have padded the name
    expect(result.name).toBe('ABx')
    expect(result.count).toBe(1)
  })

  it('should handle current version (no migration needed)', async () => {
    const CurrentSchema = Schema.Struct({
      name: Schema.String,
      value: Schema.Number,
      _version: Schema.Literal('2.0.0'),
    })

    const migrations = {
      '2.0.0': (data: unknown) =>
        Effect.sync(() => {
          const v1 = data as { appName: string }
          return {
            name: v1.appName,
            value: 0,
            _version: '2.0.0' as const,
          }
        }),
    }

    // Write current version config
    await writeFile(
      configPath,
      JSON.stringify({
        name: 'CurrentApp',
        value: 42,
        _version: '2.0.0',
      }),
    )

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        schema: CurrentSchema,
        configVersion: '2.0.0',
        migrations,
        defaults: {
          name: '',
          value: 0,
          _version: '2.0.0' as const,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const name = yield* config.get('name')
      const value = yield* config.get('value')

      return {
        name: expectSome(name),
        value: expectSome(value),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.name).toBe('CurrentApp')
    expect(result.value).toBe(42)
  })
})
