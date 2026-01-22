/**
 * Basic Usage Example 2: Configuration Service with Options
 *
 * Shows how to use options like defaults, debounce, file watching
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
    // Default configuration values
    defaults: {
      theme: 'light',
      language: 'en-US',
      fontSize: 12,
      notifications: true,
    },

    // Debounce delay (milliseconds), reduces frequent I/O operations
    debounceMs: 1000,

    // Event queue capacity
    eventQueueCapacity: 1000,
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) =>
      Effect.gen(function* () {
        console.log('=== Example 2: Configuration Service with Options ===\n')

        console.log('1. Initialize configuration with defaults...')
        // On first load, if config file doesn't exist, defaults are used
        const theme = yield* config.get('theme')
        const language = yield* config.get('language')
        console.log(`theme (default): ${theme.value}`)
        console.log(`language (default): ${language.value}\n`)

        console.log('2. Modify configuration values (with debounce)...')
        yield* config.set('theme', 'dark')
        yield* config.set('language', 'en-US')

        // Wait for debounce to complete since debounceMs: 1000 is set
        yield* Effect.sleep('1 second')
        console.log('✓ Configuration saved (with debounce)\n')

        console.log('3. Read modified values...')
        const newTheme = yield* config.get('theme')
        const newLanguage = yield* config.get('language')
        console.log(`theme: ${newTheme.value}`)
        console.log(`language: ${newLanguage.value}\n`)

        console.log(
          'Note: This example uses in-memory storage, configuration will not be persisted to file',
        )
      }),
    ),
  ),
)
