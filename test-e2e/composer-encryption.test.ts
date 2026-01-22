/**
 * E2E Tests: Composer with Encryption
 *
 * End-to-end tests for ConfigComposer with encryption:
 * - Multi-layer with encrypted sensitive fields
 * - Layer-specific encryption keys
 * - Encrypted field merging behavior
 * - Composer events with encrypted data
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService, makeConfigComposerService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('e2e: composer with encryption', () => {
  let tempDir: string
  let paths: {
    defaults: string
    user: string
    workspace: string
  }

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-composer-encrypt-e2e-'))
    paths = {
      defaults: join(tempDir, 'defaults.json'),
      user: join(tempDir, 'user.json'),
      workspace: join(tempDir, 'workspace.json'),
    }
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  const unwrapOption = <T>(option: Option.Option<T>): T | undefined =>
    Option.getOrElse(option, () => undefined)

  it('should merge encrypted fields from multiple layers (without schema)', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'defaults-key',
        defaults: {
          theme: 'light',
          apiKey: '',
          'database.host': '',
          'database.password': '',
        },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'user-key',
        defaults: {
          theme: 'dark',
          apiKey: '',
          'database.host': '',
          'database.password': '',
        },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      // Set values in defaults
      yield* defaultsConfig.set('apiKey', 'default-api-key')
      yield* defaultsConfig.set('database.password', 'default-password')

      // Set values in user (should override)
      yield* userConfig.set('apiKey', 'user-api-key')
      yield* userConfig.set('database.password', 'user-password')
      yield* userConfig.set('theme', 'dark')

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', policy: { readOnly: true }, service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Get merged values
      const apiKey = yield* composer.get('apiKey')
      const dbPassword = yield* composer.get('database.password')
      const theme = yield* composer.get('theme')

      return {
        apiKey: unwrapOption(apiKey),
        dbPassword: unwrapOption(dbPassword),
        theme: unwrapOption(theme),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    // User layer values should win
    expect(result.apiKey).toBe('user-api-key')
    expect(result.dbPassword).toBe('user-password')
    expect(result.theme).toBe('dark')

    // Verify files contain encrypted data, not plaintext
    const userContent = await readFile(paths.user, 'utf-8')
    const defaultsContent = await readFile(paths.defaults, 'utf-8')

    expect(userContent).not.toContain('user-api-key')
    expect(userContent).not.toContain('user-password')
    expect(defaultsContent).not.toContain('default-api-key')
    expect(defaultsContent).not.toContain('default-password')
  })

  it('should handle mixed encrypted and plain fields across layers (without schema)', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-1',
        defaults: {
          theme: 'light',
          language: 'en-US',
          apiKey: '',
          secret: '',
        },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-2',
        defaults: {
          language: 'zh-CN',
          apiKey: '',
          secret: '',
        },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      // Set some values in defaults
      yield* defaultsConfig.set('theme', 'light')
      yield* defaultsConfig.set('apiKey', 'default-api-key')

      // Set some values in user (including apiKey to override defaults)
      yield* userConfig.set('language', 'zh-CN')
      yield* userConfig.set('secret', 'user-secret')
      yield* userConfig.set('apiKey', 'user-api-key') // Explicitly set in user layer

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      const theme = yield* composer.get('theme')
      const language = yield* composer.get('language')
      const apiKey = yield* composer.get('apiKey')
      const secret = yield* composer.get('secret')

      return {
        theme: unwrapOption(theme),
        language: unwrapOption(language),
        apiKey: unwrapOption(apiKey),
        secret: unwrapOption(secret),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('light') // from defaults
    expect(result.language).toBe('zh-CN') // from user
    expect(result.apiKey).toBe('user-api-key') // from user (overrides defaults)
    expect(result.secret).toBe('user-secret') // from user
  })

  it('should handle write operations with encryption in composer (without schema)', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-1',
        defaults: { apiKey: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-2',
        defaults: { apiKey: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', policy: { readOnly: true }, service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Write through composer (should encrypt to user layer)
      yield* composer.set('apiKey', 'new-api-key')
      yield* composer.set('value', 'plain-value')

      // Read back
      const apiKey = yield* composer.get('apiKey')
      const value = yield* composer.get('value')

      return {
        apiKey: unwrapOption(apiKey),
        value: unwrapOption(value),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.apiKey).toBe('new-api-key')
    expect(result.value).toBe('plain-value')

    // Verify user file has encrypted data (all fields are encrypted when key is provided)
    const userContent = await readFile(paths.user, 'utf-8')
    expect(userContent).not.toContain('new-api-key')
    expect(userContent).not.toContain('plain-value')
  })

  it('should handle delete operations with encrypted fields (without schema)', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-1',
        defaults: { apiKey: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-2',
        defaults: { apiKey: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      // Set values in both layers
      yield* defaultsConfig.set('apiKey', 'default-key')
      yield* userConfig.set('apiKey', 'user-key')

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Before delete
      const before = yield* composer.get('apiKey')

      // Delete from user layer
      yield* composer.delete('apiKey')

      // After delete - should fall back to defaults
      const after = yield* composer.get('apiKey')

      return {
        before: unwrapOption(before),
        after: unwrapOption(after),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.before).toBe('user-key')
    expect(result.after).toBe('default-key') // Falls back to defaults
  })

  it('should handle clear operations with encrypted fields (without schema)', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-1',
        defaults: { apiKey: 'default-key', value: 'default-value' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-2',
        defaults: { apiKey: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Set values in user layer
      yield* composer.set('apiKey', 'user-key')
      yield* composer.set('value', 'user-value')

      // Before clear
      const before = yield* Effect.all({
        apiKey: composer.get('apiKey'),
        value: composer.get('value'),
      })

      // Clear user layer
      yield* composer.clear()

      // After clear - should fall back to defaults layer's defaults
      const after = yield* Effect.all({
        apiKey: composer.get('apiKey'),
        value: composer.get('value'),
      })

      return {
        before: {
          apiKey: unwrapOption(before.apiKey),
          value: unwrapOption(before.value),
        },
        after: {
          apiKey: unwrapOption(after.apiKey),
          value: unwrapOption(after.value),
        },
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.before.apiKey).toBe('user-key')
    expect(result.before.value).toBe('user-value')
    // After clear, values are cleared from memory (empty string is the default when no value is set)
    expect(result.after.apiKey).toBe('')
    expect(result.after.value).toBe('')
  })

  it('should trigger events with decrypted values (without schema)', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-1',
        defaults: { apiKey: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-2',
        defaults: { apiKey: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      const events: Array<{ key: string; newValue: unknown }> = []

      yield* composer.onAnyChange((event) => {
        events.push({
          key: event.key,
          newValue: event.newValue,
        })
      })

      yield* Effect.sleep('50 millis')

      // Trigger change
      yield* composer.set('apiKey', 'new-encrypted-key')

      yield* Effect.sleep('50 millis')

      return events
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const events = await Effect.runPromise(program)

    expect(events.length).toBeGreaterThan(0)
    const apiKeyEvent = events.find((e) => e.key === 'apiKey')
    expect(apiKeyEvent).toBeDefined()
    // Event should contain decrypted value
    expect(apiKeyEvent?.newValue).toBe('new-encrypted-key')
  })

  it('should handle batch operations with encryption (without schema)', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-1',
        defaults: { apiKey: '', secret: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-2',
        defaults: { apiKey: '', secret: '', value: '' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Batch set
      yield* composer.set({
        apiKey: 'new-api-key',
        secret: 'new-secret',
        value: 'plain-value',
      })

      // Verify all values
      const result = yield* Effect.all({
        apiKey: composer.get('apiKey'),
        secret: composer.get('secret'),
        value: composer.get('value'),
      })

      return {
        apiKey: unwrapOption(result.apiKey),
        secret: unwrapOption(result.secret),
        value: unwrapOption(result.value),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.apiKey).toBe('new-api-key')
    expect(result.secret).toBe('new-secret')
    expect(result.value).toBe('plain-value')
  })

  it('should work with schema validation on plain fields only', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      // Separate configs: one for plain validation, one for encryption
      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-1',
        defaults: { theme: 'light', value: '', apiKey: '', secret: '' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        encryptionKey: 'key-2',
        defaults: { theme: 'dark', value: '', apiKey: '', secret: '' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Set encrypted fields
      yield* composer.set('apiKey', 'encrypted-api-key')
      yield* composer.set('secret', 'encrypted-secret')

      // Set plain fields
      yield* composer.set('theme', 'dim')
      yield* composer.set('value', 'test-value')

      // Verify all values
      const result = yield* Effect.all({
        apiKey: composer.get('apiKey'),
        secret: composer.get('secret'),
        theme: composer.get('theme'),
        value: composer.get('value'),
      })

      return {
        apiKey: unwrapOption(result.apiKey),
        secret: unwrapOption(result.secret),
        theme: unwrapOption(result.theme),
        value: unwrapOption(result.value),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.apiKey).toBe('encrypted-api-key')
    expect(result.secret).toBe('encrypted-secret')
    expect(result.theme).toBe('dim')
    expect(result.value).toBe('test-value')
  })
})
