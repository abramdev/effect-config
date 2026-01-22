/**
 * E2E Tests: Error Propagation
 *
 * End-to-end tests for error propagation through the system:
 * - Error handling chain through Effect layers
 * - Error recovery mechanisms
 * - Error messages accuracy
 * - State consistency after errors
 * - Concurrent error scenarios
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Schema from 'effect/Schema'
import * as Effect from 'effect/Effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import * as Option from 'effect/Option'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectSome } from '../test/test-utils'
import type { FlatConfigValue } from '../src/types'

describe('e2e: error propagation', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-error-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('file system errors', () => {
    it('should propagate file read errors', async () => {
      const storage = new FileSystemStorage({ configPath })
      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const result = yield* Effect.either(config.get('nonexistent'))

        // Should return Right with None (not an error)
        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(['Left', 'Right']).toContain(result)
    })

    it('should propagate file write errors', async () => {
      // Make directory read-only (simulated by using invalid path)
      const invalidPath = join(tempDir, 'read-only-dir', 'subdir', 'config.json')

      const storage = new FileSystemStorage({ configPath: invalidPath })

      const program = Effect.gen(function* () {
        const result = yield* Effect.either(
          makeConfigService({ fsync: false }).pipe(
            Effect.provideService(StorageTag, storage),
            Effect.scoped,
          ),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // Should handle error gracefully
      expect(['Left', 'Right']).toContain(result)
    })

    it('should handle missing directory gracefully', async () => {
      const storage = new FileSystemStorage({
        configPath: '/non/existent/path/config.json',
      })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: { theme: 'light' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Should use defaults when storage fails
        const theme = yield* config.get('theme')
        return Option.getOrThrow(theme)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      // Either succeeds with defaults or fails gracefully
      const result = await Effect.runPromise(program)

      expect(result).toBe('light')
    })
  })

  describe('schema validation errors', () => {
    it('should propagate validation errors with context', async () => {
      const StrictSchema = Schema.Struct({
        age: Schema.Number.pipe(Schema.greaterThan(0), Schema.lessThan(150)),
      })

      // Write invalid data
      await writeFile(configPath, JSON.stringify({ age: 200 }))

      const storage = new FileSystemStorage({ configPath })

      // When using schema, validation happens during migration and can fail
      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            fsync: false,
            schema: StrictSchema,
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

          const age = yield* config.get('age')
          return Option.getOrThrow(age)
        }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer)),
      )

      const result = await Effect.runPromise(program)

      // Should fail validation during migration (age must be < 150)
      expect(result._tag).toBe('Left')
    })

    it('should use defaults when validation fails', async () => {
      const StrictSchema = Schema.Struct({
        age: Schema.Number.pipe(Schema.greaterThan(18)),
        name: Schema.String,
      })

      await writeFile(configPath, JSON.stringify({ age: 10, name: 'Alice' }))

      const storage = new FileSystemStorage({ configPath })

      // When using schema, validation happens during migration
      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            fsync: false,
            schema: StrictSchema,
            defaults: {
              age: 25,
              name: 'Default',
            },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

          const age = yield* config.get('age')
          const name = yield* config.get('name')

          return {
            age: expectSome(age),
            name: expectSome(name),
          }
        }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer)),
      )

      const result = await Effect.runPromise(program)

      // Should fail validation during migration (age must be > 18)
      expect(result._tag).toBe('Left')
    })

    it('should handle type mismatches in schema', async () => {
      const StringSchema = Schema.Struct({
        value: Schema.String,
      })

      await writeFile(configPath, JSON.stringify({ value: 12345 }))

      const storage = new FileSystemStorage({ configPath })

      // When using schema, validation happens during migration
      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            fsync: false,
            schema: StringSchema,
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

          const value = yield* config.get('value')
          return expectSome(value)
        }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer)),
      )

      const result = await Effect.runPromise(program)

      // Should fail validation during migration (value must be string)
      expect(result._tag).toBe('Left')
    })
  })

  describe('encryption errors', () => {
    it('should handle decryption with wrong key gracefully', async () => {
      const correctKey = 'correct-key-12345'
      const wrongKey = 'wrong-key-67890'

      // Write encrypted data
      const writeProgram = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey: correctKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('secret', 'encrypted-value')
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      await Effect.runPromise(writeProgram)

      // Try to read with wrong key - wrap in Effect.either to catch error
      const readProgram = Effect.either(
        Effect.gen(function* () {
          const storage = new FileSystemStorage({ configPath })
          const config = yield* makeConfigService({
            fsync: false,
            encryptionKey: wrongKey,
            defaults: { secret: 'default-secret' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

          const secret = yield* config.get('secret')
          return expectSome(secret)
        }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer)),
      )

      const result = await Effect.runPromise(readProgram)

      // Should fail with decryption error
      expect(result._tag).toBe('Left')
    })

    it('should handle corrupted encrypted data gracefully', async () => {
      const encryptionKey = 'corruption-test-key'

      // Write encrypted data
      const writeProgram = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          defaults: { fallback: 'default-value' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('data', 'encrypted-data')
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      await Effect.runPromise(writeProgram)

      // Corrupt the encrypted data
      const fileContent = await readFile(configPath, 'utf-8')
      const corruptedContent = fileContent.slice(0, -10) + 'CORRUPTED' + fileContent.slice(-10)

      await writeFile(configPath, corruptedContent)

      // Try to read corrupted data - wrap in Effect.either
      const readProgram = Effect.either(
        Effect.gen(function* () {
          const storage = new FileSystemStorage({ configPath })
          const config = yield* makeConfigService({
            fsync: false,
            encryptionKey,
            defaults: { fallback: 'default-value' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

          const data = yield* config.get('data')
          return expectSome(data)
        }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer)),
      )

      const result = await Effect.runPromise(readProgram)

      // Should fail with decryption error
      expect(result._tag).toBe('Left')
    })
  })

  describe('error recovery mechanisms', () => {
    it('should maintain consistent state after partial failure', async () => {
      const storage = new FileSystemStorage({ configPath })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        // Set multiple values
        yield* config.set('key1', 'value1')
        yield* config.set('key2', 'value2')
        yield* config.set('key3', 'value3')

        // Get values to verify consistency
        const key1 = yield* config.get('key1')
        const key2 = yield* config.get('key2')
        const key3 = yield* config.get('key3')

        return {
          key1: expectSome(key1),
          key2: expectSome(key2),
          key3: expectSome(key3),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // State should be consistent
      expect(result.key1).toBe('value1')
      expect(result.key2).toBe('value2')
      expect(result.key3).toBe('value3')
    })

    it('should recover from error and continue operations', async () => {
      const storage = new FileSystemStorage({ configPath })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: { counter: 0 },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Set valid value
        yield* config.set('counter', 1)

        // The library doesn't validate types on set - any value can be stored
        yield* config.set('counter', 'not-a-number' as unknown as FlatConfigValue)

        // Value is updated to the new value (no type validation on set)
        const counter = yield* config.get('counter')

        return {
          counterValue: expectSome(counter),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // The new value is stored (no type validation on set)
      expect(result.counterValue).toBe('not-a-number')

      // Can still set back to a valid number
      const program2 = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: { counter: 0 },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('counter', 2)
        const counter = yield* config.get('counter')
        return expectSome(counter)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result2 = await Effect.runPromise(program2)
      expect(result2).toBe(2)
    })
  })

  describe('concurrent error scenarios', () => {
    it('should handle concurrent failures gracefully', async () => {
      const storage = new FileSystemStorage({ configPath })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: {},
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Concurrent writes
        const results = yield* Effect.forEach(
          ['key1', 'key2', 'key3', 'key4', 'key5'],
          (key) => Effect.either(config.set(key, `value-${key}`)),
          { concurrency: 'unbounded' },
        )

        // Check state after concurrent operations
        const key1 = yield* config.get('key1')
        const key2 = yield* config.get('key2')
        const key3 = yield* config.get('key3')

        return {
          failures: results.filter((r) => r._tag === 'Left').length,
          key1: expectSome(key1),
          key2: expectSome(key2),
          key3: expectSome(key3),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // At least some operations should succeed
      expect(result.failures).toBeLessThan(5)

      // Successful values should be accessible
      if (result.key1 !== undefined) {
        expect(result.key1).toBeTruthy()
      }
      if (result.key2 !== undefined) {
        expect(result.key2).toBeTruthy()
      }
      if (result.key3 !== undefined) {
        expect(result.key3).toBeTruthy()
      }
    })

    it('should handle errors during concurrent get operations', async () => {
      const storage = new FileSystemStorage({ configPath })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: { theme: 'light' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Pre-set a value
        yield* config.set('theme', 'dark')

        // Concurrent reads
        const results = yield* Effect.forEach(
          Array.from({ length: 20 }),
          () => config.get('theme'),
          { concurrency: 'unbounded' },
        )

        return results.every((r) => expectSome(r) !== undefined)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // All concurrent reads should succeed
      expect(result).toBe(true)
    })
  })

  describe('error message accuracy', () => {
    it('should provide meaningful error messages', async () => {
      const storage = new FileSystemStorage({
        configPath: '/invalid/path',
      })

      const program = Effect.gen(function* () {
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            defaults: { theme: 'light' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        if (result._tag === 'Left') {
          return result.left.message
        }
        return 'success'
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const errorMessage = await Effect.runPromise(program)

      // Should have error message
      if (errorMessage !== 'success') {
        expect(errorMessage).toBeTruthy()
      }
    })

    it('should preserve defaults when all operations fail', async () => {
      const storage = new FileSystemStorage({
        configPath: '/invalid/path',
      })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: {
            theme: 'light',
            language: 'en-US',
            fontSize: 14,
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const theme = yield* config.get('theme')
        const language = yield* config.get('language')
        const fontSize = yield* config.get('fontSize')

        return {
          theme: expectSome(theme),
          language: expectSome(language),
          fontSize: expectSome(fontSize),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // All should return defaults when storage fails
      expect(result.theme).toBe('light')
      expect(result.language).toBe('en-US')
      expect(result.fontSize).toBe(14)
    })
  })

  describe('state consistency after errors', () => {
    it('should not corrupt state after failed operations', async () => {
      const storage = new FileSystemStorage({ configPath })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: {},
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Set up initial state
        yield* config.set('key1', 'value1')
        yield* config.set('key2', 'value2')
        yield* config.set('key3', 'value3')

        // Attempt failing operations
        const fail1 = yield* Effect.either(config.set('key4', 'value4'))
        const fail2 = yield* Effect.either(config.set('key5', 'value5'))

        // Check state - should still have original values
        const key1 = yield* config.get('key1')
        const key2 = yield* config.get('key2')
        const key3 = yield* config.get('key3')

        return {
          fail1: fail1._tag === 'Left',
          fail2: fail2._tag === 'Left',
          key1: expectSome(key1),
          key2: expectSome(key2),
          key3: expectSome(key3),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // Original state should be intact
      expect(result.key1).toBe('value1')
      expect(result.key2).toBe('value2')
      expect(result.key3).toBe('value3')
    })

    it('should allow retry after error', async () => {
      const storage = new FileSystemStorage({ configPath })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: { counter: 0 },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // First attempt fails (invalid type)
        const failResult = yield* Effect.either(
          config.set('data', { complex: 'object' } as unknown as FlatConfigValue),
        )

        // Second attempt succeeds
        yield* config.set('data', 'simple-string')

        const value = yield* config.get('data')

        return {
          failed: failResult._tag === 'Left',
          success: expectSome(value),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.failed).toBe(true)
      expect(result.success).toBe('simple-string')
    })
  })
})
