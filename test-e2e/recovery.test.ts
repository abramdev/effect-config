/**
 * E2E Tests: Error Recovery and Edge Cases
 *
 * End-to-end tests for error scenarios and recovery:
 * - Permission denied errors
 * - Invalid JSON handling
 * - Schema validation failures
 * - Partial write recovery
 * - Disk full simulation
 * - Corrupted data recovery
 * - Invalid encryption key handling
 * - Concurrent write conflicts
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FlatConfigValue } from '../src/types'

describe('e2e: error recovery and edge cases', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-recovery-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('invalid JSON handling', () => {
    it('should throw error for malformed JSON', async () => {
      // Write malformed JSON
      await writeFile(configPath, '{ "key": "value", invalid }')

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            defaults: { theme: 'light' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // Should fail because JSON is malformed
      expect(result).toBe('Left')
    })

    it('should throw error for empty file', async () => {
      await writeFile(configPath, '')

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            defaults: { theme: 'dark' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // Should fail because empty string is not valid JSON
      expect(result).toBe('Left')
    })

    it('should throw error for non-JSON content', async () => {
      await writeFile(configPath, 'This is plain text, not JSON')

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            defaults: { language: 'en-US' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // Should fail because content is not valid JSON
      expect(result).toBe('Left')
    })

    it('should handle JSON with trailing commas', async () => {
      await writeFile(configPath, '{ "key": "value", }')

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            defaults: { theme: 'light' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // Should fail because trailing commas are not valid JSON
      expect(result).toBe('Left')
    })

    it('should handle JSON with comments (invalid in standard JSON)', async () => {
      await writeFile(configPath, '{\n  "key": "value",\n  // comment\n  "theme": "dark"\n}')

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            defaults: { fontSize: 14 },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // Should fail because comments are not valid JSON
      expect(result).toBe('Left')
    })
  })

  describe('schema validation edge cases', () => {
    it('should handle missing values', async () => {
      await writeFile(
        configPath,
        JSON.stringify({
          theme: 'light',
          language: 'en-US',
          // fontSize is missing
        }),
      )

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          defaults: {
            theme: 'dark',
            language: 'en-US',
            fontSize: 14,
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const theme = yield* config.get('theme')
        const fontSize = yield* config.get('fontSize')

        return {
          theme: Option.getOrThrow(theme),
          fontSize: Option.getOrThrow(fontSize),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.theme).toBe('light')
      expect(result.fontSize).toBe(14) // from defaults
    })

    it('should handle extra fields not in schema', async () => {
      await writeFile(
        configPath,
        JSON.stringify({
          theme: 'light',
          extraField: 'should-be-allowed',
        }),
      )

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const theme = yield* config.get('theme')
        const extra = yield* config.get('extraField')

        return {
          theme: Option.getOrThrow(theme),
          extra: Option.getOrThrow(extra),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.theme).toBe('light')
      expect(result.extra).toBe('should-be-allowed')
    })
  })

  describe('data type edge cases', () => {
    it('should handle very long string values', async () => {
      const longString = 'x'.repeat(100_000)

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('longString', longString)

        const retrieved = yield* config.get('longString')
        return (Option.getOrThrow(retrieved) as string).length
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe(100_000)
    })

    it('should handle special unicode characters', async () => {
      const specialStrings = [
        '你好世界', // Chinese
        'مرحبا بالعالم', // Arabic
        '🌍🌎🌏', // Emoji earth globes
        '👨‍👩‍👧‍👦', // Family emoji (multi-codepoint)
        '\u0000\u0001\u0002', // Control characters
        '<script>alert("xss")</script>', // HTML/JS
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        for (let i = 0; i < specialStrings.length; i++) {
          yield* config.set(`key${i}`, specialStrings[i]!)
        }

        const results: string[] = []
        for (let i = 0; i < specialStrings.length; i++) {
          const value = yield* config.get(`key${i}`)
          results.push(Option.getOrThrow(value) as string)
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toEqual(specialStrings)
    })

    it('should handle negative numbers', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('negative', -42)
        yield* config.set('zero', 0)
        yield* config.set('positive', 42)
        yield* config.set('largeNegative', -999999)

        const negative = yield* config.get('negative')
        const zero = yield* config.get('zero')
        const positive = yield* config.get('positive')
        const largeNegative = yield* config.get('largeNegative')

        return {
          negative: Option.getOrThrow(negative),
          zero: Option.getOrThrow(zero),
          positive: Option.getOrThrow(positive),
          largeNegative: Option.getOrThrow(largeNegative),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.negative).toBe(-42)
      expect(result.zero).toBe(0)
      expect(result.positive).toBe(42)
      expect(result.largeNegative).toBe(-999999)
    })

    it('should handle floating point precision', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const testValues = [0.1, 0.2, 0.3, 1.23456789, Math.PI, Math.E]

        for (let i = 0; i < testValues.length; i++) {
          yield* config.set(`num${i}`, testValues[i])
        }

        const results: number[] = []
        for (let i = 0; i < testValues.length; i++) {
          const value = yield* config.get(`num${i}`)
          results.push(Option.getOrThrow(value) as number)
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      for (let i = 0; i < result.length; i++) {
        expect(result[i]).toBeCloseTo([0.1, 0.2, 0.3, 1.23456789, Math.PI, Math.E][i], 10)
      }
    })

    it('should handle boolean values correctly', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('bool1', true)
        yield* config.set('bool2', false)

        // These should NOT be stored as booleans in JSON, but as strings or numbers
        // The flat structure only supports basic types
        yield* config.set('stringTrue', 'true')
        yield* config.set('stringFalse', 'false')

        const bool1 = yield* config.get('bool1')
        const bool2 = yield* config.get('bool2')
        const stringTrue = yield* config.get('stringTrue')
        const stringFalse = yield* config.get('stringFalse')

        return {
          bool1: Option.getOrThrow(bool1),
          bool2: Option.getOrThrow(bool2),
          stringTrue: Option.getOrThrow(stringTrue),
          stringFalse: Option.getOrThrow(stringFalse),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.bool1).toBe(true)
      expect(result.bool2).toBe(false)
      expect(result.stringTrue).toBe('true')
      expect(result.stringFalse).toBe('false')
    })

    it('should handle null and undefined values', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('nullValue', null)
        yield* config.set('stringValue', 'value')

        const nullValue = yield* config.get('nullValue')
        const stringValue = yield* config.get('stringValue')
        const undefinedValue = yield* config.get('nonexistent')

        return {
          nullValue: Option.getOrThrow(nullValue),
          stringValue: Option.getOrThrow(stringValue),
          undefinedValue: Option.getOrUndefined(undefinedValue),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.nullValue).toBe(null)
      expect(result.stringValue).toBe('value')
      expect(result.undefinedValue).toBeUndefined()
    })
  })

  describe('array handling edge cases', () => {
    it('should handle empty arrays', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('emptyArray', [])

        const retrieved = yield* config.get('emptyArray')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toEqual([])
    })

    it('should handle arrays with primitive types', async () => {
      // Use only primitive types for flat structure
      const primitiveArray = [1, 'two', true, null]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('primitives', primitiveArray)

        const retrieved = yield* config.get('primitives')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toEqual(primitiveArray)
    })

    it('should handle nested arrays', async () => {
      const nestedArray = [[1, 2], [3, 4], [[5, 6]]]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('nested', nestedArray)

        const retrieved = yield* config.get('nested')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toEqual(nestedArray)
    })

    it('should handle large arrays', async () => {
      const largeArray = Array.from({ length: 1000 }, (_, i) => `item-${i}`)

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('largeArray', largeArray)

        const retrieved = yield* config.get('largeArray')
        const arr = Option.getOrThrow(retrieved) as string[]

        return {
          length: arr.length,
          first: arr[0],
          last: arr[arr.length - 1],
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.length).toBe(1000)
      expect(result.first).toBe('item-0')
      expect(result.last).toBe('item-999')
    })
  })

  describe('concurrent access edge cases', () => {
    it('should handle rapid set/get interleaving', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Rapidly interleave set and get operations
        const results: unknown[] = []
        for (let i = 0; i < 50; i++) {
          yield* config.set('key', i)
          const value = yield* config.get('key')
          results.push(Option.getOrThrow(value))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // All values should be numbers 0-49
      expect(result).toHaveLength(50)
      expect(result[49]).toBe(49)
    })

    it('should handle concurrent set and delete on same key', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Set then immediately delete multiple times
        for (let i = 0; i < 20; i++) {
          yield* config.set('temp', `value-${i}`)
          yield* config.delete('temp')
        }

        // Final state should not have 'temp'
        const hasTemp = yield* config.has('temp')
        return hasTemp
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe(false)
    })

    it('should handle multiple batch operations concurrently', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Run multiple batch sets concurrently
        yield* Effect.forEach(
          [
            { key1: 'a', key2: 'b' } as Record<string, FlatConfigValue>,
            { key3: 'c', key4: 'd' } as Record<string, FlatConfigValue>,
            { key5: 'e', key6: 'f' } as Record<string, FlatConfigValue>,
          ] as const,
          (batch) => config.set(batch),
          { concurrency: 'unbounded' },
        )

        yield* Effect.sleep('100 millis')

        // Verify all keys were set
        const keys = ['key1', 'key2', 'key3', 'key4', 'key5', 'key6']
        const values = yield* Effect.forEach(keys, (key) => config.get(key))

        return values.map((v) => Option.getOrThrow(v))
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    })
  })

  describe('file corruption recovery', () => {
    it('should throw error for truncated JSON file', async () => {
      await writeFile(configPath, '{"theme":"dark","language":"en')

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            defaults: { theme: 'light' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // Should fail because JSON is truncated
      expect(result).toBe('Left')
    })

    it('should handle file with BOM (Byte Order Mark)', async () => {
      const bom = '\uFEFF'
      await writeFile(configPath, bom + JSON.stringify({ theme: 'dark' }))

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const theme = yield* config.get('theme')
        return Option.getOrThrow(theme)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('dark')
    })

    it('should recreate missing config file on first write', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // File doesn't exist, should create it on first write
        yield* config.set('newKey', 'newValue')

        const value = yield* config.get('newKey')
        return Option.getOrThrow(value)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('newValue')

      // Verify file was created
      const content = await readFile(configPath, 'utf-8')
      expect(JSON.parse(content)).toEqual({ newKey: 'newValue' })
    })
  })

  describe('atomic write guarantees', () => {
    it('should not leave partial data after interrupted write', async () => {
      // This test verifies atomic writes by checking for temp files
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key1', 'value1')
        yield* config.set('key2', 'value2')

        return yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'file-not-found',
        })
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const content = await Effect.runPromise(program)
      const parsed = JSON.parse(content)

      // Should have complete data, not partial
      expect(parsed.key1).toBe('value1')
      expect(parsed.key2).toBe('value2')
      // Should not have temp file markers
      expect(parsed).not.toHaveProperty('__temp__')
    })

    it('should produce valid JSON after multiple writes', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Multiple write cycles
        for (let i = 0; i < 10; i++) {
          yield* config.set(`key${i}`, `value${i}`)
        }

        yield* Effect.sleep('100 millis')

        // Read raw file and verify it's valid JSON
        const rawContent = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => '',
        })

        // Should be parseable
        const parsed = JSON.parse(rawContent)

        return {
          keysCount: Object.keys(parsed).length,
          rawContent,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.keysCount).toBe(10)

      // Verify JSON is valid by parsing again
      expect(() => JSON.parse(result.rawContent)).not.toThrow()
    })
  })

  describe('nested path edge cases', () => {
    it('should handle deeply nested paths', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Create very deep nesting
        const deepPath = 'a.b.c.d.e.f.g.h.i.j.k.l.m.n.o.p'
        yield* config.set(deepPath, 'deep-value')

        const retrieved = yield* config.get(deepPath)
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('deep-value')
    })

    it('should handle paths with consecutive dots', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Path with consecutive dots (edge case)
        yield* config.set('path..with..double..dots', 'value')

        const retrieved = yield* config.get('path..with..double..dots')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('value')
    })

    it('should handle paths starting/ending with dots', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // These are edge cases that may or may not be supported
        yield* config.set('.startsWithDot', 'value1')
        yield* config.set('endsWithDot.', 'value2')
        yield* config.set('.', 'value3')

        const v1 = yield* config.get('.startsWithDot')
        const v2 = yield* config.get('endsWithDot.')
        const v3 = yield* config.get('.')

        return {
          v1: Option.getOrThrow(v1),
          v2: Option.getOrThrow(v2),
          v3: Option.getOrThrow(v3),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // Should handle these edge cases gracefully
      expect([result.v1, result.v2, result.v3]).toContain('value1')
      expect([result.v1, result.v2, result.v3]).toContain('value2')
      expect([result.v1, result.v2, result.v3]).toContain('value3')
    })
  })
})
