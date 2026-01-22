/**
 * Advanced Usage Example 3: Encryption
 *
 * Shows how to use full file encryption and field-level encryption
 *
 * Note: This example uses MemoryStorage, data will not be persisted to file.
 * In actual projects, use FileSystemStorage for persistent storage.
 */

import {
  MemoryStorage,
  StorageTag,
  makeConfigService,
  SENSITIVE_FIELD,
} from '../../src/index.ts'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'

// Create in-memory storage instances
const storage1 = new MemoryStorage()
const storage2 = new MemoryStorage()
const storage3 = new MemoryStorage()

// Example 1: Full file encryption
const fullFileEncryption = makeConfigService({
  encryptionKey: 'my-secret-key-123456', // Or use 32-byte Uint8Array
}).pipe(
  Effect.provideService(StorageTag, storage1),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== Advanced Example 3a: Full File Encryption ===\n')

    console.log('1. Set sensitive configuration...')
    yield* config.set('apiKey', 'sk-1234567890abcdef')
    yield* config.set('apiSecret', 'secret-key-here')
    yield* config.set('database.password', 'db-password-123')
    console.log('✓ Configuration encrypted and saved\n')

    console.log('2. Read configuration (auto decrypt)...')
    const apiKey = yield* config.get('apiKey')
    const apiSecret = yield* config.get('apiSecret')
    const dbPassword = yield* config.get('database.password')
    console.log(`apiKey: ${apiKey.value}`)
    console.log(`apiSecret: ${apiSecret.value}`)
    console.log(`database.password: ${dbPassword.value}\n`)

    console.log('3. Note: In actual projects, opening the config file will show entire content is encrypted\n')
  }),
)

// Example 2: Field-level encryption
const SecureAppSchema = Schema.Struct({
  theme: Schema.String,
  language: Schema.String,
  apiKey: Schema.String.annotations({
    [SENSITIVE_FIELD]: true,
    title: 'API Key',
    description: 'API access key',
  }),
  database: Schema.Struct({
    host: Schema.String,
    port: Schema.Number,
    username: Schema.String,
    password: Schema.String.annotations({
      [SENSITIVE_FIELD]: true,
      title: 'Database Password',
      description: 'Database password',
    }),
  }),
  tokens: Schema.Array(
    Schema.String.annotations({
      [SENSITIVE_FIELD]: true,
    }),
  ),
})

type SecureAppConfig = Schema.Schema.Type<typeof SecureAppSchema>

const fieldLevelEncryption = makeConfigService({
  schema: SecureAppSchema,
  encryptionKey: 'my-secret-key-123456',
  defaults: {
    theme: 'dark',
    language: 'en-US',
    apiKey: '',
    database: {
      host: 'localhost',
      port: 5432,
      username: 'admin',
      password: '',
    },
    tokens: [],
  },
}).pipe(
  Effect.provideService(StorageTag, storage2),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== Advanced Example 3b: Field-level Encryption ===\n')

    console.log('1. Set configuration with auto-encryption (sensitive fields)...')
    yield* config.set('theme', 'light') // Plain text
    yield* config.set('apiKey', 'sk-abcdef123456') // Encrypted
    yield* config.set('database.password', 'secure-password') // Encrypted
    yield* config.set('tokens', ['token1', 'token2', 'token3']) // Encrypted array
    console.log('✓ Configuration saved with auto-encryption\n')

    console.log('2. Read configuration (sensitive fields auto-decrypt)...')
    const theme = yield* config.get('theme')
    const apiKey = yield* config.get('apiKey')
    const dbPassword = yield* config.get('database.password')
    const tokens = yield* config.get('tokens')
    console.log(`theme: ${theme.value} (plain text)`)
    console.log(`apiKey: ${apiKey.value} (encrypted)`)
    console.log(`database.password: ${dbPassword.value} (encrypted)`)
    console.log(`tokens: ${JSON.stringify(tokens.value)} (encrypted)\n`)

    console.log('3. Note: In actual projects, opening the config file you will see:')
    console.log('- theme, language, database.host, database.port, etc. are plain text')
    console.log('- apiKey, database.password, tokens are in _encrypted object with _signature and _signatureSalt for integrity verification\n')
  }),
)

// Example 3: Use Uint8Array key
const byteArrayKey = makeConfigService({
  encryptionKey: new Uint8Array(Array.from({ length: 32 }, (_, i) => i)),
}).pipe(
  Effect.provideService(StorageTag, storage3),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== Advanced Example 3c: Uint8Array Key ===\n')

    console.log('1. Use Uint8Array key for encryption...')
    yield* config.set('secret', 'very-secret-data')
    console.log('✓ Configuration encrypted and saved\n')

    console.log('2. Read data: ${config.get('secret').value}\n')
  }),
)

// Run all examples
const program = Effect.gen(function* () {
  yield* fullFileEncryption
  yield* Effect.sleep('500 millis')

  yield* fieldLevelEncryption
  yield* Effect.sleep('500 millis')

  yield* byteArrayKey
})

Effect.runPromise(program)
