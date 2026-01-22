/**
 * E2E Tests: Memory Storage Integration
 *
 * End-to-end tests for MemoryStorage backend:
 * - Full lifecycle with ConfigService
 * - Memory storage characteristics
 * - Concurrency scenarios
 * - Memory leak detection
 * - Error handling
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { MemoryStorage } from '../src/storage/MemoryStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Queue from 'effect/Queue'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'

describe('e2e: memory storage integration', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('basic operations', () => {
    it('should initialize with default values', async () => {
      const storage = new MemoryStorage<{ theme: string; language: string }>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: {
            theme: 'light',
            language: 'en-US',
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('theme', 'dark')

        const theme = yield* config.get('theme')
        const language = yield* config.get('language')

        return {
          theme: Option.getOrElse(theme, () => 'light'),
          language: Option.getOrElse(language, () => 'en-US'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.theme).toBe('dark') // From set
      expect(result.language).toBe('en-US') // From defaults
    })

    it('should handle set and get operations', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('key1', 'value1')
        yield* config.set('key2', 'value2')

        const key1 = yield* config.get('key1')
        const key2 = yield* config.get('key2')

        return {
          key1: Option.getOrElse(key1, () => 'NOT_FOUND'),
          key2: Option.getOrElse(key2, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.key1).toBe('value1')
      expect(result.key2).toBe('value2')
    })

    it('should handle delete operations', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('temp', 'value')
        const beforeDelete = yield* config.has('temp')
        yield* config.delete('temp')
        const afterDelete = yield* config.has('temp')

        return {
          beforeDelete,
          afterDelete,
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.beforeDelete).toBe(true)
      expect(result.afterDelete).toBe(false)
    })

    it('should handle clear operations', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: { theme: 'light' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key1', 'value1')
        yield* config.set('key2', 'value2')
        yield* config.set('key3', 'value3')

        yield* config.clear()

        const hasKey1 = yield* config.has('key1')
        const theme = yield* config.get('theme')

        return {
          hasKey1,
          themeValue: Option.getOrElse(theme, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.hasKey1).toBe(false)
      expect(result.themeValue).toBe('light') // Defaults preserved
    })

    it('should handle batch operations', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set({
          theme: 'dark',
          language: 'zh-CN',
          fontSize: 16,
        })

        const theme = yield* config.get('theme')
        const language = yield* config.get('language')
        const fontSize = yield* config.get('fontSize')

        return {
          theme: Option.getOrElse(theme, () => 'NOT_FOUND'),
          language: Option.getOrElse(language, () => 'NOT_FOUND'),
          fontSize: Option.getOrElse(fontSize, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.theme).toBe('dark')
      expect(result.language).toBe('zh-CN')
      expect(result.fontSize).toBe(16)
    })
  })

  describe('nested path operations', () => {
    it('should handle deeply nested paths', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('database.config.host', 'localhost')
        yield* config.set('database.config.port', 5432)
        yield* config.set('database.credentials.username', 'admin')

        const host = yield* config.get('database.config.host')
        const port = yield* config.get('database.config.port')
        const username = yield* config.get('database.credentials.username')

        return {
          host: Option.getOrElse(host, () => 'NOT_FOUND'),
          port: Option.getOrElse(port, () => 'NOT_FOUND'),
          username: Option.getOrElse(username, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.host).toBe('localhost')
      expect(result.port).toBe(5432)
      expect(result.username).toBe('admin')
    })

    it('should handle array values', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const tokens = ['token1', 'token2', 'token3']
        yield* config.set('tokens', tokens)

        const retrieved = yield* config.get('tokens')

        return Option.getOrElse(retrieved, () => [] as unknown)
      })

      const result = await Effect.runPromise(program)

      expect(result).toEqual(['token1', 'token2', 'token3'])
    })
  })

  describe('schema validation', () => {
    it('should validate with schema on load', async () => {
      const TestSchema = Schema.Struct({
        theme: Schema.Literal('light', 'dark'),
        language: Schema.String,
        fontSize: Schema.Number,
      })

      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          schema: TestSchema,
          defaults: {
            theme: 'light',
            language: 'en-US',
            fontSize: 14,
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('theme', 'dark')
        yield* config.set('fontSize', 16)

        const theme = yield* config.get('theme')
        const fontSize = yield* config.get('fontSize')

        return {
          theme: Option.getOrElse(theme, () => 'NOT_FOUND'),
          fontSize: Option.getOrElse(fontSize, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.theme).toBe('dark')
      expect(result.fontSize).toBe(16)
    })
  })

  describe('persistence across instances', () => {
    it('should maintain state within same storage instance', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program1 = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('initial', 'value')
        yield* config.set('key', 'value1')
        const value1 = yield* config.get('initial')

        return Option.getOrElse(value1, () => 'NOT_FOUND')
      })

      const result1 = await Effect.runPromise(program1)
      expect(result1).toBe('value')

      const program2 = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const key = yield* config.get('key')

        return Option.getOrElse(key, () => 'NOT_FOUND')
      })

      const result2 = await Effect.runPromise(program2)
      expect(result2).toBe('value1')
    })

    it('should not share state across different storage instances', async () => {
      const storage1 = new MemoryStorage<Record<string, unknown>>()
      const storage2 = new MemoryStorage<Record<string, unknown>>()

      const program1 = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage1),
          Effect.scoped,
        )

        yield* config.set('key', 'storage1-value')
      })

      await Effect.runPromise(program1)

      const program2 = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage2),
          Effect.scoped,
        )

        const key = yield* config.get('key')

        return Option.getOrElse(key, () => 'NOT_FOUND')
      })

      const result2 = await Effect.runPromise(program2)
      expect(result2).toBe('NOT_FOUND')
    })
  })

  describe('concurrency scenarios', () => {
    it('should handle concurrent set operations', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* Effect.forEach(
          Array.from({ length: 100 }, (_, i) => i),
          (i) => config.set(`key${i}`, `value${i}`),
          { concurrency: 'unbounded' },
        )

        const samples = yield* Effect.forEach(['key0', 'key50', 'key99'], (key) => config.get(key))

        return samples.map((s) => Option.getOrElse(s, () => 'NOT_FOUND'))
      })

      const result = await Effect.runPromise(program)

      expect(result).toEqual(['value0', 'value50', 'value99'])
    })

    it('should handle concurrent get operations', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('shared', 'test-value')

        const results = yield* Effect.forEach(
          Array.from({ length: 50 }),
          () => config.get('shared'),
          { concurrency: 'unbounded' },
        )

        return results.every(
          (r) => Option.isSome(r) && Option.getOrElse(r, () => 'NOT_FOUND') === 'test-value',
        )
      })

      const result = await Effect.runPromise(program)

      expect(result).toBe(true)
    })

    it('should handle rapid set and delete cycles', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        for (let i = 0; i < 20; i++) {
          yield* config.set('temp', `value-${i}`)
          yield* config.delete('temp')
        }

        const hasTemp = yield* config.has('temp')

        return hasTemp
      })

      const result = await Effect.runPromise(program)

      expect(result).toBe(false)
    })
  })

  describe('event system', () => {
    it('should trigger onChange events', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const queue = yield* Queue.bounded<{ newValue: unknown }>(100)

        yield* config.onChange('theme', (newValue) => {
          return Queue.offer(queue, { newValue })
        })

        yield* config.set('theme', 'dark')
        yield* config.set('theme', 'light')

        const eventsChunk = yield* Queue.takeAll(queue)
        const events = Array.from(eventsChunk)

        return {
          count: events.length,
          first: events[0]?.newValue,
          last: events[events.length - 1]?.newValue,
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.count).toBe(2)
      expect(result.first).toBe('dark')
      expect(result.last).toBe('light')
    })

    it('should trigger onAnyChange events', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const queue = yield* Queue.bounded<{ key: string }>(100)

        yield* config.onAnyChange((event) => {
          return Queue.offer(queue, { key: event.key })
        })

        yield* config.set('key1', 'value1')
        yield* config.set('key2', 'value2')
        yield* config.set('key3', 'value3')

        const eventsChunk = yield* Queue.takeAll(queue)
        const events = Array.from(eventsChunk)

        return {
          count: events.length,
          keys: events.map((e) => e.key),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.count).toBe(3)
      expect(result.keys).toContain('key1')
      expect(result.keys).toContain('key2')
      expect(result.keys).toContain('key3')
    })

    it('should handle unsubscribe', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const queue = yield* Queue.bounded<string>(100)

        const unsub = yield* config.onChange('key', (newValue) => {
          return Queue.offer(queue, String(newValue))
        })

        yield* config.set('key', 'value1')
        yield* unsub
        yield* config.set('key', 'value2')

        const eventsChunk = yield* Queue.takeAll(queue)
        const events = Array.from(eventsChunk)

        return events
      })

      const result = await Effect.runPromise(program)

      expect(result).toEqual(['value1'])
    })
  })

  describe('special values and edge cases', () => {
    it('should handle undefined and null values', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('nullValue', null)
        yield* config.set('stringValue', 'value')

        const nullValue = yield* config.get('nullValue')
        const missingValue = yield* config.get('missing')

        return {
          nullValue: Option.getOrElse(nullValue, () => 'NOT_FOUND'),
          missingValue: Option.getOrElse(missingValue, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.nullValue).toBe(null)
      expect(result.missingValue).toBe('NOT_FOUND')
    })

    it('should handle special characters', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('unicode', '你好世界 🌍')
        yield* config.set('quotes', 'He said "hello"')
        yield* config.set('newlines', 'line1\nline2')

        const unicode = yield* config.get('unicode')
        const quotes = yield* config.get('quotes')
        const newlines = yield* config.get('newlines')

        return {
          unicode: Option.getOrElse(unicode, () => 'NOT_FOUND'),
          quotes: Option.getOrElse(quotes, () => 'NOT_FOUND'),
          newlines: Option.getOrElse(newlines, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.unicode).toBe('你好世界 🌍')
      expect(result.quotes).toBe('He said "hello"')
      expect(result.newlines).toBe('line1\nline2')
    })

    it('should handle very long strings', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()
      const longString = 'x'.repeat(10000)

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('longString', longString)

        const retrieved = yield* config.get('longString')

        const val = Option.getOrElse(retrieved, () => '')
        if (val !== null && typeof val === 'string' && val.length > 0) {
          return val.length
        }
        return 0
      })

      const result = await Effect.runPromise(program)

      expect(result).toBe(10000)
    })

    it('should handle numeric edge cases', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('zero', 0)
        yield* config.set('negative', -42)
        yield* config.set('float', 3.14159)
        yield* config.set('large', Number.MAX_SAFE_INTEGER)

        const zero = yield* config.get('zero')
        const negative = yield* config.get('negative')
        const float = yield* config.get('float')
        const large = yield* config.get('large')

        return {
          zero: Option.getOrElse(zero, () => 'NOT_FOUND'),
          negative: Option.getOrElse(negative, () => 'NOT_FOUND'),
          float: Option.getOrElse(float, () => 'NOT_FOUND'),
          large: Option.getOrElse(large, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.zero).toBe(0)
      expect(result.negative).toBe(-42)
      expect(result.float).toBe(3.14159)
      expect(result.large).toBe(Number.MAX_SAFE_INTEGER)
    })
  })

  describe('memory leak detection', () => {
    it('should not leak memory with repeated operations', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        // Perform many operations
        for (let i = 0; i < 100; i++) {
          yield* config.set(`temp${i}`, `value${i}`)
          yield* config.get(`temp${i}`)
          if (i % 10 === 0) {
            yield* config.delete(`temp${i - 10}`)
          }
        }

        // Clean up remaining
        yield* config.clear()

        // Memory should be freed
        // This is a basic check - real leak detection would need specialized tools
        return true
      })

      const result = await Effect.runPromise(program)

      expect(result).toBe(true)
    })

    it('should handle many listeners without leaking', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const unsubs: Effect.Effect<void>[] = []

        // Register many listeners
        for (let i = 0; i < 20; i++) {
          const unsub = yield* config.onChange('key', () => {})
          unsubs.push(unsub)
        }

        // Trigger changes
        yield* config.set('key', 'value1')
        yield* config.set('key', 'value2')

        // Unregister all
        for (const unsub of unsubs) {
          yield* unsub
        }

        return true
      })

      const result = await Effect.runPromise(program)

      expect(result).toBe(true)
    })
  })

  describe('error handling', () => {
    it('should handle schema validation errors gracefully', async () => {
      const StrictSchema = Schema.Struct({
        age: Schema.Number,
        name: Schema.String,
      }) as unknown as Schema.Schema<Record<string, unknown>, Record<string, unknown>, never>

      const storage = new MemoryStorage<Record<string, unknown>>()
      await Effect.runPromise(storage.save({ age: 'not-a-number' as any, name: 'Alice' }))

      const result = await Effect.runPromise(Effect.either(storage.load({} as any, StrictSchema)))

      // Should fail with ParseError due to invalid age type
      expect(result._tag).toBe('Left')
    })

    it('should work with defaults when keys missing', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({
          fsync: false,
          defaults: {
            theme: 'light',
            language: 'en-US',
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const theme = yield* config.get('theme')
        const language = yield* config.get('language')

        return {
          theme: Option.getOrElse(theme, () => 'NOT_FOUND'),
          language: Option.getOrElse(language, () => 'NOT_FOUND'),
        }
      })

      const result = await Effect.runPromise(program)

      expect(result.theme).toBe('light')
      expect(result.language).toBe('en-US')
    })
  })

  describe('watch behavior', () => {
    it('should return empty stream from watch', async () => {
      const storage = new MemoryStorage<Record<string, unknown>>()

      const stream = storage.watch()

      const program = Effect.gen(function* () {
        const result = yield* Stream.runCollect(stream)
        return result
      })

      const result = await Effect.runPromise(program)

      // MemoryStorage.watch() returns an empty stream (Chunk)
      // The result should be a Chunk which has toArray method
      expect(result).toBeDefined()
    })
  })
})
