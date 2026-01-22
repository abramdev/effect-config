/**
 * E2E Tests: ConfigComposer
 *
 * End-to-end tests for ConfigComposer functionality:
 * - Multi-layer configuration merging
 * - Write routing to specific layers
 * - Read-only layer rejection
 * - Disabled layer handling
 * - inspect for layer configuration viewing
 * - Layer change events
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

describe('e2e: config composer', () => {
  let tempDir: string
  let paths: {
    defaults: string
    user: string
    workspace: string
  }

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-composer-e2e-'))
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

  it('should merge values from multiple layers with later layers overriding earlier ones', async () => {
    const program = Effect.gen(function* () {
      // Create three layers with different priority
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })
      const workspaceStorage = new FileSystemStorage({ configPath: paths.workspace })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light', language: 'en-US', fontSize: 14 },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const workspaceConfig = yield* makeConfigService({
        fsync: false,
        defaults: { fontSize: 16 },
      }).pipe(Effect.provideService(StorageTag, workspaceStorage), Effect.scoped)

      // Create composer with priority: defaults < user < workspace
      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', policy: { readOnly: true }, service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
          { name: 'workspace', service: workspaceConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Get merged values
      const theme = yield* composer.get('theme')
      const language = yield* composer.get('language')
      const fontSize = yield* composer.get('fontSize')

      return {
        theme: unwrapOption(theme),
        language: unwrapOption(language),
        fontSize: unwrapOption(fontSize),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    // workspace overrides fontSize, user overrides theme
    expect(result.theme).toBe('dark')
    expect(result.language).toBe('en-US') // only in defaults
    expect(result.fontSize).toBe(16) // workspace overrides user
  })

  it('should route writes to the specified layer', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', policy: { readOnly: true }, service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Write to user layer
      yield* composer.set('theme', 'dim')

      // Check merged value
      const mergedTheme = yield* composer.get('theme')

      // Check individual layer values
      const defaultsTheme = yield* defaultsConfig.get('theme')
      const userTheme = yield* userConfig.get('theme')

      return {
        merged: unwrapOption(mergedTheme),
        defaults: unwrapOption(defaultsTheme),
        user: unwrapOption(userTheme),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.merged).toBe('dim')
    expect(result.defaults).toBe('light') // defaults unchanged
    expect(result.user).toBe('dim') // user layer updated
  })

  it('should reject writes to read-only layers', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', policy: { readOnly: true }, service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Try to write to read-only layer
      const result = yield* Effect.either(
        composer.set('theme', 'hacked', { targetLayerName: 'defaults' }),
      )

      return result
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result._tag).toBe('Left')
    if (result._tag === 'Left') {
      expect(result.left._tag).toBe('LayerWriteDeniedError')
    }
  })

  it('should handle disabled layers correctly', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })
      const workspaceStorage = new FileSystemStorage({ configPath: paths.workspace })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const workspaceConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'blue' },
      }).pipe(Effect.provideService(StorageTag, workspaceStorage), Effect.scoped)

      // workspace layer is disabled
      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
          { name: 'workspace', policy: { disabled: true }, service: workspaceConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Disabled layer should not affect merged value
      const theme = yield* composer.get('theme')

      return { theme: unwrapOption(theme) }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    // Should return user's theme, not workspace's (disabled)
    expect(result.theme).toBe('dark')
  })

  it('should provide inspect functionality for layer values', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light', fontSize: 12 },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', policy: { readOnly: true }, service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Inspect defaults layer
      const defaultsInspect = yield* composer.inspect('defaults', 'theme')

      // Inspect user layer
      const userInspect = yield* composer.inspect('user', 'theme')

      return {
        defaults: {
          layerValue: unwrapOption(defaultsInspect.layerValue),
          mergedValue: unwrapOption(defaultsInspect.mergedValue),
          enabled: defaultsInspect.enabled,
          readOnly: defaultsInspect.readOnly,
        },
        user: {
          layerValue: unwrapOption(userInspect.layerValue),
          mergedValue: unwrapOption(userInspect.mergedValue),
          enabled: userInspect.enabled,
          readOnly: userInspect.readOnly,
        },
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    // Defaults layer inspection
    expect(result.defaults.layerValue).toBe('light')
    expect(result.defaults.mergedValue).toBe('dark') // merged with user's override
    expect(result.defaults.enabled).toBe(true)
    expect(result.defaults.readOnly).toBe(true)

    // User layer inspection
    expect(result.user.layerValue).toBe('dark')
    expect(result.user.mergedValue).toBe('dark')
    expect(result.user.enabled).toBe(true)
    expect(result.user.readOnly).toBe(false)
  })

  it('should trigger change events with merged values', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', policy: { readOnly: true }, service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Collect events
      const events: Array<{ key: string; newValue: unknown; oldValue: unknown }> = []

      yield* composer.onAnyChange((event) => {
        events.push({
          key: event.key,
          newValue: event.newValue,
          oldValue: event.oldValue,
        })
      })

      yield* Effect.sleep('50 millis')
      yield* composer.set('theme', 'dim')
      yield* Effect.sleep('50 millis')

      return events
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const events = await Effect.runPromise(program)

    expect(events.length).toBeGreaterThan(0)
    const themeEvent = events.find((e) => e.key === 'theme')
    expect(themeEvent).toBeDefined()
    expect(themeEvent?.newValue).toBe('dim')
    expect(themeEvent?.oldValue).toBe('dark')
  })

  it('should handle has operation across layers', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { language: 'en-US' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      const hasTheme = yield* composer.has('theme')
      const hasLanguage = yield* composer.has('language')
      const hasMissing = yield* composer.has('missing')

      return { hasTheme, hasLanguage, hasMissing }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.hasTheme).toBe(true) // from defaults
    expect(result.hasLanguage).toBe(true) // from user
    expect(result.hasMissing).toBe(false)
  })

  it('should handle delete operation on specific layer', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Before delete
      const themeBefore = yield* composer.get('theme')

      // Delete from user layer (default write layer)
      yield* composer.delete('theme')

      // After delete - should fall back to defaults
      const themeAfter = yield* composer.get('theme')

      return {
        before: unwrapOption(themeBefore),
        after: unwrapOption(themeAfter),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.before).toBe('dark') // user layer value
    expect(result.after).toBe('light') // falls back to defaults
  })

  it('should handle clear operation on specific layer', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light', fontSize: 14 },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      // userConfig without defaults, so cleared values fall back to defaults layer
      const userConfig = yield* makeConfigService({ fsync: false, defaults: {} }).pipe(
        Effect.provideService(StorageTag, userStorage),
        Effect.scoped,
      )

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      // Set initial values in user layer
      yield* composer.set('theme', 'dark')
      yield* composer.set('fontSize', 16)

      // Before clear
      const before = yield* Effect.all({
        theme: composer.get('theme'),
        fontSize: composer.get('fontSize'),
      })

      // Clear user layer
      yield* composer.clear()

      // After clear - should fall back to defaults
      const after = yield* Effect.all({
        theme: composer.get('theme'),
        fontSize: composer.get('fontSize'),
      })

      return {
        before: {
          theme: unwrapOption(before.theme),
          fontSize: unwrapOption(before.fontSize),
        },
        after: {
          theme: unwrapOption(after.theme),
          fontSize: unwrapOption(after.fontSize),
        },
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.before.theme).toBe('dark')
    expect(result.before.fontSize).toBe(16)
    expect(result.after.theme).toBe('light') // back to defaults
    expect(result.after.fontSize).toBe(14)
  })

  it('should persist changes to file system', async () => {
    // Write using composer
    const writeProgram = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
      }).pipe(Effect.provideService(StorageTag, userStorage), Effect.scoped)

      const composer = makeConfigComposerService<Record<string, unknown>>({
        layers: [
          { name: 'defaults', policy: { readOnly: true }, service: defaultsConfig as any },
          { name: 'user', service: userConfig as any },
        ],
        defaultWriteLayer: 'user',
      })

      yield* composer.set('theme', 'dim')
      yield* composer.set('language', 'zh-CN')
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    await Effect.runPromise(writeProgram)

    // Verify file content
    const userContent = await readFile(paths.user, 'utf-8')
    const userConfig = JSON.parse(userContent)

    expect(userConfig.theme).toBe('dim')
    expect(userConfig.language).toBe('zh-CN')
  })

  it('should support batch set operations', async () => {
    const program = Effect.gen(function* () {
      const defaultsStorage = new FileSystemStorage({ configPath: paths.defaults })
      const userStorage = new FileSystemStorage({ configPath: paths.user })

      const defaultsConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, defaultsStorage), Effect.scoped)

      const userConfig = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'dark' },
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
        theme: 'dim',
        language: 'zh-CN',
        fontSize: 18,
      })

      // Verify all values
      const result = yield* Effect.all({
        theme: composer.get('theme'),
        language: composer.get('language'),
        fontSize: composer.get('fontSize'),
      })

      return {
        theme: unwrapOption(result.theme),
        language: unwrapOption(result.language),
        fontSize: unwrapOption(result.fontSize),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('dim')
    expect(result.language).toBe('zh-CN')
    expect(result.fontSize).toBe(18)
  })
})
