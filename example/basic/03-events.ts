/**
 * Basic Usage Example 3: Event Listening
 *
 * Shows how to listen to configuration change events
 *
 * Note: This example uses MemoryStorage, data will not be persisted to file.
 * In actual projects, use FileSystemStorage for persistent storage.
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import * as Effect from 'effect/Effect'

// Create in-memory storage instance
const storage = new MemoryStorage()

// Create and run configuration program
Effect.runPromise(
  makeConfigService({
    defaults: {
      theme: 'light',
      language: 'en-US',
    },
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Basic Example 3: Event Listening ===\n')

      // 1. Listen to single key changes
      console.log('1. Listen to single key changes (theme)...')
      const unsubscribeTheme = yield* config.onChange(
        'theme',
        (newValue, oldValue) => {
          console.log(`[Event] theme changed from "${oldValue}" to "${newValue}"`)
        },
      )
      console.log('✓ Registered theme listener\n')

      // 2. Listen to all key changes
      console.log('2. Listen to all key changes...')
      const unsubscribeAll = yield* config.onAnyChange((event) => {
        console.log(
          `[Event] Configuration changed: ${event.key} = "${event.oldValue}" → "${event.newValue}"`,
        )
      })
      console.log('✓ Registered global listener\n')

      // 3. Trigger some changes
      console.log('3. Trigger configuration changes...')
      yield* config.set('theme', 'dark')

      yield* Effect.sleep('100 millis')
      yield* config.set('language', 'zh-CN')
      yield* Effect.sleep('100 millis')

      yield* config.set('theme', 'light')
      yield* Effect.sleep('100 millis')
    })),
  )
