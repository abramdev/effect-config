/**
 * Unit Tests: ConfigService
 *
 * Unit tests for ConfigService core functionality:
 * - makeConfigService creation
 * - get/set/delete/clear/has/reload/save operations
 * - onChange/onAnyChange callback registration
 * - onChangeStream/onAnyChangeStream subscriptions
 * - Event notification mechanism
 * - Debounced save logic
 * - Auto save toggle
 */

import { describe, it, expect } from 'vitest'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Stream from 'effect/Stream'
import * as Queue from 'effect/Queue'
import * as Chunk from 'effect/Chunk'
import * as Fiber from 'effect/Fiber'

import { makeConfigService } from '../src/service'
import { StorageTag } from '../src/types'
import type { Storage } from '../src/types'

/** Helper to unwrap Option values */
const unwrapOption = <T>(option: Option.Option<T>): T | undefined =>
  Option.match(option, {
    onNone: () => undefined,
    onSome: (value) => value,
  })

/** Create a mock storage with state tracking */
const createMockStorage = <T extends Record<string, unknown>>(
  initialState: T = {} as T,
): {
  storage: Storage<T>
  getState: () => T
  getSaveCount: () => number
  getLoadCount: () => number
} => {
  let state = { ...initialState }
  let saveCount = 0
  let loadCount = 0

  const storage: Storage<T> = {
    load: (defaults) =>
      Effect.sync(() => {
        loadCount++
        return { ...defaults, ...state } as T
      }),
    save: (config) =>
      Effect.sync(() => {
        saveCount++
        state = { ...config }
      }),
    watch: () => Stream.empty,
  }

  return {
    storage,
    getState: () => state,
    getSaveCount: () => saveCount,
    getLoadCount: () => loadCount,
  }
}

