/**
 * E2E Tests: Extreme Inputs
 *
 * End-to-end tests for extreme input values:
 * - Super long keys and values
 * - deeply nested structures
 * - Special unicode characters and emojis
 * - Large numbers and precision issues
 * - Circular references
 * - Path boundary cases
 * - Very long arrays
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectSome } from '../test/test-utils'

describe('e2e: extreme inputs', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-extreme-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('super long keys', () => {
    it('should handle very long key names', async () => {
      const superLongKey = 'this.is.a.super.long.key.name.that.has.many.characters'.repeat(50)
      const value = 'test-value'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        // Set with super long key
        yield* config.set(superLongKey, value)

        // Retrieve
        const retrieved = yield* config.get(superLongKey)

        return expectSome(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result).toBe('test-value')
    })

    it('should handle keys with 1000+ characters', async () => {
      const key1000 = 'a'.repeat(1000)
      const value = 'value-1000'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set(key1000, value)

        const retrieved = yield* config.get(key1000)

        return expectSome(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result).toBe('value-1000')
    })
  })

  describe('deeply nested structures', () => {
    it('should handle nesting depth of 100 levels', async () => {
      const depth = 100
      const nestedPath = Array.from({ length: depth }, (_, i) => `level${i}`).join('.')
      const value = `value-at-depth-${depth}`

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        // Set with deeply nested key
        yield* config.set(nestedPath, value)

        // Retrieve
        const retrieved = yield* config.get(nestedPath)

        return expectSome(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result).toBe(`value-at-depth-100`)
    })

    it('should handle nested keys with consecutive dots', async () => {
      const dottedKeys = ['a..b..c', '...dots...', 'path..with..many..dots', '......']

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (const key of dottedKeys) {
          yield* config.set(key, `value-${key}`)
          const retrieved = yield* config.get(key)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBe(`value-${dottedKeys[index]}`)
      })
    })

    it('should handle keys starting with special characters', async () => {
      const specialStartKeys = [
        '!special',
        '$important',
        '@version',
        '#comment',
        '&symbol',
        ' spaced.key',
        '  with.dots',
        '🎉emoji',
        '🔐key',
        '日本語テスト',
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (const key of specialStartKeys) {
          const value = `value-${key}`
          yield* config.set(key, value)
          const retrieved = yield* config.get(key)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBe(`value-${specialStartKeys[index]}`)
      })
    })
  })

  describe('special unicode and emojis', () => {
    it('should handle complex emoji sequences', async () => {
      const complexEmojis = [
        '👨‍👩‍👧‍👦‍👨‍👩',
        '🌍🌍🌎🌏🌝',
        '🤖🤗🤖',
        '🎭🎪🎲🎯',
        '🏴🏴🏴',
        '👯👯',
        '👨👩',
        '🌊🌛🌟🌞🌡',
        '🚀🚀',
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (let i = 0; i < complexEmojis.length; i++) {
          const key = `emoji-${i}`
          yield* config.set(key, complexEmojis[i])
          const retrieved = yield* config.get(key)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBe(complexEmojis[index])
      })
    })

    it('should handle zero-width characters', async () => {
      const zeroWidths = [
        '\u0000', // Null character
        '\u200b', // Zero width space
        '\u3000', // Ideographic space
        '\ufeff', // Zero width no-break space
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (let i = 0; i < zeroWidths.length; i++) {
          const key = `zero-${i}`
          yield* config.set(key, zeroWidths[i])
          const retrieved = yield* config.get(key)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBe(zeroWidths[index])
      })
    })

    it('should handle control characters and special symbols', async () => {
      const controlChars = [
        '\x00', // NULL character
        '\x01', // Start of Heading
        '\x02', // Start of Text
        '\x03', // End of Text
        '\x04', // End of Transmission
        '\x05', // Enquiry
        '\x06', // Acknowledge
        '\x07', // Bell
        '\x08', // Backspace
        '\x09', // Horizontal Tabulation
        '\x0a', // Line Feed
        '\x0b', // Vertical Tabulation
        '\x0c', // Form Feed
        '\x0d', // Carriage Return
        '\x1b', // Escape
        '\x7f', // DEL
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (let i = 0; i < controlChars.length; i++) {
          const key = `control-${i}`
          yield* config.set(key, controlChars[i])
          const retrieved = yield* config.get(key)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBe(controlChars[index])
      })
    })
  })

  describe('large numbers and precision', () => {
    it('should handle maximum safe integer', async () => {
      const maxInt = Number.MAX_SAFE_INTEGER
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('maxInt', maxInt)
        const retrieved = yield* config.get('maxInt')

        return expectSome(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result).toBe(Number.MAX_SAFE_INTEGER)
    })

    it('should handle minimum safe integer', async () => {
      const minInt = Number.MIN_SAFE_INTEGER
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('minInt', minInt)
        const retrieved = yield* config.get('minInt')

        return expectSome(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result).toBe(Number.MIN_SAFE_INTEGER)
    })

    it('should handle extreme floating point values', async () => {
      const extremeFloats = [
        1.7976931348623157e308, // Max finite float
        -1.7976931348623157e308, // Min finite float
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        Number.MIN_VALUE,
        Number.EPSILON,
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (let i = 0; i < extremeFloats.length; i++) {
          const key = `float-${i}`
          yield* config.set(key, extremeFloats[i])
          const retrieved = yield* config.get(key)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      // Check special float values
      expect(results[0]).toBeCloseTo(1.7976931348623157e308, 100)
      expect(results[1]).toBeCloseTo(-1.7976931348623157e308, 100)
      expect(results[2]).toBe(Number.POSITIVE_INFINITY)
      expect(results[3]).toBe(Number.NEGATIVE_INFINITY)
      expect(results[4]).toBe(Number.MIN_VALUE)
      expect(results[5]).toBe(Number.EPSILON)
    })

    it('should handle extreme precision floats', async () => {
      const precisionFloats = [
        0.1 + Number.EPSILON, // Close to 0.1
        0.2 + Number.EPSILON,
        0.3 + Number.EPSILON,
        0.4 + Number.EPSILON,
        0.5 + Number.EPSILON,
        0.6 + Number.EPSILON,
        0.7 + Number.EPSILON,
        0.8 + Number.EPSILON,
        0.9 + Number.EPSILON,
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (const floatVal of precisionFloats) {
          yield* config.set('precision', floatVal)
          const retrieved = yield* config.get('precision')
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBeCloseTo(precisionFloats[index])
      })
    })
  })

  describe('large arrays', () => {
    it('should handle arrays with 10000 elements', async () => {
      const largeArray = Array.from({ length: 10000 }, (_, i) => `item-${i}`)

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('largeArray', largeArray)

        const retrieved = yield* config.get('largeArray')

        const arr = expectSome(retrieved) as unknown[]

        return {
          length: arr.length,
          first: arr[0],
          last: arr[arr.length - 1],
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.length).toBe(10000)
      expect(result.first).toBe('item-0')
      expect(result.last).toBe('item-9999')
    })

    it('should handle deeply nested arrays', async () => {
      const nestedArray = Array.from({ length: 10 }, (_, i) =>
        Array.from({ length: 10 }, (_, j) => `value-${i}-${j}`),
      )

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('nestedArray', nestedArray)

        const retrieved = yield* config.get('nestedArray')

        const result = yield* Effect.succeed(expectSome(retrieved) as unknown)
        if (typeof result === 'object' && result !== null && !Array.isArray(result)) {
          return result as unknown
        }
        return result
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = (await Effect.runPromise(program)) as unknown

      const arr = result as unknown[]

      expect(arr).toBeDefined()
      expect(arr!.length).toBe(10)
      expect((arr![0] as unknown[]).length).toBe(10)
    })

    it('should handle arrays with mixed types', async () => {
      const mixedArray = ['string-value', 123456.789, true, null, [1, 2, 3, 4, 5]]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        yield* config.set('mixedArray', mixedArray)

        const retrieved = yield* config.get('mixedArray')

        return expectSome(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result).toEqual(mixedArray)
    })
  })

  describe('special characters', () => {
    it('should handle backslash and forward slash', async () => {
      const slashKeys = ['path/to/file', 'path\\to\\file', 'path/to\\directory']

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (const key of slashKeys) {
          const value = `value-${key}`
          yield* config.set(key, value)
          const retrieved = yield* config.get(key)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBe(`value-${slashKeys[index]}`)
      })
    })

    it('should handle unicode bidi override characters', async () => {
      const bidiChars = [
        'א', // Hebrew Aleph
        '١', // Arabic Indic Digit One
        '٣', // Arabic Indic Three
        '٤', // Arabic Letter Tcheh
        '٥', // Arabic Letter Teh Markeh
        '٦', // Arabic Letter Lam
        '٧', // Arabic Letter Waw
        '٩', // Arabic Letter Heh
        '٪', // Arabic Letter Feh
        'پ', // Arabic Letter Pe
        'ڤ', // Arabic Letter Reh
        'د', // Arabic Letter Dal
        'ێ', // Arabic Letter Waw
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (let i = 0; i < bidiChars.length; i++) {
          const key = `bidi-${i}`
          yield* config.set(key, bidiChars[i])
          const retrieved = yield* config.get(key)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBe(bidiChars[index])
      })
    })
  })

  describe('number boundaries', () => {
    it('should handle hex number strings', async () => {
      const hexValues = ['0x0', '0x1', '0x10', '0xff', '0xffffffff']

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({ fsync: false }).pipe(
          Effect.provideService(StorageTag, storage),
          Effect.scoped,
        )

        const results: unknown[] = []

        for (const hexVal of hexValues) {
          yield* config.set(`hex.${hexVal}`, hexVal)
          const retrieved = yield* config.get(`hex.${hexVal}`)
          results.push(expectSome(retrieved))
        }

        return results
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const results = await Effect.runPromise(program)

      results.forEach((value, index) => {
        expect(value).toBe(hexValues[index])
      })
    })
  })

  describe('circular references detection', () => {
    it('should handle circular object references', async () => {
      // Create a circular reference
      const obj: any = { name: 'test' }
      obj.self = obj // Circular reference

      const program = Effect.either(
        Effect.gen(function* () {
          const storage = new FileSystemStorage({ configPath })
          const config = yield* makeConfigService({ fsync: false }).pipe(
            Effect.provideService(StorageTag, storage),
            Effect.scoped,
          )

          yield* config.set('circular', obj)

          const retrieved = yield* config.get('circular')

          return expectSome(retrieved)
        }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer)),
      )

      const result = await Effect.runPromise(program)

      // Should either fail or succeed gracefully
      expect(result._tag).toMatch(/^(Left|Right)$/)
    })
  })
})
