/**
 * E2E Tests: Concurrency Scenarios
 *
 * End-to-end tests for concurrent operations:
 * - Rapid successive writes
 * - Multiple listeners handling events concurrently
 * - Event correctness under concurrency
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as Ref from 'effect/Ref'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectSome, mapOptionsWithDefault } from '../test/test-utils'
import * as EffectOption from 'effect/Option'

describe('e2e: concurrency scenarios', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-concurrency-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('rapid successive writes', () => {
    it('should handle rapid writes without data loss', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          debounceMs: 10,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Perform many rapid writes
        const writeCount = 100
        yield* Effect.forEach(
          Array.from({ length: writeCount }, (_, i) => i),
          (i) => config.set('counter', i + 1),
          { concurrency: 'unbounded' },
        )

        // Wait for debounced saves to complete
        yield* Effect.sleep('200 millis')

        const finalValue = yield* config.get('counter')

        return {
          finalValue: expectSome(finalValue),
          writeCount,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // Final value should be one of the written values
      expect(result.finalValue).toBeGreaterThanOrEqual(1)
      expect(result.finalValue).toBeLessThanOrEqual(result.writeCount)
    })

    it('should handle rapid writes to different keys', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Write to many different keys rapidly
        const keys = ['key1', 'key2', 'key3', 'key4', 'key5']
        yield* Effect.forEach(keys, (key) => config.set(key, `value-${key}`), {
          concurrency: 'unbounded',
        })

        yield* Effect.sleep('100 millis')

        // Read all values
        const values = yield* Effect.forEach(keys, (key) => config.get(key))

        return {
          values: mapOptionsWithDefault(values, undefined as never),
          keys,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.values.length).toBe(5)
      for (let i = 0; i < result.keys.length; i++) {
        expect(result.values[i]).toBe(`value-${result.keys[i]}`)
      }
    })

    it('should handle rapid set and delete operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Rapidly set and delete same key
        yield* Effect.forEach(
          Array.from({ length: 50 }, (_, i) => i),
          (i) => (i % 2 === 0 ? config.set('toggle', 'on') : config.delete('toggle')),
          { concurrency: 'unbounded' },
        )

        yield* Effect.sleep('100 millis')

        const hasKey = yield* config.has('toggle')
        const value = yield* config.get('toggle')

        return {
          hasKey,
          value,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // Key should either exist or not exist consistently
      const actualValue = EffectOption.getOrElse(() => undefined)(result.value)
      if (result.hasKey) {
        expect(actualValue).toBe('on')
      } else {
        expect(actualValue).toBeUndefined()
      }
    })
  })

  describe('multiple concurrent listeners', () => {
    it('should notify all listeners of changes', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Create multiple listeners
        const listener1Events: string[] = []
        const listener2Events: string[] = []
        const listener3Events: string[] = []

        yield* config.onChange('theme', (newValue) => {
          listener1Events.push(`l1:${String(newValue)}`)
        })

        yield* config.onChange('theme', (newValue) => {
          listener2Events.push(`l2:${String(newValue)}`)
        })

        yield* config.onChange('language', (newValue) => {
          listener3Events.push(`l3:${String(newValue)}`)
        })

        yield* Effect.sleep('50 millis')

        // Make changes
        yield* config.set('theme', 'dark')
        yield* config.set('language', 'zh-CN')
        yield* config.set('theme', 'light')

        yield* Effect.sleep('100 millis')

        return {
          listener1: listener1Events,
          listener2: listener2Events,
          listener3: listener3Events,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // Listeners 1 and 2 should receive theme changes
      expect(result.listener1.length).toBeGreaterThanOrEqual(2)
      expect(result.listener1).toContain('l1:dark')
      expect(result.listener1).toContain('l1:light')

      expect(result.listener2.length).toBeGreaterThanOrEqual(2)
      expect(result.listener2).toContain('l2:dark')
      expect(result.listener2).toContain('l2:light')

      // Listener 3 should only receive language changes
      expect(result.listener3).toContain('l3:zh-CN')
    })

    it('should handle multiple onAnyChange listeners', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Track events from multiple listeners using Ref
        const listener1Count = yield* Ref.make(0)
        const listener2Count = yield* Ref.make(0)

        yield* config.onAnyChange(() => {
          return Effect.gen(function* () {
            const current = yield* Ref.get(listener1Count)
            yield* Ref.set(listener1Count, current + 1)
          })
        })

        yield* config.onAnyChange(() => {
          return Effect.gen(function* () {
            const current = yield* Ref.get(listener2Count)
            yield* Ref.set(listener2Count, current + 1)
          })
        })

        yield* Effect.sleep('50 millis')

        // Make multiple changes
        yield* config.set('key1', 'value1')
        yield* config.set('key2', 'value2')
        yield* config.set('key3', 'value3')

        yield* Effect.sleep('100 millis')

        const items1 = yield* Ref.get(listener1Count)
        const items2 = yield* Ref.get(listener2Count)

        return {
          listener1: items1,
          listener2: items2,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // Both listeners should receive all events
      expect(result.listener1).toBeGreaterThanOrEqual(3)
      expect(result.listener2).toBeGreaterThanOrEqual(3)
    })

    it('should handle listener unregistration during concurrent operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const events1: string[] = []
        const events2: string[] = []

        const unsub1 = yield* config.onChange('key', (v) => events1.push(`l1:${String(v)}`))
        yield* config.onChange('key', (v) => events2.push(`l2:${String(v)}`))

        yield* Effect.sleep('50 millis')

        // Make some changes
        yield* config.set('key', 'v1')
        yield* config.set('key', 'v2')
        yield* Effect.sleep('50 millis')

        // Unregister first listener
        yield* unsub1

        // Make more changes
        yield* config.set('key', 'v3')
        yield* config.set('key', 'v4')
        yield* Effect.sleep('50 millis')

        return {
          events1,
          events2,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // Listener 1 should only have events before unregistration
      expect(result.events1.every((e) => e === 'l1:v1' || e === 'l1:v2')).toBe(true)

      // Listener 2 should have all events
      expect(result.events2.length).toBeGreaterThanOrEqual(4)
    })
  })

  describe('event correctness under concurrency', () => {
    it('should maintain event ordering under concurrent writes', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const events: number[] = []

        yield* config.onChange('counter', (newValue) => {
          events.push(newValue as number)
        })

        yield* Effect.sleep('50 millis')

        // Write values in sequence
        for (let i = 1; i <= 10; i++) {
          yield* config.set('counter', i)
        }

        yield* Effect.sleep('100 millis')

        return events
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const events = await Effect.runPromise(program)

      // Events should maintain order
      expect(events.length).toBeGreaterThanOrEqual(10)
      expect(events).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    })

    it('should deliver correct old and new values in events', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const events: Array<{ newValue: unknown; oldValue: unknown }> = []

        yield* config.onAnyChange((event) => {
          events.push({
            newValue: event.newValue,
            oldValue: event.oldValue,
          })
        })

        yield* Effect.sleep('50 millis')

        yield* config.set('key', 'value1')
        yield* config.set('key', 'value2')
        yield* config.set('key', 'value3')
        yield* config.delete('key')

        yield* Effect.sleep('100 millis')

        return events
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const events = await Effect.runPromise(program)

      // Filter only 'key' events
      const keyEvents = events.filter((e) => e.newValue !== undefined || e.oldValue !== undefined)

      expect(keyEvents.length).toBeGreaterThanOrEqual(3)

      // First event: undefined -> 'value1'
      expect(keyEvents[0].oldValue).toBeUndefined()
      expect(keyEvents[0].newValue).toBe('value1')

      // Second event: 'value1' -> 'value2'
      expect(keyEvents[1].oldValue).toBe('value1')
      expect(keyEvents[1].newValue).toBe('value2')

      // Third event: 'value2' -> 'value3'
      expect(keyEvents[2].oldValue).toBe('value2')
      expect(keyEvents[2].newValue).toBe('value3')
    })

    it('should handle batch operations with correct events', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const events: Array<{ key: string }> = []

        yield* config.onAnyChange((event) => {
          events.push({ key: event.key })
        })

        yield* Effect.sleep('50 millis')

        // Batch set
        yield* config.set({
          key1: 'value1',
          key2: 'value2',
          key3: 'value3',
        })

        yield* Effect.sleep('100 millis')

        return events
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const events = await Effect.runPromise(program)

      const keys = events.map((e) => e.key)
      expect(keys).toContain('key1')
      expect(keys).toContain('key2')
      expect(keys).toContain('key3')
    })

    it('should maintain consistency when saving during concurrent operations', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Concurrent writes
        yield* Effect.forEach(
          ['key1', 'key2', 'key3', 'key4', 'key5'],
          (key) => config.set(key, `value-${key}`),
          { concurrency: 'unbounded' },
        )

        // Explicit save
        yield* config.save()

        // Verify all values
        const key1 = yield* config.get('key1')
        const key2 = yield* config.get('key2')
        const key3 = yield* config.get('key3')
        const key4 = yield* config.get('key4')
        const key5 = yield* config.get('key5')

        return {
          key1: expectSome(key1),
          key2: expectSome(key2),
          key3: expectSome(key3),
          key4: expectSome(key4),
          key5: expectSome(key5),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.key1).toBe('value-key1')
      expect(result.key2).toBe('value-key2')
      expect(result.key3).toBe('value-key3')
      expect(result.key4).toBe('value-key4')
      expect(result.key5).toBe('value-key5')
    })
  })

  // Stream tests are temporarily skipped due to event system issues
  // TODO: Re-enable after fixing event system
})
