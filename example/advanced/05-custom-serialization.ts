/**
 * Advanced Usage Example 5: Custom Serialization
 *
 * Shows how to use custom serialization and deserialization functions
 *
 * Note: This example uses MemoryStorage, data will not be persisted to file.
 * In actual projects, use FileSystemStorage for persistent storage.
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import * as Effect from 'effect/Effect'

// Example 1: Formatted JSON (Pretty Print)
const storage1 = new MemoryStorage()

const prettyJsonSerialization = makeConfigService({
  serialize: (data) => Effect.succeed(JSON.stringify(data, null, 2)),
  deserialize: (data) =>
    Effect.try({
      try: () => JSON.parse(data),
      catch: (error) => new Error(`Parse failed: ${String(error)}`),
    }),
  defaults: {
    name: 'MyApp',
    theme: 'dark',
    settings: {
      fontSize: 14,
      wordWrap: true,
    },
  }).pipe(
  Effect.provideService(StorageTag, storage1),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Advanced Example 5a: Formatted JSON ===\n')

      console.log('1. Set configuration...')
      yield* config.set('name', 'PrettyApp')
      yield* config.set('theme', 'light')
      yield* config.set('settings.fontSize', 16)
      console.log('✓ Configuration saved (formatted JSON)\n')

      console.log('Note: In actual projects, config files will contain formatted, readable JSON\n')

      const name = yield* config.get('name')
      console.log(`2. Read configuration: name = ${name.value}\n`)
    })),
)

// Example 2: JSON with Comments (Custom Format)
const storage2 = new MemoryStorage()

const commentedJsonSerialization = makeConfigService({
  serialize: (data: Record<string, unknown>) =>
    Effect.succeed(
      [
        '// MyApp Configuration File',
        '// Last Modified: ' + new Date().toISOString(),
        '// WARNING: Please modify this file with caution',
        '',
        JSON.stringify(data, null, 2),
      ].join('\n'),
    ),
  deserialize: (text: string) =>
    Effect.try({
      try: () => {
        const lines = text.split('\n')
        const jsonLines = lines.filter(
          (line) => !line.trim().startsWith('//'),
        )
        return JSON.parse(jsonLines.join('\n'))
      },
      catch: (error) => new Error(`Parse failed: ${String(error)}`),
    }),
  defaults: {
    theme: 'dark',
    language: 'zh-CN',
  },
}).pipe(
  Effect.provideService(StorageTag, storage2),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Advanced Example 5b: JSON with Comments ===\n')

      console.log('1. Set configuration...')
      yield* config.set('theme', 'light')
      yield* config.set('language', 'en-US')
      console.log('✓ Configuration saved (with comments)\n')

      console.log('Note: In actual projects, config files will have comments at the top\n')

      const theme = yield* config.get('theme')
      console.log(`2. Read configuration: theme = ${theme.value}\n`)
    })),
)

// Example 3: Base64 Encoded Configuration
const storage3 = new MemoryStorage()

const base64Serialization = makeConfigService({
  serialize: (data) =>
    Effect.succeed(
      btoa(JSON.stringify(data)),
    ),
  deserialize: (data) =>
    Effect.try({
      try: () => JSON.parse(atob(data)),
      catch: (error) => new Error(`Base64 decode failed: ${String(error)}`),
    }),
  defaults: {
    secret: 'my-secret-data',
    token: 'my-token',
  },
}).pipe(
  Effect.provideService(StorageTag, storage3),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Advanced Example 5c: Base64 Encoded Configuration ===\n')

      console.log('1. Set configuration...')
      yield* config.set('secret', 'updated-secret')
      yield* config.set('token', 'updated-token')
      console.log('✓ Configuration saved (Base64 encoded)\n')

      console.log('Note: In actual projects, config files will contain Base64 encoded content\n')

      const secret = yield* config.get('secret')
      console.log(`2. Read configuration: secret = ${secret.value}\n`)
    })),
)

// Example 4: Compressed JSON (Using Simple Compression)
const storage4 = new MemoryStorage()

const compressedSerialization = makeConfigService({
  serialize: (data: Record<string, unknown>) =>
    Effect.succeed(
      JSON.stringify(data).replace(/\s+/g, ''), // Remove all whitespace
    ),
  deserialize: (text: string) =>
    Effect.try({
      try: () => JSON.parse(text),
      catch: (error) => new Error(`Decompression failed: ${String(error)}`),
    }),
  defaults: {
    data1: 'value1',
    data2: 'value2',
    data3: 'value3',
  },
}).pipe(
  Effect.provideService(StorageTag, storage4),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Advanced Example 5d: Simple Compressed Configuration ===\n')

      console.log('1. Set configuration...')
      yield* config.set('data1', 'compressed-data1')
      yield* config.set('data2', 'compressed-data2')
      console.log('✓ Configuration saved (compressed format)\n')

      const data1 = yield* config.get('data1')
      console.log(`2. Read configuration: data1 = ${data1.value}\n`)
    })),
)

// Run all examples
const program = Effect.gen(function* () {
  yield* prettyJsonSerialization
  yield* Effect.sleep('500 millis')

  yield* commentedJsonSerialization
  yield* Effect.sleep('500 millis')

  yield* base64Serialization
  yield* Effect.sleep('500 millis')

  yield* compressedSerialization
})

Effect.runPromise(program)
