/**
 * E2E Tests: Configuration Lifecycle
 *
 * End-to-end tests for the complete configuration lifecycle:
 * - Initialization with defaults
 * - Loading existing configuration
 * - Creating, updating, deleting values
 * - Persistence across sessions
 * - Clearing and resetting
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectSome } from '../test/test-utils'

describe('e2e: configuration lifecycle', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should initialize with default values', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        defaults: {
          theme: 'light',
          language: 'en-US',
          fontSize: 14,
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      // Check default values are applied
      const theme = yield* config.get('theme')
      const language = yield* config.get('language')
      const fontSize = yield* config.get('fontSize')

      return {
        theme: expectSome(theme),
        language: expectSome(language),
        fontSize: expectSome(fontSize),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('light')
    expect(result.language).toBe('en-US')
    expect(result.fontSize).toBe(14)
  })

  it('should persist configuration across sessions', async () => {
    // Session 1: Write configuration
    const writeProgram = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false, defaults: { theme: 'light' } }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      yield* config.set('theme', 'dark')
      yield* config.set('language', 'zh-CN')
      yield* config.set('fontSize', 16)
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    await Effect.runPromise(writeProgram)

    // Verify file was written
    const fileContent = await readFile(configPath, 'utf-8')
    const savedConfig = JSON.parse(fileContent)
    expect(savedConfig).toEqual({
      theme: 'dark',
      language: 'zh-CN',
      fontSize: 16,
    })

    // Session 2: Load configuration
    const readProgram = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false, defaults: { theme: 'light' } }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      const theme = yield* config.get('theme')
      const language = yield* config.get('language')
      const fontSize = yield* config.get('fontSize')

      return {
        theme: expectSome(theme),
        language: expectSome(language),
        fontSize: expectSome(fontSize),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(readProgram)

    expect(result.theme).toBe('dark')
    expect(result.language).toBe('zh-CN')
    expect(result.fontSize).toBe(16)
  })

  it('should handle update and delete operations correctly', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false, defaults: { theme: 'light' } }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      // Set initial values
      yield* config.set('theme', 'dark')
      yield* config.set('language', 'en-US')
      yield* config.set('fontSize', 14)

      // Update existing value
      yield* config.set('fontSize', 18)
      const fontSize = yield* config.get('fontSize')
      const fontSizeValue = expectSome(fontSize)

      // Delete a value
      yield* config.delete('language')
      const hasLanguage = yield* config.has('language')

      // Check remaining values
      const theme = yield* config.get('theme')

      return {
        theme: expectSome(theme),
        fontSize: fontSizeValue,
        hasLanguage,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('dark')
    expect(result.fontSize).toBe(18)
    expect(result.hasLanguage).toBe(false)
  })

  it('should clear all configuration', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false, defaults: { theme: 'light' } }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      // Set values
      yield* config.set('theme', 'dark')
      yield* config.set('language', 'en-US')

      // Clear all
      yield* config.clear()

      // Check all are gone (except defaults)
      const hasTheme = yield* config.has('theme')
      const hasLanguage = yield* config.has('language')

      // Theme should still exist due to default
      const theme = yield* config.get('theme')

      return {
        hasTheme,
        hasLanguage,
        themeValue: expectSome(theme),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.hasTheme).toBe(true)
    expect(result.hasLanguage).toBe(false)
    expect(result.themeValue).toBe('light') // Back to default
  })

  it('should handle nested configuration paths', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      // Set nested values using dot notation
      yield* config.set('database.host', 'localhost')
      yield* config.set('database.port', 5432)
      yield* config.set('database.username', 'admin')
      yield* config.set('database.credentials.password', 'secret')

      // Read nested values
      const host = yield* config.get('database.host')
      const port = yield* config.get('database.port')
      const username = yield* config.get('database.username')
      const password = yield* config.get('database.credentials.password')

      return {
        host: expectSome(host),
        port: expectSome(port),
        username: expectSome(username),
        password: expectSome(password),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.host).toBe('localhost')
    expect(result.port).toBe(5432)
    expect(result.username).toBe('admin')
    expect(result.password).toBe('secret')
  })

  it('should handle batch operations', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      // Batch set using set with object
      yield* config.set({
        theme: 'dark',
        language: 'zh-CN',
        fontSize: 16,
      })

      // Get individual values
      const theme = yield* config.get('theme')
      const language = yield* config.get('language')
      const fontSize = yield* config.get('fontSize')

      // Delete one
      yield* config.delete('fontSize')

      const hasFontSize = yield* config.has('fontSize')

      return {
        theme: expectSome(theme),
        language: expectSome(language),
        fontSize: expectSome(fontSize),
        hasFontSize,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('dark')
    expect(result.language).toBe('zh-CN')
    expect(result.fontSize).toBe(16)
    expect(result.hasFontSize).toBe(false)
  })

  it('should handle missing keys with defaults', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        defaults: {
          theme: 'light',
          language: 'en-US',
        },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      // Get existing default value
      const theme = yield* config.get('theme')
      const themeValue = expectSome(theme)

      // Check if non-existent key exists
      const missingExists = yield* config.has('nonexistent')

      return {
        themeValue,
        missingExists,
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.themeValue).toBe('light')
    expect(result.missingExists).toBe(false)
  })

  it('should handle array values', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      const tokens = ['token1', 'token2', 'token3']
      yield* config.set('tokens', tokens)

      const retrieved = yield* config.get('tokens')

      return {
        tokens: expectSome(retrieved),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.tokens).toEqual(['token1', 'token2', 'token3'])
  })

  it('should reload configuration from file', async () => {
    // First session: write initial config
    const writeProgram = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      yield* config.set('theme', 'light')
      yield* config.set('language', 'en-US')
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    await Effect.runPromise(writeProgram)

    // Manually modify the file
    const fileContent = await readFile(configPath, 'utf-8')
    const config = JSON.parse(fileContent)
    config.theme = 'dark'
    config.newField = 'added-externally'
    await writeFile(configPath, JSON.stringify(config, null, 2))

    // Second session: should load updated config
    const readProgram = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      const theme = yield* config.get('theme')
      const newField = yield* config.get('newField')

      return {
        theme: expectSome(theme),
        newField: expectSome(newField),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(readProgram)

    expect(result.theme).toBe('dark')
    expect(result.newField).toBe('added-externally')
  })
})

// Helper function for the test above
async function writeFile(path: string, content: string): Promise<void> {
  const { writeFile: wf } = await import('node:fs/promises')
  await wf(path, content, 'utf-8')
}
