/**
 * Advanced Usage Example 6: Storage Abstraction Layer
 *
 * Shows how to use storage abstraction layer
 *
 * Note: This example mainly demonstrates MemoryStorage usage.
 * In actual projects, FileSystemStorage will persist configuration to file system.
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import * as Effect from 'effect/Effect'

// Example 1: Basic in-memory storage
const storage1 = new MemoryStorage()

const basicStorage = makeConfigService({
  defaults: {
    theme: 'dark',
    language: 'zh-CN',
  },
}).pipe(
  Effect.provideService(StorageTag, storage1),
  Effect.scoped,
  Effect.flatMap((config) =>
    Effect.gen(function* () {
      console.log('=== Advanced Example 6a: Basic In-Memory Storage ===\n')

      console.log('1. Set configuration...')
      yield* config.set('theme', 'light')
      yield* config.set('language', 'en-US')
      console.log('✓ Configuration saved to memory storage\n')

      const theme = yield* config.get('theme')
      console.log(`2. Read configuration: theme = ${theme.value}\n`)

      console.log('Note: In actual projects, using FileSystemStorage will persist to file system\n')
    }),
)

// Example 2: In-memory storage with initial configuration
const storage2 = new MemoryStorage()

const storageWithInitialConfig = makeConfigService({
  defaults: {
    theme: 'light',
    fontSize: 14,
    notifications: true,
  },
}).pipe(
  Effect.provideService(StorageTag, storage2),
  Effect.scoped,
  Effect.flatMap((config) =>
    Effect.gen(function* () {
      console.log('=== Advanced Example 6b: In-Memory Storage with Initial Configuration ===\n')

      console.log('1. Read initial configuration (from memory)...')
      const theme = yield* config.get('theme')
      const fontSize = yield* config.get('fontSize')
      console.log(`theme: ${theme.value}`)
      console.log(`fontSize: ${fontSize.value}\n`)

      console.log('2. Modify configuration...')
      yield* config.set('theme', 'dark')
      yield* config.set('fontSize', 16)
      console.log('✓ Memory configuration updated\n')

      const newTheme = yield* config.get('theme')
      console.log(`3. Read new configuration: theme = ${newTheme.value}\n`)

      console.log('Note: In-memory storage does not persist to files')
      console.log('Suitable for testing and temporary data\n')
    }),
)

// Example 3: Direct use of storage abstraction layer
const directStorageUsage = Effect.gen(function* () {
  console.log('=== Advanced Example 6c: Direct Use of Storage Layer ===\n')

  const storage = yield* StorageTag

  console.log('1. Direct load configuration...')
  const config = yield* storage.load({}, undefined, {
    theme: 'dark',
    language: 'zh-CN',
  })
  console.log('✓ Configuration loaded')
  console.log(JSON.stringify(config, null, 2))
  console.log('')

  console.log('2. Direct save configuration...')
  yield* storage.save({
    theme: 'light',
    language: 'en-US',
    timestamp: Date.now(),
  })
  console.log('✓ Configuration saved\n')

  console.log('3. Load again...')
  const config2 = yield* storage.load({})
  console.log('✓ Configuration loaded')
  console.log(JSON.stringify(config2, null, 2))
  console.log('')
}).pipe(Effect.provideService(StorageTag, storage3))

// Example 4: Multiple config services using different storages
const storage4a = new MemoryStorage()
const storage4b = new MemoryStorage()

const multipleStorages = Effect.gen(function* () {
  console.log('=== Advanced Example 6d: Multiple Config Services Using Different Storages ===\n')

  // Configuration 1: Use first storage
  const config1 = yield* makeConfigService({
    defaults: { name: 'App1', storage: 'memory1' },
  })

  console.log('1. App1 (first storage)...')
  yield* config1.set('version', '1.0.0')
  const name1 = yield* config1.get('name')
  console.log(`   ${name1.value}: v1.0.0\n`)

  // Configuration 2: Use second storage
  const config2 = yield* makeConfigService({
    defaults: { name: 'App2', storage: 'memory2' },
  })

  console.log('2. App2 (second storage)...')
  yield* config2.set('version', '2.0.0')
  const name2 = yield* config2.get('name')
  console.log(`   ${name2.value}: v2.0.0\n`)

  console.log('Note: Can use different storage backends in different Effects\n')
}).pipe(
  // First provide storage4a for config1
  Effect.provideService(StorageTag, storage4a),
  // Then use a nested scope for config2 with storage4b
  Effect.flatMap(() =>
    Effect.gen(function* () {
      const config2 = yield* makeConfigService({
        defaults: { name: 'App2', storage: 'memory2' },
      })

      yield* config2.set('version', '2.0.0')
      const name2 = yield* config2.get('name')
      console.log(`   ${name2.value}: v2.0.0\n`)
      console.log('Note: Can use different storage backends in different Effects\n')
    }).pipe(Effect.provideService(StorageTag, storage4b)),
  )
