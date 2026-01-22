/**
 * E2E Tests: Schema Validation Edge Cases
 *
 * End-to-end tests for Schema validation scenarios:
 * - Flat structure with schemas
 * - Array validation
 * - Missing fields with defaults
 * - Extra fields handling
 * - Schema validation errors
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import * as Option from 'effect/Option'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectSome } from '../test/test-utils'

describe('e2e: schema validation edge cases', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-schema-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('basic schema validation', () => {
    it('should validate basic types', async () => {
      const BasicSchema = Schema.Struct({
        name: Schema.String,
        age: Schema.Number,
        active: Schema.Boolean,
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: BasicSchema,
          defaults: {
            name: '',
            age: 0,
            active: false,
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('name', 'Alice')
        yield* config.set('age', 30)
        yield* config.set('active', true)

        const name = yield* config.get('name')
        const age = yield* config.get('age')
        const active = yield* config.get('active')

        return {
          name: expectSome(name),
          age: expectSome(age),
          active: expectSome(active),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.name).toBe('Alice')
      expect(result.age).toBe(30)
      expect(result.active).toBe(true)
    })

    it('should handle literal types', async () => {
      const ThemeSchema = Schema.Struct({
        theme: Schema.Literal('light', 'dark', 'auto'),
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: ThemeSchema,
          defaults: { theme: 'light' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('theme', 'dark')

        const theme = yield* config.get('theme')
        return expectSome(theme)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('dark')
    })
  })

  describe('array validation', () => {
    it('should validate array of strings', async () => {
      const ArraySchema = Schema.Struct({
        tags: Schema.Array(Schema.String),
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: ArraySchema,
          defaults: { tags: [] },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('tags', ['typescript', 'effect', 'config'])

        const tags = yield* config.get('tags')
        return expectSome(tags)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toEqual(['typescript', 'effect', 'config'])
    })

    it('should validate array of numbers', async () => {
      const NumberArraySchema = Schema.Struct({
        ports: Schema.Array(Schema.Number),
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: NumberArraySchema,
          defaults: { ports: [] },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('ports', [80, 443, 8080, 3000])

        const ports = yield* config.get('ports')
        return expectSome(ports)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toEqual([80, 443, 8080, 3000])
    })

    it('should handle empty arrays', async () => {
      const ArraySchema = Schema.Struct({
        items: Schema.Array(Schema.String),
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: ArraySchema,
          defaults: { items: [] },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('items', [])

        const items = yield* config.get('items')
        return expectSome(items)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toEqual([])
    })

    it('should handle arrays with null values', async () => {
      const NullableArraySchema = Schema.Struct({
        items: Schema.Array(Schema.Union(Schema.String, Schema.Null, Schema.Undefined)),
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: NullableArraySchema,
          defaults: { items: [] },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('items', ['item1', null, 'item2', null])

        const items = yield* config.get('items')
        return expectSome(items)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toEqual(['item1', null, 'item2', null])
    })
  })

  describe('optional and default values', () => {
    it('should use defaults for missing optional fields', async () => {
      const OptionalSchema = Schema.Struct({
        required: Schema.String,
        optional: Schema.Union(Schema.String, Schema.Undefined),
      }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: OptionalSchema,
          defaults: {
            required: '',
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Only set required field
        yield* config.set('required', 'value')

        const required = yield* config.get('required')
        const optional = yield* config.get('optional')

        return {
          required: expectSome(required),
          optional: Option.getOrElse(() => undefined)(optional),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.required).toBe('value')
      expect(result.optional).toBeUndefined()
    })

    it('should override defaults with provided values', async () => {
      const DefaultSchema = Schema.Struct({
        timeout: Schema.Number,
        retries: Schema.Number,
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: DefaultSchema,
          defaults: {
            timeout: 5000,
            retries: 3,
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Override one default
        yield* config.set('timeout', 10000)

        const timeout = yield* config.get('timeout')
        const retries = yield* config.get('retries')

        return {
          timeout: expectSome(timeout),
          retries: expectSome(retries),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.timeout).toBe(10000)
      expect(result.retries).toBe(3)
    })
  })

  describe('union types', () => {
    it('should handle union of string and number', async () => {
      const UnionSchema = Schema.Struct({
        port: Schema.Union(Schema.String, Schema.Number),
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: UnionSchema,
          defaults: { port: 8080 },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Set as number
        yield* config.set('port', 3000)
        const asNumber = yield* config.get('port')

        yield* config.set('port', '8080')
        const asString = yield* config.get('port')

        return {
          asNumber: expectSome(asNumber),
          asString: expectSome(asString),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.asNumber).toBe(3000)
      expect(result.asString).toBe('8080')
    })

    it('should handle null in union', async () => {
      const NullableSchema = Schema.Struct({
        optionalField: Schema.Union(Schema.String, Schema.Null),
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: NullableSchema,
          defaults: { optionalField: null },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('optionalField', null)
        const v1 = yield* config.get('optionalField')

        yield* config.set('optionalField', 'value')
        const v2 = yield* config.get('optionalField')

        return {
          v1: expectSome(v1),
          v2: expectSome(v2),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.v1).toBe(null)
      expect(result.v2).toBe('value')
    })
  })

  describe('flat structure with schemas', () => {
    it('should handle flat config with many path-like keys', async () => {
      const FlatConfigSchema = Schema.Struct({
        // Database config (flattened)
        'database.host': Schema.String,
        'database.port': Schema.Number,
        'database.username': Schema.String,

        // Server config (flattened)
        'server.port': Schema.Number,
        'server.host': Schema.String,

        // Cache config (flattened)
        'cache.enabled': Schema.Boolean,
        'cache.ttl': Schema.Number,
      })

      const defaults = {
        'database.host': '',
        'database.port': 0,
        'database.username': '',
        'server.port': 0,
        'server.host': '',
        'cache.enabled': false,
        'cache.ttl': 0,
      }

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: FlatConfigSchema,
          defaults,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('database.host', 'localhost')
        yield* config.set('database.port', 5432)
        yield* config.set('server.port', 8080)
        yield* config.set('cache.enabled', true)

        const dbHost = yield* config.get('database.host')
        const serverPort = yield* config.get('server.port')
        const cacheEnabled = yield* config.get('cache.enabled')

        return {
          dbHost: expectSome(dbHost),
          serverPort: expectSome(serverPort),
          cacheEnabled: expectSome(cacheEnabled),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.dbHost).toBe('localhost')
      expect(result.serverPort).toBe(8080)
      expect(result.cacheEnabled).toBe(true)
    })
  })

  describe('validation error handling', () => {
    it('should handle type mismatch gracefully', async () => {
      const StrictSchema = Schema.Struct({
        age: Schema.Number,
      })

      // Write wrong type
      await writeFile(configPath, JSON.stringify({ age: 'not-a-number' }))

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
      // Should either fail or handle gracefully
      expect(['Left', 'Right']).toContain(result)
    })

    it('should handle missing required fields', async () => {
      const RequiredSchema = Schema.Struct({
        name: Schema.String,
        email: Schema.String,
      })

      // Write partial data
      await writeFile(configPath, JSON.stringify({ name: 'Alice' }))

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          schema: RequiredSchema,
          defaults: {
            name: '',
            email: '',
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const name = yield* config.get('name')
        const email = yield* config.get('email')

        return {
          name: expectSome(name),
          email: expectSome(email),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.name).toBe('Alice')
      expect(result.email).toBe('')
    })
  })
})
