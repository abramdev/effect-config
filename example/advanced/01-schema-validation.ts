/**
 * Advanced Usage Example 1: Schema Validation
 *
 * Shows how to use @effect/schema for configuration validation
 *
 * Note: This example uses MemoryStorage, data will not be persisted to file.
 * In actual projects, use FileSystemStorage for persistent storage.
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'

// Define configuration Schema
const AppConfigSchema = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  port: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0), Schema.lessThanOrEqualTo(65535)),
  theme: Schema.Literal('light', 'dark', 'auto'),
  database: Schema.Struct({
    host: Schema.String,
    port: Schema.Number,
    username: Schema.String,
    password: Schema.String,
  }),
  features: Schema.Struct({
    analytics: Schema.Boolean,
    notifications: Schema.Boolean,
    autoUpdate: Schema.Boolean,
  }),
})

type AppConfig = Schema.Schema.Type<typeof AppConfigSchema>

// Create in-memory storage instance
const storage = new MemoryStorage()

// Create and run configuration program
Effect.runPromise(
  makeConfigService({
    schema: AppConfigSchema,
    defaults: {
      name: 'MyApp',
      version: '1.0.0',
      port: 3000,
      theme: 'dark',
      database: {
        host: 'localhost',
        port: 5432,
        username: 'admin',
      },
    },
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Advanced Example 1: Schema Validation ===\n')

      console.log('1. Set Schema-compliant configuration...')
      yield* config.set('name', 'MyApplication')
      yield* config.set('port', 8080)
      yield* config.set('theme', 'light')
      console.log('✓ Configuration validated and saved\n')

      console.log('2. Read configuration...')
      const name = yield* config.get('name')
      const port = yield* config.get('port')
      const theme = yield* config.get('theme')
      console.log(`name: ${name.value}`)
      console.log(`port: ${port.value}`)
      console.log(`theme: ${theme.value}\n`)

      console.log('3. Set nested configuration...')
      yield* config.set('database.host', 'db.example.com')
      yield* config.set('database.port', 3306)
      yield* config.set('features.analytics', false)
      console.log('✓ Nested configuration saved\n')

      console.log('4. Attempt invalid port (will trigger validation error)...')
      const invalidResult = yield* Effect.either(
        config.set('port', -1),
      )
      if (invalidResult._tag === 'Left') {
        console.log(`✓ Validation error caught: ${invalidResult.left.message}\n`)
      }

      console.log('5. Attempt invalid theme (will trigger validation error)...')
      const invalidThemeResult = yield* Effect.either(
        config.set('theme', 'invalid'),
      )
      if (invalidThemeResult._tag === 'Left') {
        console.log(`✓ Validation error caught: ${invalidThemeResult.left.message}\n`)
      }

      console.log('6. Validate port range...')
      const portResults = [
        yield* Effect.either(config.set('port', 0)),
        yield* Effect.either(config.set('port', 65536)),
        yield* Effect.either(config.set('port', 80)),
      ]
      for (const result of portResults) {
        if (result._tag === 'Left') {
          console.log(`✓ Validation error: ${result.left.message}`)
        } else {
          console.log('✓ Port validation passed')
        }
      }
      console.log('')
    })),
  )
