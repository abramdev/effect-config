/**
 * Advanced Usage Example 2: Configuration Migration
 *
 * Shows how to use versioned configuration migration system
 *
 * Note: This example uses MemoryStorage, data will not be persisted to file.
 * In actual projects, use FileSystemStorage for persistent storage.
 */

import {
  MemoryStorage,
  StorageTag,
  makeConfigService,
  runMigrationsTyped,
  validateMigrationChain,
  type MigrationMap,
} from '../../src/index.ts'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'

// Define versioned migration map
const migrations: MigrationMap = {
  '1.0.0': {
    schema: Schema.Struct({
      name: Schema.String,
      age: Schema.Number,
      _version: Schema.Literal('1.0.0'),
    }),
    migrateFrom: (prevData) =>
      Effect.gen(function* () {
        // Validate input data
        const v1 = yield* Schema.decodeUnknown(
          Schema.Struct({
            name: Schema.String,
            age: Schema.Number,
            _version: Schema.Literal('1.0.0'),
          }),
        )(prevData)

        // Migrate to new version
        return {
          username: v1.name,
          userAge: v1.age,
          theme: 'light',
          _version: '2.0.0',
        }
      }),
  },
  '2.0.0': {
    schema: Schema.Struct({
      username: Schema.String,
      userAge: Schema.Number,
      theme: Schema.Literal('light', 'dark'),
      _version: Schema.Literal('2.0.0'),
    }),
    migrateFrom: (prevData) =>
      Effect.gen(function* () {
        const v2 = yield* Schema.decodeUnknown(
          Schema.Struct({
            username: Schema.String,
            userAge: Schema.Number,
            theme: Schema.Literal('light', 'dark'),
            _version: Schema.Literal('2.0.0'),
          }),
        )(prevData)

        return {
          ...v2,
          language: 'en-US',
          _version: '3.0.0',
        }
      }),
  },
  '3.0.0': {
    schema: Schema.Struct({
      username: Schema.String,
      userAge: Schema.Number,
      theme: Schema.Literal('light', 'dark'),
      language: Schema.String,
      _version: Schema.Literal('3.0.0'),
    }),
    migrateFrom: (prevData) =>
      Effect.gen(function* () {
        const v3 = yield* Schema.decodeUnknown(
          Schema.Struct({
            username: Schema.String,
            userAge: Schema.Number,
            theme: Schema.Literal('light', 'dark'),
            _version: Schema.Literal('2.0.0'),
          }),
        )(prevData)

        return {
          ...v3,
          _version: '3.0.0',
        }
      }),
  },
}

// Create in-memory storage instance
const storage = new MemoryStorage()

// Create and run configuration program
Effect.runPromise(
  makeConfigService({
    configVersion: '3.0.0',
    migrations,
    defaults: {
      username: 'Guest',
      userAge: 0,
      theme: 'light',
      language: 'en-US',
      _version: '3.0.0',
    },
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== Advanced Example 2: Configuration Migration ===\n')

      // 1. Validate migration chain
      console.log('1. Validate migration chain...')
      const validation = yield* Effect.either(
        validateMigrationChain(migrations),
      )
      if (validation._tag === 'Left') {
        console.log(`✗ Migration chain invalid: ${validation.left.message}`)
        return
      }
      console.log('✓ Migration chain validated\n')

      // 2. Simulate migration from v1.0.0 to v3.0.0
      console.log('2. Simulate migration from v1.0.0 to v3.0.0...')
      const oldConfig = {
        name: 'Alice',
        age: 30,
        _version: '1.0.0' as const,
      }

      console.log('Original configuration (v1.0.0):')
      console.log(JSON.stringify(oldConfig, null, 2))
      console.log('')

      const newConfig = yield* runMigrationsTyped(oldConfig, '3.0.0', migrations)

      console.log('Migrated configuration (v3.0.0):')
      console.log(JSON.stringify(newConfig, null, 2))
      console.log('')

      // 3. Type-safe access to new fields
      console.log('3. Type-safe access to new fields...')
      console.log(`username: ${newConfig.username}`)
      console.log(`userAge: ${newConfig.userAge}`)
      console.log(`theme: ${newConfig.theme}`)
      console.log(`language: ${newConfig.language}`)
      console.log('')

      // 4. Direct migration from v2.0.0 to v3.0.0
      console.log('4. Direct migration from v2.0.0 to v3.0.0...')
      const v2Config = {
        username: 'Bob',
        userAge: 25,
        theme: 'dark' as const,
        _version: '2.0.0' as const,
      }

      console.log('Original configuration (v2.0.0):')
      console.log(JSON.stringify(v2Config, null, 2))
      console.log('')

      const v3Config = yield* runMigrationsTyped(v2Config, '3.0.0', migrations)

      console.log('Migrated configuration (v3.0.0):')
      console.log(JSON.stringify(v3Config, null, 2))
      console.log('')

      // 5. Use migrated config service
      console.log('5. Use migrated config service...')
      const freshConfig = yield* makeConfigService({
        configVersion: '3.0.0',
        migrations,
        defaults: {
          username: 'Guest',
          userAge: 0,
          theme: 'light',
          language: 'en-US',
          _version: '3.0.0',
        },
      }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
        Effect.flatMap((config) => Effect.gen(function* () {
          console.log('6. Use migrated config service')
          const freshConfigName = yield* config.get('username')
          const freshConfigVersion = yield* config.get('configVersion')
          const freshConfigUserAge = yield* config.get('userAge')
          const freshConfigTheme = yield* config.get('theme')
          const freshConfigLanguage = yield* config.get('language')

          console.log(`username: ${freshConfigName.value}`)
          console.log(`configVersion: ${freshConfigVersion.value}`)
          console.log(`userAge: ${freshConfigUserAge.value}`)
          console.log(`theme: ${freshConfigTheme.value}`)
          console.log(`language: ${freshConfigLanguage.value}`)
          console.log('')
        }),
      )
    })),
  )
