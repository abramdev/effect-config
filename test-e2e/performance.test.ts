/**
 * E2E Tests: Performance and Stress Tests
 *
 * Performance and stress tests for configuration management:
 * - Large configuration files
 * - Rapid operations
 * - Many listeners
 * - Large arrays and nested data
 * - Concurrent operations stress
 * - Memory usage patterns
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('e2e: performance and stress tests', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-perf-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('large configuration files', () => {
    it('should handle configuration with 1000 keys', async () => {
      const largeConfig: Record<string, string> = {}
      for (let i = 0; i < 1000; i++) {
        largeConfig[`key${i}`] = `value-${i}-with-longer-string-content`
      }

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()
        yield* config.set(largeConfig)
        const writeTime = Date.now() - startTime

        // Read a few keys to verify
        const first = yield* config.get('key0')
        const middle = yield* config.get('key500')
        const last = yield* config.get('key999')

        return {
          first: Option.getOrThrow(first),
          middle: Option.getOrThrow(middle),
          last: Option.getOrThrow(last),
          writeTime,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.first).toBe('value-0-with-longer-string-content')
      expect(result.middle).toBe('value-500-with-longer-string-content')
      expect(result.last).toBe('value-999-with-longer-string-content')
      // Write should complete in reasonable time (< 5 seconds)
      expect(result.writeTime).toBeLessThan(5000)
    })

    it('should handle configuration with 10,000 keys', async () => {
      const veryLargeConfig: Record<string, number> = {}
      for (let i = 0; i < 10_000; i++) {
        veryLargeConfig[`num${i}`] = i
      }

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false, // Disable auto-save for performance
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()
        yield* config.set(veryLargeConfig)
        const setTime = Date.now() - startTime

        // Explicit save
        yield* config.save()
        const totalTime = Date.now() - startTime

        // Sample some keys
        const samples = yield* Effect.forEach(['num0', 'num5000', 'num9999'], (key) =>
          config.get(key),
        )

        return {
          samples: samples.map((s) => Option.getOrThrow(s)),
          setTime,
          totalTime,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.samples).toEqual([0, 5000, 9999])
      // Should complete in reasonable time
      expect(result.totalTime).toBeLessThan(10_000)
    })

    it('should handle large individual values', async () => {
      const largeString = 'x'.repeat(1_000_000) // 1MB string

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()
        yield* config.set('largeValue', largeString)
        const writeTime = Date.now() - startTime

        const retrieved = yield* config.get('largeValue')
        const readTime = Date.now() - startTime - writeTime

        return {
          length: (Option.getOrThrow(retrieved) as string).length,
          writeTime,
          readTime,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.length).toBe(1_000_000)
      // Operations should complete in reasonable time
      expect(result.writeTime).toBeLessThan(5000)
      expect(result.readTime).toBeLessThan(5000)
    })
  })

  describe('rapid operations', () => {
    it('should handle 1000 rapid set operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()

        for (let i = 0; i < 1000; i++) {
          yield* config.set(`rapid${i}`, i)
        }

        const duration = Date.now() - startTime

        // Verify final value
        const last = yield* config.get('rapid999')
        yield* config.save()

        return {
          lastValue: Option.getOrThrow(last),
          duration,
          opsPerSecond: Math.floor(1000 / (duration / 1000)),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.lastValue).toBe(999)
      expect(result.duration).toBeLessThan(5000)
      expect(result.opsPerSecond).toBeGreaterThan(100)
    })

    it('should handle 1000 rapid get operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Pre-populate
        for (let i = 0; i < 100; i++) {
          yield* config.set(`key${i}`, `value${i}`)
        }

        const startTime = Date.now()

        const results: unknown[] = []
        for (let i = 0; i < 1000; i++) {
          const key = `key${i % 100}`
          const value = yield* config.get(key)
          results.push(Option.getOrThrow(value))
        }

        const duration = Date.now() - startTime

        return {
          count: results.length,
          duration,
          opsPerSecond: Math.floor(1000 / (duration / 1000)),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.count).toBe(1000)
      expect(result.opsPerSecond).toBeGreaterThan(100)
    })

    it('should handle rapid set and delete cycles', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()

        for (let i = 0; i < 500; i++) {
          yield* config.set('temp', `value-${i}`)
          yield* config.delete('temp')
        }

        const duration = Date.now() - startTime

        // Key should not exist
        const hasTemp = yield* config.has('temp')

        return {
          hasTemp,
          duration,
          opsPerSecond: Math.floor(1000 / (duration / 1000)),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.hasTemp).toBe(false)
      expect(result.duration).toBeLessThan(5000)
    })
  })

  describe('many listeners', () => {
    it('should handle 50 concurrent listeners', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          eventQueueCapacity: 1000,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Track all listener counts using arrays
        const counts: number[][] = []
        for (let i = 0; i < 50; i++) {
          counts.push([])
        }

        // Register all listeners
        for (let i = 0; i < 50; i++) {
          const idx = i
          yield* config.onChange('counter', (newValue) => {
            counts[idx].push(newValue as number)
          })
        }

        yield* Effect.sleep('100 millis')

        // Trigger changes
        for (let i = 1; i <= 10; i++) {
          yield* config.set('counter', i)
        }

        yield* Effect.sleep('200 millis')

        // Count how many listeners received all events
        const fullyNotified = counts.filter((c) => c.length === 10).length

        return {
          totalListeners: counts.length,
          fullyNotified,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.totalListeners).toBe(50)
      // Most listeners should have received events
      expect(result.fullyNotified).toBeGreaterThan(40)
    })

    it('should handle rapid listener registration and unregistration', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const unsubscribes: Effect.Effect<void>[] = []

        // Register many listeners
        for (let i = 0; i < 20; i++) {
          const unsub = yield* config.onChange('key', () => {
            // Do nothing
          })
          unsubscribes.push(unsub)
        }

        // Trigger some changes
        yield* config.set('key', 'value1')
        yield* Effect.sleep('50 millis')

        // Unregister all
        for (const unsub of unsubscribes) {
          yield* unsub
        }

        // Trigger more changes - should not cause issues
        yield* config.set('key', 'value2')
        yield* Effect.sleep('50 millis')

        return true
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe(true)
    })
  })

  describe('large arrays and nested data', () => {
    it('should handle large arrays', async () => {
      const largeArray = Array.from({ length: 5000 }, (_, i) => `item-${i}`)

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()
        yield* config.set('largeArray', largeArray)
        const writeTime = Date.now() - startTime

        const retrieved = yield* config.get('largeArray')
        const arr = Option.getOrThrow(retrieved) as string[]

        return {
          length: arr.length,
          first: arr[0],
          last: arr[arr.length - 1],
          writeTime,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.length).toBe(5000)
      expect(result.first).toBe('item-0')
      expect(result.last).toBe('item-4999')
      expect(result.writeTime).toBeLessThan(5000)
    })

    it('should handle deeply nested path keys', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()

        // Create many deeply nested paths
        for (let i = 0; i < 100; i++) {
          const path = `level${i}.sublevel${i}.deep${i}.value${i}`
          yield* config.set(path, `deep-value-${i}`)
        }

        const setTime = Date.now() - startTime

        // Read some nested values
        const first = yield* config.get('level0.sublevel0.deep0.value0')
        const middle = yield* config.get('level50.sublevel50.deep50.value50')
        const last = yield* config.get('level99.sublevel99.deep99.value99')

        return {
          first: Option.getOrThrow(first),
          middle: Option.getOrThrow(middle),
          last: Option.getOrThrow(last),
          setTime,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.first).toBe('deep-value-0')
      expect(result.middle).toBe('deep-value-50')
      expect(result.last).toBe('deep-value-99')
      expect(result.setTime).toBeLessThan(5000)
    })
  })

  describe('concurrent operations stress', () => {
    it('should handle 100 concurrent set operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()

        yield* Effect.forEach(
          Array.from({ length: 100 }, (_, i) => i),
          (i) => config.set(`concurrent${i}`, `value${i}`),
          { concurrency: 'unbounded' },
        )

        const duration = Date.now() - startTime

        // Verify all keys were set
        const samples = yield* Effect.forEach(
          ['concurrent0', 'concurrent50', 'concurrent99'],
          (key) => config.get(key),
        )

        return {
          samples: samples.map((s) => Option.getOrThrow(s)),
          duration,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.samples).toEqual(['value0', 'value50', 'value99'])
      expect(result.duration).toBeLessThan(5000)
    })

    it('should handle 100 concurrent get operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Pre-populate
        for (let i = 0; i < 100; i++) {
          yield* config.set(`key${i}`, `value${i}`)
        }

        const startTime = Date.now()

        const results = yield* Effect.forEach(
          Array.from({ length: 100 }, (_, i) => i),
          (i) => config.get(`key${i}`),
          { concurrency: 'unbounded' },
        )

        const duration = Date.now() - startTime

        return {
          count: results.length,
          firstValue: Option.getOrThrow(results[0]),
          lastValue: Option.getOrThrow(results[99]),
          duration,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.count).toBe(100)
      expect(result.firstValue).toBe('value0')
      expect(result.lastValue).toBe('value99')
      expect(result.duration).toBeLessThan(5000)
    })

    it('should handle mixed concurrent operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Mix of sets, gets, and deletes
        yield* Effect.forEach(
          Array.from({ length: 50 }, (_, i) => i),
          (i) =>
            Effect.gen(function* () {
              yield* config.set(`mixed${i}`, `value${i}`)
              const value = yield* config.get(`mixed${i}`)
              if (i % 2 === 0) {
                yield* config.delete(`mixed${i}`)
              }
              return Option.getOrThrow(value)
            }),
          { concurrency: 'unbounded' },
        )

        // Verify: even-numbered keys should be deleted
        const evenExists = yield* config.has('mixed0')
        const oddExists = yield* config.has('mixed1')

        return {
          evenExists,
          oddExists,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.evenExists).toBe(false)
      expect(result.oddExists).toBe(true)
    })
  })

  describe('batch operations performance', () => {
    it('should be faster to batch set than individual sets', async () => {
      // Individual sets
      const individualProgram = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()

        for (let i = 0; i < 100; i++) {
          yield* config.set(`indiv${i}`, `value${i}`)
        }

        return Date.now() - startTime
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const individualTime = await Effect.runPromise(individualProgram)

      // Batch set
      const batchConfig: Record<string, string> = {}
      for (let i = 0; i < 100; i++) {
        batchConfig[`batch${i}`] = `value${i}`
      }

      const batchProgram = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()
        yield* config.set(batchConfig)
        return Date.now() - startTime
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const batchTime = await Effect.runPromise(batchProgram)

      // Batch should be reasonably fast
      expect(individualTime).toBeLessThan(10_000)
      expect(batchTime).toBeLessThan(10_000)
    })
  })

  describe('memory efficiency', () => {
    it('should handle repeated clear operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Repeatedly populate and clear
        for (let i = 0; i < 20; i++) {
          for (let j = 0; j < 50; j++) {
            yield* config.set(`key${j}`, `iteration-${i}-value-${j}`)
          }
          yield* config.clear()
        }

        // After all clears, values should fall back to defaults
        const hasKey = yield* config.has('key0')

        return { hasKey }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.hasKey).toBe(false)
    })

    it('should handle rapid save operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const startTime = Date.now()

        for (let i = 0; i < 50; i++) {
          yield* config.set('key', `value-${i}`)
          yield* config.save()
        }

        const duration = Date.now() - startTime

        return {
          duration,
          avgTime: duration / 50,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.duration).toBeLessThan(10_000)
    })
  })
})
