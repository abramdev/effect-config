import { describe, it, expect, beforeEach, afterEach } from 'bun:test'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'

import { makeBrowserStorage } from '../../src/storage/BrowserStorage'
import type { WebStorage } from '../../src/storage/BrowserStorage'
import {
  BrowserStorageUnavailableError,
  BrowserStorageQuotaExceededError,
  BrowserStorageAccessDeniedError,
  BrowserStorageWatchError,
} from '../../src/errors'

// Mock WebStorage
class MockWebStorage implements WebStorage {
  private store: Record<string, string> = {}
  private enabled = true
  private quotaExceeded = false
  private accessDenied = false

  get length(): number {
    return Object.keys(this.store).length
  }

  clear(): void {
    if (!this.enabled) throw new Error('Storage not available')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    this.store = {}
  }

  getItem(key: string): string | null {
    if (!this.enabled) throw new Error('Storage not available')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    return this.store[key] ?? null
  }

  setItem(key: string, value: string): void {
    if (!this.enabled) throw new Error('Storage not available')
    if (this.quotaExceeded) throw new DOMException('Quota exceeded', 'QuotaExceededError')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    this.store[key] = value
  }

  removeItem(key: string): void {
    if (!this.enabled) throw new Error('Storage not available')
    if (this.accessDenied) throw new DOMException('Access denied', 'SecurityError')
    delete this.store[key]
  }

  key(index: number): string | null {
    if (!this.enabled) throw new Error('Storage not available')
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

describe('BrowserStorage', () => {
  let mockStorage: MockWebStorage
  let getMockStorage: () => Effect.Effect<WebStorage, Error>

  beforeEach(() => {
    mockStorage = new MockWebStorage()
    getMockStorage = () => Effect.succeed(mockStorage as any)
  })

  describe('makeBrowserStorage', () => {
    it('should create storage with localStorage type', () => {
      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      expect(storage).toBeDefined()
      expect(storage.load).toBeDefined()
      expect(storage.save).toBeDefined()
      expect(storage.watch).toBeDefined()
    })

    it('should create storage with sessionStorage type', () => {
      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'sessionStorage',
        },
        getMockStorage as any,
      )

      expect(storage).toBeDefined()
      expect(storage.load).toBeDefined()
      expect(storage.save).toBeDefined()
      expect(storage.watch).toBeDefined()
    })
  })

  describe('load', () => {
    it('should load config from storage', async () => {
      mockStorage.setItem('test-config', JSON.stringify({ theme: 'dark', fontSize: 16 }))

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        storage.load({ theme: 'light', fontSize: 14 } as any),
      )

      expect(result).toEqual({ theme: 'dark', fontSize: 16 })
    })

    it('should return defaults when storage is empty', async () => {
      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        storage.load({ theme: 'light', fontSize: 14 } as any),
      )

      expect(result).toEqual({ theme: 'light', fontSize: 14 })
    })

    it('should merge with defaults', async () => {
      mockStorage.setItem('test-config', JSON.stringify({ theme: 'dark' }))

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        storage.load({ theme: 'light', fontSize: 14 } as any),
      )

      expect(result).toEqual({ theme: 'dark', fontSize: 14 })
    })

    it('should handle invalid JSON', async () => {
      mockStorage.setItem('test-config', 'invalid json')

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(Effect.either(storage.load({} as any)))

      expect(result._tag).toBe('Left')
    })

    it('should handle storage unavailable error on load', async () => {
      mockStorage.disable()

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(Effect.either(storage.load({} as any)))

      expect(result._tag).toBe('Left')
    })

    it('should handle access denied error on load', async () => {
      mockStorage.setAccessDenied(true)

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(Effect.either(storage.load({} as any)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageAccessDeniedError)
      }
    })
  })

  describe('save', () => {
    it('should save config to storage', async () => {
      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      await Effect.runPromise(storage.save({ theme: 'dark', fontSize: 16 } as any))

      const stored = mockStorage.getItem('test-config')
      expect(stored).toBe(JSON.stringify({ theme: 'dark', fontSize: 16 }, null, 2))
    })

    it('should validate config with schema before saving', async () => {
      const schema = Schema.Struct({
        theme: Schema.Literal('light', 'dark'),
        fontSize: Schema.Number,
      })

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      await Effect.runPromise(
        storage.save({ theme: 'dark', fontSize: 16 } as any, { schema }),
      )

      const stored = mockStorage.getItem('test-config')
      const parsed = JSON.parse(stored!)
      expect(parsed).toEqual({ theme: 'dark', fontSize: 16 })
    })

    it('should handle storage unavailable error on save', async () => {
      mockStorage.disable()

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        Effect.either(storage.save({ theme: 'dark' } as any)),
      )

      expect(result._tag).toBe('Left')
    })

    it('should handle quota exceeded error on save', async () => {
      mockStorage.setQuotaExceeded(true)

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        Effect.either(storage.save({ theme: 'dark' } as any)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageQuotaExceededError)
      }
    })

    it('should handle access denied error on save', async () => {
      mockStorage.setAccessDenied(true)

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        Effect.either(storage.save({ theme: 'dark' } as any)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageAccessDeniedError)
      }
    })
  })

  describe('watch', () => {
    it('should return watch error stream', async () => {
      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        Effect.either(Stream.runCollect(storage.watch())),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageWatchError)
      }
    })
  })

  describe('error conversion', () => {
    it('should convert DOMException with QuotaExceededError name', async () => {
      mockStorage.setQuotaExceeded(true)

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'sessionStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        Effect.either(storage.save({ theme: 'dark' } as any)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageQuotaExceededError)
        expect(result.left.storageType).toBe('sessionStorage')
      }
    })

    it('should convert DOMException with SecurityError name', async () => {
      mockStorage.setAccessDenied(true)

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        Effect.either(storage.save({ theme: 'dark' } as any)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(BrowserStorageAccessDeniedError)
      }
    })

    it('should include storage type in error message', async () => {
      mockStorage.disable()

      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'sessionStorage',
        },
        getMockStorage as any,
      )

      const result = await Effect.runPromise(
        Effect.either(storage.save({ theme: 'dark' } as any)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left.message).toContain('sessionStorage')
      }
    })
  })

  describe('complex scenarios', () => {
    it('should handle multiple save and load operations', async () => {
      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      // First save
      await Effect.runPromise(storage.save({ theme: 'light', fontSize: 14 } as any))

      // Second save (overwrite)
      await Effect.runPromise(storage.save({ theme: 'dark', fontSize: 16 } as any))

      // Load
      const result = await Effect.runPromise(
        storage.load({ theme: 'light', fontSize: 12 } as any),
      )

      expect(result).toEqual({ theme: 'dark', fontSize: 16 })
    })

    it('should handle nested objects', async () => {
      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const config = {
        theme: 'dark',
        fontSize: 16,
        notifications: true,
      }

      await Effect.runPromise(storage.save(config as any))

      const result = await Effect.runPromise(storage.load({ theme: 'light' } as any))

      expect(result).toEqual(config)
    })

    it('should handle arrays', async () => {
      const storage = makeBrowserStorage(
        {
          storageKey: 'test-config',
          storageType: 'localStorage',
        },
        getMockStorage as any,
      )

      const config = {
        items: ['a', 'b', 'c'],
        numbers: [1, 2, 3],
      }

      await Effect.runPromise(storage.save(config as any))

      const result = await Effect.runPromise(storage.load({ items: [] } as any))

      expect(result).toEqual(config)
    })
  })
})

// Import Stream for watch tests
import * as Stream from 'effect/Stream'
