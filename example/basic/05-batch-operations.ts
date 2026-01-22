/**
 * Basic Usage Example 5: Batch Operations
 *
 * Shows how to perform batch configuration operations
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
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Basic Example 5: Batch Operations ===\n')

      // 1. Batch set configuration
      console.log('1. Batch set configuration...')
      yield* config.set({
        'app.name': 'MyApp',
        'app.version': '1.0.0',
        'app.theme': 'dark',
        'user.name': 'Alice',
        'user.email': 'alice@example.com',
        'user.preferences.language': 'zh-CN',
        'user.preferences.fontSize': 14,
        'server.host': 'localhost',
        'server.port': 3000,
        'server.ssl': false,
      })
      console.log('✓ Batch set 9 configuration items\n')

      // 2. Read all set values
      console.log('2. Read configuration values...')
      const appName = yield* config.get('app.name')
      const appVersion = yield* config.get('app.version')
      const userName = yield* config.get('user.name')
      const serverPort = yield* config.get('server.port')

      console.log(`app.name: ${appName.value}`)
      console.log(`app.version: ${appVersion.value}`)
      console.log(`user.name: ${userName.value}`)
      console.log(`server.port: ${serverPort.value}\n`)

      // 3. Batch update nested configuration
      console.log('3. Batch update nested configuration...')
      yield* config.set({
        'user.preferences.fontSize': 16,
        'user.preferences.theme': 'light',
        'server.port': 8080,
        'server.ssl': true,
      })
      console.log('✓ Batch updated 4 configuration items\n')

      // 4. Verify batch update
      const newFontSize = yield* config.get('user.preferences.fontSize')
      const newServerPort = yield* config.get('server.port')
      console.log(`user.preferences.fontSize: ${newFontSize.value}`)
      console.log(`server.port: ${newServerPort.value}\n`)

      // 5. Use loop batch set
      console.log('4. Use loop batch set...')
      const items: Record<string, string | number | boolean> = {}
      for (let i = 0; i < 5; i++) {
        items[`item.${i}.name`] = `Item ${i}`
        items[`item.${i}.value`] = i * 10
      }
      yield* config.set(items)
      console.log(`✓ Batch set ${Object.keys(items).length} configuration items\n`)

      // 6. Check batch set values
      console.log('5. Check batch set values...')
      const item0Name = yield* config.get('item.0.name')
      const item3Value = yield* config.get('item.3.value')
      console.log(`item.0.name: ${item0Name.value}`)
      console.log(`item.3.value: ${item3Value.value}\n`)

      // 7. Clear all configuration
      console.log('6. Clear all configuration...')
      yield* config.clear()
      console.log('✓ Configuration cleared\n')
    })),
  )
