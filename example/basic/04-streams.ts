/**
 * Basic Usage Example 4: Stream API
 *
 * Shows how to use Stream API to handle configuration change streams
 *
 * Note: This example uses MemoryStorage, data will not be persisted to file.
 * In actual projects, use FileSystemStorage for persistent storage.
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import * as Effect from 'effect/Effect'
import * as Stream from 'effect/Stream'
import * as Fiber from 'effect/Fiber'

// Create in-memory storage instance
const storage = new MemoryStorage()

// Create and run configuration program
Effect.runPromise(
  makeConfigService({
    defaults: {
      counter: 0,
      theme: 'light',
    },
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Basic Example 4: Stream API ===\n')

      // Example 1: Listen to single key changes Stream
      console.log('1. Listen to single key change stream (theme)...')
      const themeStream = config.onChangeStream('theme')

      const themeProgram = Stream.runForEach(themeStream, (event) =>
        console.log(
          `[Stream] theme changed: "${event.oldValue}" → "${event.newValue}"`,
        ),
      )

      // Run stream listener in background
      const themeFiber = yield* Effect.fork(themeProgram)

      // Trigger some changes
      console.log('Trigger changes...')
      yield* config.set('theme', 'dark')
      yield* Effect.sleep('200 millis')
      yield* config.set('theme', 'light')
      yield* Effect.sleep('200 millis')

      // Example 2: Listen to all keys change Stream
      console.log('\n2. Listen to all keys change stream...')
      const allStream = config.onAnyChangeStream()

      const allProgram = Stream.runForEach(allStream, (event) =>
        console.log(
          `[Stream] Configuration changed: ${event.key} = "${event.oldValue}" → "${event.newValue}"`,
        ),
      )

      const allFiber = yield* Effect.fork(allProgram)

      // Trigger more changes
      console.log('Trigger changes...')
      yield* config.set('counter', 1)
      yield* Effect.sleep('200 millis')
      yield* config.set('counter', 2)
      yield* Effect.sleep('200 millis')
      yield* config.set('counter', 10)
      yield* Effect.sleep('200 millis')
      yield* config.set('theme', 'dim')
      yield* Effect.sleep('200 millis')

      // Example 3: Use Stream operations (take first 3 events)
      console.log('\n3. Use Stream operations (take first 3 events)...')
      const limitedStream = Stream.take(allStream, 3)

      const limitedProgram = Stream.runForEach(limitedStream, (event) =>
        console.log(`[Limited Stream] ${event.key}: ${event.newValue}`),
      )

      console.log('Trigger changes (only showing first 3)...')
      yield* limitedProgram
      yield* config.set('counter', 20)
      yield* Effect.sleep('100 millis')
      yield* config.set('counter', 30) // This won't be shown
      yield* Effect.sleep('100 millis')
      yield* config.set('counter', 40) // This won't be shown

      // Cleanup
      console.log('\n4. Cleanup...')
      yield* Fiber.join(themeFiber)
      yield* Fiber.join(allFiber)
      console.log('✓ All fibers completed\n')
    })),
  )
