/**
 * Advanced Usage Example 4: Config Composer
 *
 * Shows how to use configuration composer to manage multi-layer configurations
 *
 * Note: This example uses MemoryStorage, data will not be persisted to file.
 * In actual projects, use FileSystemStorage for persistent storage.
 */

import {
  MemoryStorage,
  StorageTag,
  makeConfigService,
  makeConfigComposerService,
} from '../../src/index.ts'
import * as Effect from 'effect/Effect'

// Create in-memory storage instances (each config service uses independent storage)
const storage1 = new MemoryStorage()
const storage2 = new MemoryStorage()
const storage3 = new MemoryStorage()

// Create and run configuration program
Effect.runPromise(
  Effect.gen(function* () {
    // Create multiple configuration layers
    const systemDefaults = yield* makeConfigService({
      defaults: {
        theme: 'light',
        language: 'en-US',
        maxConnections: 100,
      },
    }).pipe(Effect.provideService(StorageTag, storage1), Effect.scoped)

    const userPreferences = yield* makeConfigService({
      defaults: {
        theme: 'dark',
        fontSize: 14,
        notifications: true,
      },
    }).pipe(Effect.provideService(StorageTag, storage2), Effect.scoped)

    const workspaceOverrides = yield* makeConfigService({
      defaults: {
        fontSize: 16,
        tabSize: 2,
      },
    }).pipe(Effect.provideService(StorageTag, storage3), Effect.scoped)

    // Create composer
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'system',
          policy: { readOnly: true }, // System defaults are read-only
          service: systemDefaults,
        },
        {
          name: 'user',
          service: userPreferences,
        },
        {
          name: 'workspace',
          service: workspaceOverrides,
        },
      ],
      defaultWriteLayer: 'user',
    })

    console.log('=== Advanced Example 4: Config Composer ===\n')

    console.log('1. Read merged configuration (later layers override earlier layers)...')
    const theme = yield* composer.get('theme')
    const language = yield* composer.get('language')
    const fontSize = yield* composer.get('fontSize')
    const tabSize = yield* composer.get('tabSize')
    const maxConnections = yield* composer.get('maxConnections')

    console.log(`theme: ${theme.value} (from user layer, overrode system)`)
    console.log(`language: ${language.value} (from system layer)`)
    console.log(`fontSize: ${fontSize.value} (from workspace layer, overrode user)`)
    console.log(`tabSize: ${tabSize.value} (from workspace layer)`)
    console.log(`maxConnections: ${maxConnections.value} (from system layer)\n`)

    console.log('2. Write configuration (default writes to user layer)...')
    yield* composer.set('theme', 'dim')
    console.log('✓ Written to user layer\n')

    console.log('3. Explicitly specify write target layer...')
    yield* composer.set('fontSize', 18, { targetLayerName: 'workspace' })
    console.log('✓ Written to workspace layer\n')

    console.log('4. Try to write to read-only layer (will fail)...')
    const writeResult = yield* Effect.either(
      composer.set('maxConnections', 200, { targetLayerName: 'system' }),
    )
    if (writeResult._tag === 'Left') {
      console.log(`✓ Write rejected: ${writeResult.left.message}\n`)
    }

    console.log('5. Check values in specific layers...')
    const systemTheme = yield* composer.inspect('system', 'theme')
    const userTheme = yield* composer.inspect('user', 'theme')
    const workspaceFontSize = yield* composer.inspect('workspace', 'fontSize')
    const userFontSize = yield* composer.inspect('user', 'fontSize')

    console.log(`system.theme: ${systemTheme.value}`)
    console.log(`user.theme: ${userTheme.value}`)
    console.log(`workspace.fontSize: ${workspaceFontSize.value}`)
    console.log(`user.fontSize: ${userFontSize.value}\n`)

    console.log('6. Batch set configuration...')
    yield* composer.set(
      {
        'editor.tabSize': 4,
        'editor.wordWrap': true,
        'editor.minimap': false,
      },
      { targetLayerName: 'workspace' },
    )
    console.log('✓ Batch written to workspace layer\n')

    console.log('7. Listen for merged configuration changes...')
    const unsubscribe = yield* composer.onAnyChange((event) => {
      console.log(`[Event] ${event.key} changed from "${event.oldValue}" to "${event.newValue}"`)
    })

    console.log('Trigger some changes...')
    yield* composer.set('theme', 'light')
    yield* Effect.sleep('100 millis')
    yield* composer.set('language', 'en-US', { targetLayerName: 'user' })
    yield* Effect.sleep('100 millis')

    yield* unsubscribe
    console.log('\n✓ Unsubscribed from listener\n')

    console.log('8. Disable a layer...')
    yield* composer.set('notifications', false, { targetLayerName: 'user' })
    yield* composer.disableLayer('user')
    const notifBefore = yield* composer.get('notifications')
    console.log(`notifications after disabling user layer: ${notifBefore.value}`)

    yield* composer.enableLayer('user')
    const notitAfter = yield* composer.get('notifications')
    console.log(`notifications after re-enabling user layer: ${notitAfter.value}\n`)

    console.log('Note: Config Composer is suitable for following scenarios:')
    console.log('- System defaults + user preferences')
    console.log('- Global configuration + workspace/project configuration')
    console.log('- Shared and independent configurations in multi-tenant systems')
    console.log('- Base configuration and extended configuration in plugin systems\n')
  })
