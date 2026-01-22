import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'

import { LocalStorageLive } from '../../src/storage/LocalStorage'
import { StorageTag } from '../../src/types'
import {
  BrowserStorageUnavailableError,
  BrowserStorageQuotaExceededError,
  BrowserStorageAccessDeniedError,
  type ConfigError,
} from '../../src/errors'

import { expectSome } from '../../test/test-utils'

// Mock localStorage
class MockLocalStorage {
  private store: Record<string, string> = {}
  private enabled = true
  private quotaExceeded = false
  private accessDenied = false

  get length(): number {
    return Object.keys(this.store).length
  }

  clear(): void {
    if (!this.enabled) throw new Error('localStorage not available')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    this.store = {}
  }

  getItem(key: string): string | null {
    if (!this.enabled) throw new Error('localStorage not available')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    return this.store[key] ?? null
  }

  setItem(key: string, value: string): void {
    if (!this.enabled) throw new Error('localStorage not available')
    if (this.quotaExceeded) throw new DOMException('Quota exceeded', 'QuotaExceededError')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    this.store[key] = value
  }

  removeItem(key: string): void {
    if (!this.enabled) throw new Error('localStorage not available')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    delete this.store[key]
  }

  key(index: number): string | null {
    if (!this.enabled) throw new Error('localStorage not available')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    return Object.keys(this.store)[index] ?? null
  }

  // Test helpers
  disable() {
    this.enabled = false
  }

  enable() {
    this.enabled = true
  }

  setQuotaExceeded(value: boolean) {
    this.quotaExceeded = value
  }

  setAccessDenied(value: boolean) {
    this.accessDenied = value
  }
}

describe('LocalStorage', () => {
  let mockStorage: MockLocalStorage

  beforeEach(() => {
    mockStorage = new MockLocalStorage()
    // @ts-ignore - mock global localStorage
    globalThis.localStorage = mockStorage as any
  })

  afterEach(() => {
    // @ts-ignore - cleanup
    delete globalThis.localStorage
  })

  describe('LocalStorageLive', () => {
    it('should create storage layer', () => {
      const options = {
        configName: 'test-app',
        schema: Schema.Struct({
          theme: Schema.Literal('light', 'dark'),
          fontSize: Schema.Number,
        }),
      } as any

      const layer = LocalStorageLive(options)

      expect(layer).toBeDefined()
    })

    it('should use default config name when not provided', () => {
      const options = {
        schema: Schema.Struct({}),
      } as any

      const layer = LocalStorageLive(options)

      expect(layer).toBeDefined()
    })
  })

  describe('load and save', () => {
    it('should load and save config', async () => {
      const layer = LocalStorageLive({
        configName: 'test-app',
      } as any)

      const program = Effect.gen(function* () {
        const storage = yield* StorageTag

        // Save config
        yield* storage.save({ theme: 'dark', fontSize: 16 } as any)

        // Load config
        const loaded = yield* storage.load({ theme: 'light', fontSize: 14 } as any)

        return loaded
      })

      const result = await Effect.runPromise(Effect.provide(program as any, layer))

      expect(result).toEqual({ theme: 'dark', fontSize: 16 })
    })

    it('should return defaults when storage is empty', async () => {
      const layer = LocalStorageLive({
        configName: 'test-app',
      } as any)

      const program = Effect.gen(function* () {
        const storage = yield* StorageTag

        const loaded = yield* storage.load({ theme: 'light', fontSize: 14 } as any)

        return loaded
      })

      const result = await Effect.runPromise(Effect.provide(program as any, layer))

      expect(result).toEqual({ theme: 'light', fontSize: 14 })
    })

    it('should merge loaded config with defaults', async () => {
      const layer = LocalStorageLive({
        configName: 'test-app',
      } as any)

      const program = Effect.gen(function* () {
        const storage = yield* StorageTag

        // Save partial config
        yield* storage.save({ theme: 'dark' } as any)

        // Load with defaults
        const loaded = yield* storage.load({ theme: 'light', fontSize: 14 } as any)

        return loaded
      })

      const result = await Effect.runPromise(Effect.provide(program as any, layer))

      expect(result).toEqual({ theme: 'dark', fontSize: 14 })
    })
  })

  describe('error handling', () => {
    it('should fail when localStorage is not available', async () => {
      mockStorage.disable()

      const layer = LocalStorageLive({
        configName: 'test-app',
      } as any)

      const program = Effect.gen(function* () {
        const storage = yield* StorageTag
        yield* storage.save({ theme: 'dark' } as any)
      })

      const result = await Effect.runPromise(Effect.either(Effect.provide(program as any, layer)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageUnavailableError)
        expect((result.left as any).storageType).toBe('localStorage')
      }
    })

    it('should handle quota exceeded error', async () => {
      mockStorage.setQuotaExceeded(true)

      const layer = LocalStorageLive({
        configName: 'test-app',
      } as any)

      const program = Effect.gen(function* () {
        const storage = yield* StorageTag
        yield* storage.save({ theme: 'dark' } as any)
      })

      const result = await Effect.runPromise(Effect.either(Effect.provide(program as any, layer)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageQuotaExceededError)
        expect((result.left as any).storageType).toBe('localStorage')
      }
    })

    it('should handle access denied error', async () => {
      mockStorage.setAccessDenied(true)

      const layer = LocalStorageLive({
        configName: 'test-app',
      } as any)

      const program = Effect.gen(function* () {
        const storage = yield* StorageTag
        yield* storage.save({ theme: 'dark' } as any)
      })

      const result = await Effect.runPromise(Effect.either(Effect.provide(program as any, layer)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageAccessDeniedError)
        expect((result.left as any).storageType).toBe('localStorage')
      }
    })
  })

  describe('schema validation', () => {
    it('should validate config on save', async () => {
      const schema = Schema.Struct({
        theme: Schema.Literal('light', 'dark'),
        fontSize: Schema.Number,
      })

      const layer = LocalStorageLive({
        configName: 'test-app',
        schema,
      } as any)

      const program = Effect.gen(function* () {
        const storage = yield* StorageTag

        // Save valid config
        yield* storage.save({ theme: 'dark', fontSize: 16 } as any)

        // Load config
        const loaded = yield* storage.load({ theme: 'light', fontSize: 14 } as any, schema)

        return loaded
      })

      const result = await Effect.runPromise(Effect.provide(program as any, layer))

      expect(result).toEqual({ theme: 'dark', fontSize: 16 })
    })
  })
})
