/**
 * E2E Tests: Browser Storage Integration
 *
 * End-to-end tests for browser storage backends:
 * - LocalStorage integration
 * - SessionStorage integration
 * - Cross-tab simulation
 * - Storage quota handling
 * - Storage unavailability handling
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { makeConfigService, LocalStorageLive, SessionStorageLive } from '../src/index'
import * as Schema from 'effect/Schema'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'

// Helper function to unwrap Option values
const unwrapOption = <T>(option: Option.Option<T>): T | undefined =>
  Option.getOrElse(option, () => undefined)

// Mock localStorage implementation
class MockLocalStorage {
  private store: Record<string, string> = {}
  private enabled = true
  private quotaExceeded = false
  private accessDenied = false

  get length(): number {
    this.checkAccess()
    return Object.keys(this.store).length
  }

  clear(): void {
    this.checkAccess()
    this.store = {}
  }

  getItem(key: string): string | null {
    this.checkAccess()
    return this.store[key] ?? null
  }

  setItem(key: string, value: string): void {
    this.checkAccess()
    if (this.quotaExceeded) {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    }
    this.store[key] = value
  }

  removeItem(key: string): void {
    this.checkAccess()
    delete this.store[key]
  }

  key(index: number): string | null {
    this.checkAccess()
    return Object.keys(this.store)[index] ?? null
  }

  private checkAccess(): void {
    if (!this.enabled) {
      throw new Error('localStorage not available')
    }
    if (this.accessDenied) {
      throw new DOMException('Access denied', 'SecurityError')
    }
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

  // For testing direct storage access
  _getStore() {
    return { ...this.store }
  }
}

// Mock sessionStorage (same implementation, different storage)
class MockSessionStorage extends MockLocalStorage {
  // Just inherit the same implementation
  // In a real scenario, sessionStorage has different lifetime semantics
}

describe('e2e: browser storage - LocalStorage', () => {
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

  it('should persist configuration across service instances', async () => {
    const layer = LocalStorageLive({
      configName: 'test-app',
    } as any)

    // Session 1: Write config
    const writeProgram = Effect.gen(function* () {
      const config = yield* makeConfigService({})
      yield* config.set('theme', 'dark')
      yield* config.set('language', 'ja-JP')
      yield* config.set('fontSize', 18)
    }).pipe(Effect.provide(layer), Effect.scoped)

    await Effect.runPromise(writeProgram)

    // Verify localStorage has the data
    const storedData = JSON.parse(mockStorage.getItem('test-app')!)
    expect(storedData).toEqual({
      theme: 'dark',
      language: 'ja-JP',
      fontSize: 18,
    })

    // Session 2: Load config in new service instance
    const readProgram = Effect.gen(function* () {
      const config = yield* makeConfigService({})
      const theme = yield* config.get('theme')
      const language = yield* config.get('language')
      const fontSize = yield* config.get('fontSize')

      return {
        theme: unwrapOption(theme),
        language: unwrapOption(language),
        fontSize: unwrapOption(fontSize),
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(readProgram)

    expect(result.theme).toBe('dark')
    expect(result.language).toBe('ja-JP')
    expect(result.fontSize).toBe(18)
  })

  it('should handle schema validation with LocalStorage', async () => {
    const appSchema = Schema.Struct({
      theme: Schema.Literal('light', 'dark'),
      language: Schema.String,
      fontSize: Schema.Number,
    })

    const layer = LocalStorageLive({
      configName: 'schema-test-app',
      schema: appSchema as any,
    } as any)

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({
        fsync: false,
        schema: appSchema as any,
        defaults: {
          theme: 'light',
          language: 'en-US',
          fontSize: 14,
        },
      })

      // Set valid values
      yield* config.set('theme', 'dark')
      yield* config.set('fontSize', 16)

      const theme = yield* config.get('theme')
      const fontSize = yield* config.get('fontSize')

      return {
        theme: unwrapOption(theme),
        fontSize: unwrapOption(fontSize),
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('dark')
    expect(result.fontSize).toBe(16)
  })

  it('should merge with defaults when partial config stored', async () => {
    const layer = LocalStorageLive({
      configName: 'merge-test-app',
    } as any)

    // First, save partial config
    mockStorage.setItem('merge-test-app', JSON.stringify({ theme: 'dark' }))

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({
        fsync: false,
        defaults: {
          theme: 'light',
          language: 'en-US',
          fontSize: 14,
        },
      })

      const theme = yield* config.get('theme')
      const language = yield* config.get('language')
      const fontSize = yield* config.get('fontSize')

      return {
        theme: unwrapOption(theme),
        language: unwrapOption(language),
        fontSize: unwrapOption(fontSize),
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(program)

    expect(result.theme).toBe('dark') // From storage
    expect(result.language).toBe('en-US') // From defaults
    expect(result.fontSize).toBe(14) // From defaults
  })

  it('should handle delete and clear operations', async () => {
    const layer = LocalStorageLive({
      configName: 'delete-test-app',
    } as any)

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({})

      // Set multiple values
      yield* config.set('key1', 'value1')
      yield* config.set('key2', 'value2')
      yield* config.set('key3', 'value3')

      // Delete one
      yield* config.delete('key2')

      // Check remaining
      const hasKey1 = yield* config.has('key1')
      const hasKey2 = yield* config.has('key2')
      const hasKey3 = yield* config.has('key3')

      // Clear all
      yield* config.clear()

      // After clear, should have defaults
      const hasKey1AfterClear = yield* config.has('key1')

      return {
        hasKey1,
        hasKey2,
        hasKey3,
        hasKey1AfterClear,
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(program)

    expect(result.hasKey1).toBe(true)
    expect(result.hasKey2).toBe(false)
    expect(result.hasKey3).toBe(true)
    expect(result.hasKey1AfterClear).toBe(false)
  })

  it('should handle nested paths', async () => {
    const layer = LocalStorageLive({
      configName: 'nested-test-app',
    } as any)

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({})

      yield* config.set('database.host', 'localhost')
      yield* config.set('database.port', 5432)
      yield* config.set('database.username', 'admin')

      const host = yield* config.get('database.host')
      const port = yield* config.get('database.port')
      const username = yield* config.get('database.username')

      return {
        host: unwrapOption(host),
        port: unwrapOption(port),
        username: unwrapOption(username),
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(program)

    expect(result.host).toBe('localhost')
    expect(result.port).toBe(5432)
    expect(result.username).toBe('admin')
  })

  it('should use custom config name', async () => {
    const layer = LocalStorageLive({
      configName: 'my-custom-app-config',
    } as any)

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({})
      yield* config.set('custom', 'value')
    }).pipe(Effect.provide(layer), Effect.scoped)

    await Effect.runPromise(program)

    // Verify custom key is used
    expect(mockStorage.getItem('my-custom-app-config')).toBeTruthy()
    const data = JSON.parse(mockStorage.getItem('my-custom-app-config')!)
    expect(data).toEqual({ custom: 'value' })
  })
})

describe('e2e: browser storage - SessionStorage', () => {
  let mockStorage: MockSessionStorage

  beforeEach(() => {
    mockStorage = new MockSessionStorage()
    // @ts-ignore - mock global sessionStorage
    globalThis.sessionStorage = mockStorage as any
  })

  afterEach(() => {
    // @ts-ignore - cleanup
    delete globalThis.sessionStorage
  })

  it('should persist configuration within session', async () => {
    const layer = SessionStorageLive({
      configName: 'test-session-app',
    } as any)

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({})

      yield* config.set('sessionData', 'temporary-value')
      yield* config.set('counter', 42)

      const data = yield* config.get('sessionData')
      const counter = yield* config.get('counter')

      return {
        sessionData: unwrapOption(data),
        counter: unwrapOption(counter),
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(program)

    expect(result.sessionData).toBe('temporary-value')
    expect(result.counter).toBe(42)

    // Verify sessionStorage has the data
    const storedData = JSON.parse(mockStorage.getItem('test-session-app')!)
    expect(storedData).toEqual({
      sessionData: 'temporary-value',
      counter: 42,
    })
  })

  it('should handle multiple session apps independently', async () => {
    const layer1 = SessionStorageLive({
      configName: 'app1',
    } as any)

    const layer2 = SessionStorageLive({
      configName: 'app2',
    } as any)

    // App 1
    const program1 = Effect.gen(function* () {
      const config = yield* makeConfigService({})
      yield* config.set('name', 'App 1')
      yield* config.set('version', '1.0.0')
    }).pipe(Effect.provide(layer1), Effect.scoped)

    // App 2
    const program2 = Effect.gen(function* () {
      const config = yield* makeConfigService({})
      yield* config.set('name', 'App 2')
      yield* config.set('version', '2.0.0')
    }).pipe(Effect.provide(layer2), Effect.scoped)

    await Effect.runPromise(Effect.all([program1, program2], { concurrency: 'unbounded' }))

    // Verify separate storage
    const app1Data = JSON.parse(mockStorage.getItem('app1')!)
    const app2Data = JSON.parse(mockStorage.getItem('app2')!)

    expect(app1Data.name).toBe('App 1')
    expect(app1Data.version).toBe('1.0.0')
    expect(app2Data.name).toBe('App 2')
    expect(app2Data.version).toBe('2.0.0')
  })
})

describe('e2e: browser storage - error scenarios', () => {
  describe('localStorage unavailable', () => {
    let mockStorage: MockLocalStorage

    beforeEach(() => {
      mockStorage = new MockLocalStorage()
      // @ts-ignore
      globalThis.localStorage = mockStorage as any
    })

    afterEach(() => {
      // @ts-ignore
      delete globalThis.localStorage
    })

    it('should throw error when localStorage is disabled', async () => {
      // Disable storage
      mockStorage.disable()

      const layer = LocalStorageLive({
        configName: 'unavailable-test',
      } as any)

      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            defaults: { theme: 'light' },
          })

          // Try to get value - should fail when storage is unavailable
          const theme = yield* config.get('theme')
          return theme
        }).pipe(Effect.provide(layer), Effect.scoped),
      )

      const result = await Effect.runPromise(program)

      // Should get an error when localStorage is disabled
      expect(result._tag).toBe('Left')
    })

    it('should throw error when quota is exceeded on write', async () => {
      mockStorage.setQuotaExceeded(true)

      const layer = LocalStorageLive({
        configName: 'quota-test',
      } as any)

      // Service creation may fail when reading from storage fails
      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            defaults: { fallback: 'default' },
          })

          // Try to set when quota is exceeded
          const setResult = yield* Effect.either(config.set('largeData', 'x'.repeat(10000)))

          // Should still be able to get defaults from memory
          const fallback = yield* config.get('fallback')
          return {
            setResult,
            fallback: unwrapOption(fallback),
          }
        }).pipe(Effect.provide(layer), Effect.scoped),
      )

      const result = await Effect.runPromise(program)

      // Should fail either on service creation or on set
      expect(result._tag).toBe('Left')
    })

    it('should throw error when access is denied', async () => {
      mockStorage.setAccessDenied(true)

      const layer = LocalStorageLive({
        configName: 'access-denied-test',
      } as any)

      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            defaults: { theme: 'light' },
          })

          // Try to access when access is denied
          const theme = yield* config.get('theme')
          return theme
        }).pipe(Effect.provide(layer), Effect.scoped),
      )

      const result = await Effect.runPromise(program)

      // Should get an error when access is denied
      expect(result._tag).toBe('Left')
    })
  })

  describe('corrupted data handling', () => {
    let mockStorage: MockLocalStorage

    beforeEach(() => {
      mockStorage = new MockLocalStorage()
      // @ts-ignore
      globalThis.localStorage = mockStorage as any
    })

    afterEach(() => {
      // @ts-ignore
      delete globalThis.localStorage
    })

    it('should throw error for corrupted JSON data', async () => {
      const layer = LocalStorageLive({
        configName: 'corrupted-test',
      } as any)

      // Store invalid JSON
      mockStorage.setItem('corrupted-test', '{ invalid json }')

      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            defaults: { theme: 'light', fontSize: 14 },
          })

          const theme = yield* config.get('theme')
          const fontSize = yield* config.get('fontSize')

          return {
            theme,
            fontSize,
          }
        }).pipe(Effect.provide(layer), Effect.scoped),
      )

      const result = await Effect.runPromise(program)

      // Should get parse error for corrupted data
      expect(result._tag).toBe('Left')
    })

    it('should throw error for empty string in storage', async () => {
      const layer = LocalStorageLive({
        configName: 'empty-test',
      } as any)

      // Store empty string
      mockStorage.setItem('empty-test', '')

      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            defaults: { theme: 'dark' },
          })

          const theme = yield* config.get('theme')
          return theme
        }).pipe(Effect.provide(layer), Effect.scoped),
      )

      const result = await Effect.runPromise(program)

      // Empty string is not valid JSON
      expect(result._tag).toBe('Left')
    })

    it('should handle corrupted data on load', async () => {
      const layer = LocalStorageLive({
        configName: 'overwrite-test',
      } as any)

      // Store invalid JSON
      mockStorage.setItem('overwrite-test', 'corrupted-data')

      // Service creation should fail when storage has corrupted JSON
      const program = Effect.either(
        Effect.gen(function* () {
          const config = yield* makeConfigService({
            defaults: { recovered: 'default' },
          })

          const value = yield* config.get('recovered')
          return unwrapOption(value)
        }).pipe(Effect.provide(layer), Effect.scoped),
      )

      const result = await Effect.runPromise(program)

      // Should fail with parse error
      expect(result._tag).toBe('Left')
    })
  })
})

describe('e2e: browser storage - complex scenarios', () => {
  let mockStorage: MockLocalStorage

  beforeEach(() => {
    mockStorage = new MockLocalStorage()
    // @ts-ignore
    globalThis.localStorage = mockStorage as any
  })

  afterEach(() => {
    // @ts-ignore
    delete globalThis.localStorage
  })

  it('should handle rapid sequential updates', async () => {
    const layer = LocalStorageLive({
      configName: 'rapid-update-test',
    } as any)

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({})

      // Rapid updates
      for (let i = 0; i < 50; i++) {
        yield* config.set(`key${i}`, `value${i}`)
      }

      // Verify last value
      const lastKey = yield* config.get('key49')
      const firstKey = yield* config.get('key0')

      return {
        first: unwrapOption(firstKey),
        last: unwrapOption(lastKey),
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(program)

    expect(result.first).toBe('value0')
    expect(result.last).toBe('value49')

    // Verify storage has all data
    const stored = JSON.parse(mockStorage.getItem('rapid-update-test')!)
    expect(Object.keys(stored).length).toBe(50)
  })

  it('should handle special characters in keys and values', async () => {
    const layer = LocalStorageLive({
      configName: 'special-chars-test',
    } as any)

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({})

      // Keys and values with special characters
      yield* config.set('key-with-dash', 'dash-value')
      yield* config.set('key_with_underscore', 'underscore-value')
      yield* config.set('key.with.dots', 'dots-value')
      yield* config.set('unicode', '你好世界 🌍')
      yield* config.set('quotes', 'He said "hello"')

      const dash = yield* config.get('key-with-dash')
      const unicode = yield* config.get('unicode')
      const quotes = yield* config.get('quotes')

      return {
        dash: unwrapOption(dash),
        unicode: unwrapOption(unicode),
        quotes: unwrapOption(quotes),
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(program)

    expect(result.dash).toBe('dash-value')
    expect(result.unicode).toBe('你好世界 🌍')
    expect(result.quotes).toBe('He said "hello"')
  })

  it('should handle array values', async () => {
    const layer = LocalStorageLive({
      configName: 'complex-values-test',
    } as any)

    const program = Effect.gen(function* () {
      const config = yield* makeConfigService({})

      const arrayValue = ['item1', 'item2', 'item3']
      const nestedValue = 'simple-string-value'

      yield* config.set('items', arrayValue)
      yield* config.set('nested.config.path', nestedValue)

      const items = yield* config.get('items')
      const nestedPath = yield* config.get('nested.config.path')

      return {
        items: unwrapOption(items),
        nestedPath: unwrapOption(nestedPath),
      }
    }).pipe(Effect.provide(layer), Effect.scoped)

    const result = await Effect.runPromise(program)

    expect(result.items).toEqual(['item1', 'item2', 'item3'])
    expect(result.nestedPath).toBe('simple-string-value')
  })
})