describe('ConfigService', () => {
  describe('makeConfigService creation', () => {
    it('should create a service instance', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({ defaults: { key: 'value' } }).pipe(
            Effect.provideService(StorageTag, storage),
          ),
        ),
      )

      expect(service).toBeDefined()
      expect(service.get).toBeInstanceOf(Function)
      expect(service.set).toBeInstanceOf(Function)
      expect(service.delete).toBeInstanceOf(Function)
      expect(service.clear).toBeInstanceOf(Function)
      expect(service.has).toBeInstanceOf(Function)
      expect(service.save).toBeInstanceOf(Function)
      expect(service.reload).toBeInstanceOf(Function)
    })

    it('should initialize with defaults when storage is empty', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: { theme: 'light', fontSize: 14 },
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const theme = await Effect.runPromise(service.get('theme'))
      const fontSize = await Effect.runPromise(service.get('fontSize'))

      expect(unwrapOption(theme)).toBe('light')
      expect(unwrapOption(fontSize)).toBe(14)
    })

    it('should merge storage values with defaults', async () => {
      const { storage } = createMockStorage({ theme: 'dark' } as any)

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: { theme: 'light', fontSize: 14 },
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const theme = await Effect.runPromise(service.get('theme'))
      const fontSize = await Effect.runPromise(service.get('fontSize'))

      expect(unwrapOption(theme)).toBe('dark') // storage overrides
      expect(unwrapOption(fontSize)).toBe(14) // default used
    })
  })

  describe('get operation', () => {
    it('should return Some when key exists', async () => {
      const { storage } = createMockStorage({ key: 'value' } as any)

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({ defaults: {} }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const result = await Effect.runPromise(service.get('key'))

      expect(Option.isSome(result)).toBe(true)
      expect(Option.getOrThrow(result)).toBe('value')
    })

    it('should return None when key does not exist', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({ defaults: {} }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const result = await Effect.runPromise(service.get('missing'))

      expect(Option.isNone(result)).toBe(true)
    })
  })

  describe('set operation', () => {
    it('should set a single key-value pair', async () => {
      const { storage, getState } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.set('key', 'value'))
      await Effect.runPromise(service.set('number', 42))
      await Effect.runPromise(service.set('boolean', true))

      const result1 = await Effect.runPromise(service.get('key'))
      const result2 = await Effect.runPromise(service.get('number'))
      const result3 = await Effect.runPromise(service.get('boolean'))

      expect(unwrapOption(result1)).toBe('value')
      expect(unwrapOption(result2)).toBe(42)
      expect(unwrapOption(result3)).toBe(true)
    })

    it('should set multiple key-value pairs', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(
        service.set({
          key1: 'value1',
          key2: 'value2',
          key3: 'value3',
        }),
      )

      const result1 = await Effect.runPromise(service.get('key1'))
      const result2 = await Effect.runPromise(service.get('key2'))
      const result3 = await Effect.runPromise(service.get('key3'))

      expect(unwrapOption(result1)).toBe('value1')
      expect(unwrapOption(result2)).toBe('value2')
      expect(unwrapOption(result3)).toBe('value3')
    })

    it('should fail when setting nested object value', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const result = await Effect.runPromise(
        Effect.either(service.set('key', { nested: 'object' } as any)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left._tag).toBe('ConfigValidationError')
      }
    })

    it('should fail when setting undefined value', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const result = await Effect.runPromise(Effect.either(service.set('key', undefined)))

      expect(result._tag).toBe('Left')
    })
  })

  describe('delete operation', () => {
    it('should delete an existing key', async () => {
      const { storage } = createMockStorage({ key: 'value' } as any)

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.delete('key'))

      const result = await Effect.runPromise(service.has('key'))
      expect(result).toBe(false)
    })

    it('should handle deleting non-existent key', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.delete('nonexistent'))

      const result = await Effect.runPromise(service.has('nonexistent'))
      expect(result).toBe(false)
    })
  })

  describe('clear operation', () => {
    it('should reset to defaults', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: { theme: 'light', fontSize: 14 },
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.set('theme', 'dark'))
      await Effect.runPromise(service.set('customKey', 'customValue'))

      await Effect.runPromise(service.clear())

      const theme = await Effect.runPromise(service.get('theme'))
      const customKey = await Effect.runPromise(service.get('customKey'))

      expect(unwrapOption(theme)).toBe('light') // back to default
      expect(unwrapOption(customKey)).toBeUndefined() // removed
    })
  })

  describe('has operation', () => {
    it('should return true for existing keys', async () => {
      const { storage } = createMockStorage({ key: 'value' } as any)

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({ defaults: {} }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const result = await Effect.runPromise(service.has('key'))
      expect(result).toBe(true)
    })

    it('should return false for non-existent keys', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({ defaults: {} }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const result = await Effect.runPromise(service.has('missing'))
      expect(result).toBe(false)
    })
  })

  describe('save operation', () => {
    it('should trigger save to storage', async () => {
      const { storage, getSaveCount } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.set('key', 'value'))
      expect(getSaveCount()).toBe(0)

      await Effect.runPromise(service.save())
      expect(getSaveCount()).toBe(1)
    })
  })

  describe('reload operation', () => {
    it('should reload from storage', async () => {
      let storageState = { key: 'initial' }
      const storage: Storage<any> = {
        load: () => Effect.sync(() => storageState),
        save: () => Effect.sync(() => {}),
        watch: () => Stream.empty,
      }

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const before = await Effect.runPromise(service.get('key'))
      expect(unwrapOption(before)).toBe('initial')

      // Simulate external storage change
      storageState = { key: 'updated' }

      await Effect.runPromise(service.reload())

      const after = await Effect.runPromise(service.get('key'))
      expect(unwrapOption(after)).toBe('updated')
    })
  })

  describe('onChange callback', () => {
    it('should register and notify onChange callbacks', async () => {
      const { storage } = createMockStorage()
      const events: Array<{ newValue: unknown; oldValue: unknown }> = []

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(
        service.onChange('key', (newValue, oldValue) => {
          events.push({ newValue, oldValue })
        }),
      )

      await Effect.runPromise(service.set('key', 'value1'))
      await Effect.runPromise(service.set('key', 'value2'))

      expect(events).toEqual([
        { newValue: 'value1', oldValue: undefined },
        { newValue: 'value2', oldValue: 'value1' },
      ])
    })

    it('should support multiple onChange callbacks for same key', async () => {
      const { storage } = createMockStorage()
      const events1: string[] = []
      const events2: string[] = []

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.onChange('key', (v) => events1.push(`l1:${String(v)}`)))
      await Effect.runPromise(service.onChange('key', (v) => events2.push(`l2:${String(v)}`)))

      await Effect.runPromise(service.set('key', 'value'))

      expect(events1).toEqual(['l1:value'])
      expect(events2).toEqual(['l2:value'])
    })

    it('should unsubscribe onChange callback', async () => {
      const { storage } = createMockStorage()
      const events: string[] = []

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const unsubscribe = await Effect.runPromise(
        service.onChange('key', (v) => events.push(String(v))),
      )

      await Effect.runPromise(service.set('key', 'value1'))
      await Effect.runPromise(unsubscribe)
      await Effect.runPromise(service.set('key', 'value2'))

      expect(events).toEqual(['value1'])
    })
  })

  describe('onAnyChange callback', () => {
    it('should notify onAnyChange callbacks for all changes', async () => {
      const { storage } = createMockStorage()
      const events: Array<{ key: string; newValue: unknown }> = []

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(
        service.onAnyChange((event) => {
          events.push({ key: event.key, newValue: event.newValue })
        }),
      )

      await Effect.runPromise(service.set('key1', 'value1'))
      await Effect.runPromise(service.set('key2', 'value2'))

      expect(events).toEqual([
        { key: 'key1', newValue: 'value1' },
        { key: 'key2', newValue: 'value2' },
      ])
    })

    it('should support multiple onAnyChange callbacks', async () => {
      const { storage } = createMockStorage()
      const events1: number = 0
      const events2: number = 0

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      // Note: Using a different approach since we can't modify external vars in callbacks
      const queue1 = await Effect.runPromise(Queue.bounded<number>(10))
      const queue2 = await Effect.runPromise(Queue.bounded<number>(10))

      await Effect.runPromise(service.onAnyChange(() => Queue.offer(queue1, 1)))
      await Effect.runPromise(service.onAnyChange(() => Queue.offer(queue2, 1)))

      await Effect.runPromise(service.set('key', 'value'))

      const count1 = Chunk.size(await Effect.runPromise(Queue.takeAll(queue1)))
      const count2 = Chunk.size(await Effect.runPromise(Queue.takeAll(queue2)))

      expect(count1).toBe(1)
      expect(count2).toBe(1)
    })
  })

  describe('onChangeStream', () => {
    it('should create a stream for specific key changes', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const program = Effect.gen(function* () {
        const stream = service.onChangeStream('key')

        // Run stream in forked fiber
        const fiber = yield* Effect.fork(
          stream.pipe(
            Stream.take(2),
            Stream.runForEach((event) => Effect.log(`Key changed: ${String(event.newValue)}`)),
          ),
        )

        // Give fiber time to start
        yield* Effect.sleep('50 millis')

        // Make changes
        yield* service.set('key', 'value1')
        yield* service.set('key', 'value2')
        yield* service.set('key', 'value3')

        // Wait for fiber to complete
        yield* Fiber.join(fiber)
      }).pipe(Effect.scoped)

      await Effect.runPromise(program)

      // Stream should complete without error
      expect(true).toBe(true)
    })
  })

  describe('onAnyChangeStream', () => {
    it('should create a stream for all changes', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const program = Effect.gen(function* () {
        const stream = service.onAnyChangeStream()

        const fiber = yield* Effect.fork(
          stream.pipe(
            Stream.take(3),
            Stream.runForEach((event) => Effect.log(`Change: ${event.key}`)),
          ),
        )

        yield* Effect.sleep('50 millis')

        yield* service.set('key1', 'value1')
        yield* service.set('key2', 'value2')
        yield* service.set('key3', 'value3')

        yield* Fiber.join(fiber)
      }).pipe(Effect.scoped)

      await Effect.runPromise(program)

      expect(true).toBe(true)
    })
  })

  describe('autoSave option', () => {
    it('should not auto-save when autoSave is false', async () => {
      const { storage, getSaveCount } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.set('key', 'value'))
      await Effect.runPromise(service.set('key2', 'value2'))

      expect(getSaveCount()).toBe(0)
    })

    it('should auto-save when autoSave is true', async () => {
      const { storage, getSaveCount } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: true,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.set('key', 'value'))

      expect(getSaveCount()).toBe(1)
    })

    it('should not auto-save on delete when autoSave is false', async () => {
      const { storage, getSaveCount } = createMockStorage({ key: 'value' } as any)

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.delete('key'))

      expect(getSaveCount()).toBe(0)
    })

    it('should not auto-save on clear when autoSave is false', async () => {
      const { storage, getSaveCount } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: { theme: 'light' },
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(service.set('key', 'value'))
      await Effect.runPromise(service.clear())

      expect(getSaveCount()).toBe(0)
    })
  })

  describe('debounceMs option', () => {
    it('should debounce save operations', async () => {
      const { storage, getSaveCount } = createMockStorage()

      const service = Effect.scoped(
        makeConfigService({
          defaults: {},
          autoSave: true,
          debounceMs: 50,
        }).pipe(Effect.provideService(StorageTag, storage)),
      )

      const test = Effect.gen(function* () {
        const config = yield* service

        yield* config.set('key', 'value1')

        // Not yet saved
        expect(getSaveCount()).toBe(0)

        yield* Effect.sleep('100 millis')

        // Saved after debounce
        expect(getSaveCount()).toBe(1)
      })

      await Effect.runPromise(test)
    })

    it('should reset debounce timer on new writes', async () => {
      const { storage, getSaveCount } = createMockStorage()

      const service = Effect.scoped(
        makeConfigService({
          defaults: {},
          autoSave: true,
          debounceMs: 100,
        }).pipe(Effect.provideService(StorageTag, storage)),
      )

      const test = Effect.gen(function* () {
        const config = yield* service

        yield* config.set('key', 'value1')
        yield* Effect.sleep('50 millis')

        expect(getSaveCount()).toBe(0)

        yield* config.set('key', 'value2')
        yield* Effect.sleep('50 millis')

        // Still not saved because timer was reset
        expect(getSaveCount()).toBe(0)

        yield* Effect.sleep('100 millis')

        // Now saved
        expect(getSaveCount()).toBe(1)
      })

      await Effect.runPromise(test)
    })
  })

  describe('event notifications', () => {
    it('should send events with correct old and new values', async () => {
      const { storage } = createMockStorage()
      const events: Array<{ key: string; newValue: unknown; oldValue: unknown }> = []

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      await Effect.runPromise(
        service.onAnyChange((event) => {
          events.push({
            key: event.key,
            newValue: event.newValue,
            oldValue: event.oldValue,
          })
        }),
      )

      await Effect.runPromise(service.set('key', 'value1'))
      await Effect.runPromise(service.set('key', 'value2'))
      await Effect.runPromise(service.delete('key'))

      expect(events).toEqual([
        { key: 'key', newValue: 'value1', oldValue: undefined },
        { key: 'key', newValue: 'value2', oldValue: 'value1' },
        { key: 'key', newValue: undefined, oldValue: 'value2' },
      ])
    })

    it('should include current config in event', async () => {
      const { storage } = createMockStorage()

      const service = await Effect.runPromise(
        Effect.scoped(
          makeConfigService({
            defaults: {},
            autoSave: false,
          }).pipe(Effect.provideService(StorageTag, storage)),
        ),
      )

      const lastEvent = await Effect.runPromise(
        Effect.gen(function* () {
          const queue = yield* Queue.bounded<any>(10)

          yield* service.onAnyChange((event) => Queue.offer(queue, event))

          yield* service.set('key1', 'value1')
          yield* service.set('key2', 'value2')

          const allEvents = yield* Queue.takeAll(queue)
          const events = Chunk.toReadonlyArray(allEvents)
          return events[events.length - 1]
        }).pipe(Effect.provideService(StorageTag, storage)),
      )

      expect(lastEvent.config).toBeDefined()
      expect(lastEvent.config.key2).toBe('value2')
    })
  })
})
