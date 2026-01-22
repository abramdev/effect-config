/**
 * Basic Usage Example 1: Simple Configuration Service
 *
 * Shows how to create a basic configuration service with read and write operations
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
  makeConfigService({}).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) =>
      Effect.gen(function* () {
        // Set configuration values
        yield* config.set('theme', 'dark')
        yield* config.set('language', 'en-US')
        yield* config.set('fontSize', 14)

        // Read configuration values
        const theme = yield* config.get('theme')
        const language = yield* config.get('language')
        const fontSize = yield* config.get('fontSize')

        console.log(`=== Example 1: Simple Configuration Service ===`)
        console.log(`1. Configuration set`)
        console.log(`theme: ${theme.value}`)
        console.log(`language: ${language.value}`)
        console.log(`fontSize: ${fontSize.value}`)

        // Check if configuration exists
        const hasTheme = yield* config.has('theme')
        const hasMissing = yield* config.has('missingKey')
        console.log(`\n2. Check configuration`)
        console.log(`has 'theme': ${hasTheme}`)
        console.log(`has 'missingKey': ${hasMissing}`)

        // Delete configuration
        yield* config.delete('fontSize')
        const hasFontSize = yield* config.has('fontSize')
        console.log(`\n3. After deletion`)
        console.log(`has 'fontSize': ${hasFontSize}`)

        // Clear all configuration
        yield* config.clear()
        const hasThemeAfterClear = yield* config.has('theme')
        console.log(`\n4. After clearing`)
        console.log(`has 'theme': ${hasThemeAfterClear}`)
      }),
    ),
  ),
)
