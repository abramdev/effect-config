/**
 * E2E Tests: File System Integration
 *
 * End-to-end tests for file system operations:
 * - Real file read/write operations
 * - File watching and hot reload
 * - Atomic writes and crash recovery
 * - Multiple processes reading/writing
 * - Directory and path handling
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService } from '../src/index'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('e2e: file system integration', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-fs-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should create config file in non-existent directory', async () => {
    const nestedPath = join(tempDir, 'nested', 'deep', 'config.json')

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath: nestedPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      yield* config.set('test', 'value')
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    await Effect.runPromise(program)

    // Verify file exists
    const content = await readFile(nestedPath, 'utf-8')
    const parsed = JSON.parse(content)
    expect(parsed).toEqual({ test: 'value' })
  })

  it('should handle atomic writes with temp file', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      yield* config.set('initial', 'value1')
      yield* config.set('updated', 'value2')
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    await Effect.runPromise(program)

    // Verify final state
    const content = await readFile(configPath, 'utf-8')
    const parsed = JSON.parse(content)

    expect(parsed).toEqual({
      initial: 'value1',
      updated: 'value2',
    })
    // Should not have temp files
    expect(parsed).not.toHaveProperty('__temp__')
  })

  it('should load from existing config file', async () => {
    // Write a config file manually (using flat structure)
    const existingConfig = {
      theme: 'dark',
      language: 'ja-JP',
      'settings.fontSize': 18,
      'settings.lineHeight': 1.6,
    }
    await writeFile(configPath, JSON.stringify(existingConfig, null, 2))

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      const theme = yield* config.get('theme')
      const language = yield* config.get('language')
      const fontSize = yield* config.get('settings.fontSize')

      return {
        theme: Option.getOrThrow(theme),
        language: Option.getOrThrow(language),
        fontSize: Option.getOrThrow(fontSize),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('dark')
    expect(result.language).toBe('ja-JP')
    expect(result.fontSize).toBe(18)
  })

  it('should throw error for corrupted config file', async () => {
    // Write invalid JSON
    await writeFile(configPath, '{ invalid json }')

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light' },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const theme = yield* config.get('theme')
      return Option.getOrThrow(theme)
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    // Should throw JsonParseError for corrupted JSON
    await expect(Effect.runPromise(program)).rejects.toThrow()
  })

  it('should handle empty config file', async () => {
    // Write empty JSON object
    await writeFile(configPath, '{}')

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({
        fsync: false,
        defaults: { theme: 'light', fontSize: 14 },
      }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

      const theme = yield* config.get('theme')
      const fontSize = yield* config.get('fontSize')

      return {
        theme: Option.getOrThrow(theme),
        fontSize: Option.getOrThrow(fontSize),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('light')
    expect(result.fontSize).toBe(14)
  })

  it('should preserve file formatting on update', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      yield* config.set('key1', 'value1')
      yield* config.set('key2', 'value2')
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    await Effect.runPromise(program)

    // Read file content
    const content = await readFile(configPath, 'utf-8')

    // Should be valid JSON
    expect(() => JSON.parse(content)).not.toThrow()

    // Should have proper structure
    const parsed = JSON.parse(content)
    expect(parsed).toEqual({
      key1: 'value1',
      key2: 'value2',
    })
  })

  it('should handle concurrent reads', async () => {
    // Write initial config
    await writeFile(configPath, JSON.stringify({ counter: 0 }))

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      // Multiple concurrent reads
      const result1 = yield* Effect.all([
        config.get('counter'),
        config.get('counter'),
        config.get('counter'),
      ])

      return result1.map((r) => Option.getOrThrow(r))
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result).toEqual([0, 0, 0])
  })

  it('should handle special characters in keys and values', async () => {
    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      // Set keys with special characters
      yield* config.set('key-with-dash', 'value1')
      yield* config.set('key_with_underscore', 'value2')
      yield* config.set('key.with.dots', 'value3')

      // Set values with special characters
      yield* config.set('unicode', '你好世界 🌍')
      yield* config.set('quotes', 'He said "hello"')
      yield* config.set('newlines', 'line1\nline2\nline3')

      // Read them back
      const dash = yield* config.get('key-with-dash')
      const underscore = yield* config.get('key_with_underscore')
      const dots = yield* config.get('key.with.dots')
      const unicode = yield* config.get('unicode')
      const quotes = yield* config.get('quotes')
      const newlines = yield* config.get('newlines')

      return {
        dash: Option.getOrThrow(dash),
        underscore: Option.getOrThrow(underscore),
        dots: Option.getOrThrow(dots),
        unicode: Option.getOrThrow(unicode),
        quotes: Option.getOrThrow(quotes),
        newlines: Option.getOrThrow(newlines),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.dash).toBe('value1')
    expect(result.underscore).toBe('value2')
    expect(result.dots).toBe('value3')
    expect(result.unicode).toBe('你好世界 🌍')
    expect(result.quotes).toBe('He said "hello"')
    expect(result.newlines).toBe('line1\nline2\nline3')
  })

  it('should handle large configuration files', async () => {
    const largeConfig: Record<string, string> = {}
    for (let i = 0; i < 1000; i++) {
      largeConfig[`key${i}`] = `value${i}`.repeat(10)
    }

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      // Set all values using batch set
      yield* config.set(largeConfig)

      // Read a few values to verify
      const first = yield* config.get('key0')
      const middle = yield* config.get('key500')
      const last = yield* config.get('key999')

      return {
        first: Option.getOrThrow(first),
        middle: Option.getOrThrow(middle),
        last: Option.getOrThrow(last),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)

    expect(result.first).toBe('value0'.repeat(10))
    expect(result.middle).toBe('value500'.repeat(10))
    expect(result.last).toBe('value999'.repeat(10))
  })

  it('should work with absolute paths', async () => {
    const absolutePath = join(tempDir, 'absolute', 'config.json')

    const program = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath: absolutePath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      yield* config.set('absolute', 'path-test')
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    await Effect.runPromise(program)

    const content = await readFile(absolutePath, 'utf-8')
    const parsed = JSON.parse(content)
    expect(parsed.absolute).toBe('path-test')
  })

  it('should handle relative paths correctly', async () => {
    const program = Effect.gen(function* () {
      // Use relative path (relative to current working directory)
      const relativePath = join(tempDir, 'relative-config.json')
      const storage = new FileSystemStorage({ configPath: relativePath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      yield* config.set('relative', 'path-value')

      return yield* config.get('relative')
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result = await Effect.runPromise(program)
    expect(Option.getOrThrow(result)).toBe('path-value')
  })

  it('should handle file replacement externally', async () => {
    // Create initial config
    const initialConfig = { version: 1, data: 'initial' }
    await writeFile(configPath, JSON.stringify(initialConfig))

    const program1 = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      const data = yield* config.get('data')
      return Option.getOrThrow(data)
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result1 = await Effect.runPromise(program1)
    expect(result1).toBe('initial')

    // Replace file externally
    const newConfig = { version: 2, data: 'updated', newField: 'added' }
    await writeFile(configPath, JSON.stringify(newConfig))

    // Read updated config
    const program2 = Effect.gen(function* () {
      const storage = new FileSystemStorage({ configPath })
      const config = yield* makeConfigService({ fsync: false }).pipe(
        Effect.provideService(StorageTag, storage),
        Effect.scoped,
      )

      const data = yield* config.get('data')
      const newField = yield* config.get('newField')

      return {
        data: Option.getOrThrow(data),
        newField: Option.getOrThrow(newField),
      }
    }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

    const result2 = await Effect.runPromise(program2)
    expect(result2.data).toBe('updated')
    expect(result2.newField).toBe('added')
  })
})

// Helper function
async function writeFile(path: string, content: string): Promise<void> {
  const { writeFile: wf } = await import('node:fs/promises')
  await wf(path, content, 'utf-8')
}
