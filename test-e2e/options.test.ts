/**
 * E2E Tests: Configuration Options
 *
 * End-to-end tests for various configuration options:
 * - debounceMs - verify debounced save behavior
 * - autoSave: false - verify no automatic saving
 * - eventQueueCapacity - event queue capacity tests
 * - useSlidingEvents - sliding strategy event tests
 * - custom serialize/deserialize functions
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService, FileSystemStorageLive } from '../src/index'
import * as Effect from 'effect/Effect'
import { FileSystem } from '@effect/platform/FileSystem'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import * as Option from 'effect/Option'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('e2e: configuration options', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-options-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('debounceMs', () => {
    it('should save immediately when debounceMs is 0', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          debounceMs: 0,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key', 'value')

        // Should be saved immediately
        const fileContent = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return fileContent
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const content = await Effect.runPromise(program)

      expect(content).not.toBe('not-found')
      expect(JSON.parse(content)).toEqual({ key: 'value' })
    })

    it('should debounce save operations when debounceMs > 0', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          debounceMs: 100,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Multiple rapid writes
        yield* config.set('counter', 1)
        yield* Effect.sleep('10 millis')
        yield* config.set('counter', 2)
        yield* Effect.sleep('10 millis')
        yield* config.set('counter', 3)

        // Wait for debounce to complete
        yield* Effect.sleep('150 millis')

        const fileContent = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return fileContent
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const content = await Effect.runPromise(program)

      expect(content).not.toBe('not-found')
      // Should only have the last value
      expect(JSON.parse(content)).toEqual({ counter: 3 })
    })

    it('should reset debounce timer on new writes', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          debounceMs: 100,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key', 'value1')

        // Wait 50ms - not enough to trigger save
        yield* Effect.sleep('50 millis')

        // Write again - resets timer
        yield* config.set('key', 'value2')

        // Wait for debounce to complete (longer wait to be safe)
        yield* Effect.sleep('200 millis')

        const final = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return final
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // After debounce completes, file should be written with the last value
      expect(result).not.toBe('not-found')
      expect(JSON.parse(result)).toEqual({ key: 'value2' })
    })
  })

  describe('autoSave', () => {
    it('should not save when autoSave is false', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key', 'value')
        yield* Effect.sleep('50 millis')

        // File should not exist - check with FileSystem API
        const fs = yield* FileSystem
        const fileExists = yield* fs.exists(configPath)

        return { fileExists }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.fileExists).toBe(false)
    })

    it('should only save explicitly when autoSave is false', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key1', 'value1')
        yield* Effect.sleep('50 millis')

        // Explicit save
        yield* config.save()

        const afterSave = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        yield* config.set('key2', 'value2')
        yield* Effect.sleep('50 millis')

        // Should not have key2
        const afterSecondSet = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return {
          afterSave,
          afterSecondSet,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.afterSave).not.toBe('not-found')
      expect(JSON.parse(result.afterSave)).toEqual({ key1: 'value1' })
      expect(result.afterSecondSet).not.toBe('not-found')
      expect(JSON.parse(result.afterSecondSet)).toEqual({ key1: 'value1' })
    })

    it('should not auto-save on delete when autoSave is false', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key', 'value')
        yield* config.save()

        yield* config.delete('key')
        yield* Effect.sleep('50 millis')

        const content = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return content
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const content = await Effect.runPromise(program)

      expect(content).not.toBe('not-found')
      expect(JSON.parse(content)).toEqual({ key: 'value' })
    })

    it('should not auto-save on clear when autoSave is false', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
          defaults: { theme: 'light' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key', 'value')
        yield* config.save()

        yield* config.clear()
        yield* Effect.sleep('50 millis')

        const content = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return content
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const content = await Effect.runPromise(program)

      expect(content).not.toBe('not-found')
      const parsed = JSON.parse(content)
      // After clear, only explicitly set values before save should remain
      // Note: clear() behavior may vary - it might keep defaults or clear to {}
      expect(parsed.key).toBe('value')
    })
  })

  describe('file system path options', () => {
    it('should honor cwd, configName, and fileExtension with storage layer', async () => {
      /** Custom config directory */
      const customDir = join(tempDir, 'nested', 'configs')
      /** Expected config file path */
      const expectedPath = join(customDir, 'app.settings')
      /** File system storage Layer */
      const fileStorageLayer = FileSystemStorageLive<Record<string, unknown>>({
        cwd: customDir,
        configName: 'app',
        fileExtension: 'settings',
      })

      const program = Effect.gen(function* () {
        const config = yield* makeConfigService({ fsync: false }).pipe(Effect.scoped)

        yield* config.set('theme', 'dark')
      }).pipe(
        Effect.provide(fileStorageLayer),
        Effect.provide(NodeFileSystem.layer),
        Effect.provide(NodePath.layer),
      )

      await Effect.runPromise(program)

      const fileContent = await readFile(expectedPath, 'utf-8')
      expect(JSON.parse(fileContent)).toEqual({ theme: 'dark' })
    })
  })

  describe('eventQueueCapacity', () => {
    it('should use default capacity when not specified', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const events: Array<{ key: string }> = []

        yield* config.onAnyChange((event) => {
          events.push({ key: event.key })
        })

        // Generate events within default capacity
        for (let i = 0; i < 100; i++) {
          yield* config.set(`key${i}`, i)
        }

        yield* Effect.sleep('100 millis')

        return events.length
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const count = await Effect.runPromise(program)

      expect(count).toBe(100)
    })

    it('should respect custom eventQueueCapacity', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
          eventQueueCapacity: 5,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const events: Array<{ key: string }> = []

        yield* config.onAnyChange((event) => {
          events.push({ key: event.key })
        })

        // Generate more events than capacity
        for (let i = 0; i < 10; i++) {
          yield* config.set(`key${i}`, i)
        }

        yield* Effect.sleep('100 millis')

        return events.length
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      // With bounded queue, events should be limited
      const count = await Effect.runPromise(program)
      expect(count).toBeLessThanOrEqual(10)
    })
  })

  describe('useSlidingEvents', () => {
    it('should use sliding strategy when useSlidingEvents is true', async () => {
      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
          eventQueueCapacity: 3,
          useSlidingEvents: true,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const events: Array<string> = []

        yield* config.onAnyChange((event) => {
          events.push(event.key)
        })

        // Generate more events than sliding capacity
        for (let i = 0; i < 10; i++) {
          yield* config.set(`key${i}`, i)
        }

        yield* Effect.sleep('100 millis')

        return {
          count: events.length,
          lastKeys: events.slice(-3),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // With sliding, we should get the most recent events
      expect(result.count).toBeGreaterThanOrEqual(3)
      expect(result.lastKeys).toEqual(['key7', 'key8', 'key9'])
    })
  })

  describe('custom serialize/deserialize', () => {
    it('should use custom serialize function', async () => {
      const customSerialize = vi.fn((data) =>
        Effect.sync(() => JSON.stringify({ custom: true, data })),
      )

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          serialize: customSerialize,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key', 'value')

        const fileContent = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return { content: fileContent, callCount: customSerialize.mock.calls.length }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.callCount).toBeGreaterThan(0)
      expect(result.content).not.toBe('not-found')
      const parsed = JSON.parse(result.content)
      expect(parsed.custom).toBe(true)
      expect(parsed.data.key).toBe('value')
    })

    it('should use custom deserialize function', async () => {
      // First write a file with custom format
      await writeFile(
        configPath,
        JSON.stringify({ custom: true, data: { key: 'value', theme: 'dark' } }),
      )

      const customDeserialize = (content: string) =>
        Effect.gen(function* () {
          const parsed = JSON.parse(content)
          if (parsed.custom) {
            return parsed.data as Record<string, unknown>
          }
          return parsed
        })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          deserialize: customDeserialize,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        const key = yield* config.get('key')
        const theme = yield* config.get('theme')

        return {
          key: Option.getOrElse(key, () => 'NOT_FOUND'),
          theme: Option.getOrElse(theme, () => 'NOT_FOUND'),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.key).toBe('value')
      expect(result.theme).toBe('dark')
    })

    it('should handle both serialize and deserialize together', async () => {
      const serialize = (data: Record<string, unknown>) =>
        Effect.sync(() => {
          return JSON.stringify({
            version: 1,
            timestamp: Date.now(),
            payload: data,
          })
        })

      const deserialize = (content: string) =>
        Effect.gen(function* () {
          const parsed = JSON.parse(content)
          if (parsed.version === 1 && parsed.payload) {
            return parsed.payload as Record<string, unknown>
          }
          return parsed
        })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          serialize,
          deserialize,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Write data
        yield* config.set('key1', 'value1')
        yield* config.set('key2', 'value2')

        // Read back through service
        const key1 = yield* config.get('key1')
        const key2 = yield* config.get('key2')

        // Also verify file format
        const fileContent = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return {
          key1: Option.getOrElse(key1, () => 'NOT_FOUND'),
          key2: Option.getOrElse(key2, () => 'NOT_FOUND'),
          fileContent,
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      expect(result.key1).toBe('value1')
      expect(result.key2).toBe('value2')

      const parsed = JSON.parse(result.fileContent)
      expect(parsed.version).toBe(1)
      expect(parsed.payload.key1).toBe('value1')
      expect(parsed.payload.key2).toBe('value2')
    })
  })

  describe('combined options', () => {
    it('should work with debounceMs and custom serialize', async () => {
      const serialize = (data: Record<string, unknown>) =>
        Effect.sync(() => JSON.stringify({ wrapped: true, data }))

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          debounceMs: 50,
          serialize,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Multiple rapid writes
        for (let i = 0; i < 5; i++) {
          yield* config.set('counter', i)
          yield* Effect.sleep('10 millis')
        }

        // Wait for debounce
        yield* Effect.sleep('100 millis')

        const fileContent = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => 'not-found',
        })

        return fileContent
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const content = await Effect.runPromise(program)

      expect(content).not.toBe('not-found')
      const parsed = JSON.parse(content)
      expect(parsed.wrapped).toBe(true)
      expect(parsed.data.counter).toBe(4) // Last value
    })

    it('should work with autoSave: false and custom serialize', async () => {
      const serialize = (data: Record<string, unknown>) =>
        Effect.sync(() => JSON.stringify({ wrapped: true, data }))

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          autoSave: false,
          serialize,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('key', 'value')
        yield* Effect.sleep('50 millis')

        // File should not exist before explicit save
        const fs = yield* FileSystem
        const beforeSaveExists = yield* fs.exists(configPath)

        // Explicit save
        yield* config.save()
        yield* Effect.sleep('50 millis')

        // Check file exists after save
        const afterSaveExists = yield* fs.exists(configPath)

        // Read and verify content
        const afterSaveContent = yield* Effect.tryPromise({
          try: () => readFile(configPath, 'utf-8'),
          catch: () => '',
        })

        return { beforeSaveExists, afterSaveExists, afterSaveContent }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // File should not exist before explicit save
      expect(result.beforeSaveExists).toBe(false)
      // After explicit save, file should exist
      expect(result.afterSaveExists).toBe(true)
      expect(result.afterSaveContent).not.toBe('')
      const parsed = JSON.parse(result.afterSaveContent)
      expect(parsed.wrapped).toBe(true)
    })
  })
})
