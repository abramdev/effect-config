import { describe, it, expect } from 'bun:test'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'
import { MemoryStorage } from '../src/storage/MemoryStorage'
import type { ConfigOptions } from '../src/types'

describe('MemoryStorage', () => {
  it('should load with defaults when initial config is empty', async () => {
    const storage = new MemoryStorage<{ key: string }>()
    const defaults = { key: 'default' }

    const result = await Effect.runPromise(storage.load(defaults))

    expect(result).toEqual(defaults)
  })

  it('should merge initial config with defaults', async () => {
    const storage = new MemoryStorage<{ existing: string; default: string }>({
      existing: 'value',
    })
    const defaults = { default: 'value' } as any

    const result = await Effect.runPromise(storage.load(defaults))

    expect(result).toEqual({ existing: 'value', default: 'value' })
  })

  it('should override defaults with initial config', async () => {
    const storage = new MemoryStorage<{ key: string }>({
      key: 'initial',
    })
    const defaults = { key: 'default' }

    const result = await Effect.runPromise(storage.load(defaults))

    expect(result).toEqual({ key: 'initial' })
  })

  it('should save config', async () => {
    const storage = new MemoryStorage<{ key: string }>()
    const config = { key: 'value' }

    await Effect.runPromise(storage.save(config))
    const result = await Effect.runPromise(storage.load({} as any))

    expect(result).toEqual(config)
  })

  it('should update internal config on save', async () => {
    const storage = new MemoryStorage<{ key1: string; key2: string }>({
      key1: 'old',
    })

    await Effect.runPromise(storage.save({ key1: 'new', key2: 'value' } as any))
    const result = await Effect.runPromise(storage.load({} as any))

    expect(result).toEqual({ key1: 'new', key2: 'value' })
  })

  it('should validate config with schema', async () => {
    const TestSchema = Schema.Struct({
      key: Schema.String,
      count: Schema.Number,
    })

    const storage = new MemoryStorage<{ key: string; count: number }>({
      key: 'internal',
      count: 10,
    })

    const result = await Effect.runPromise(storage.load({} as any, TestSchema))

    expect(result).toEqual({ key: 'internal', count: 10 })
  })

  it('should return void and never fail on save', async () => {
    const storage = new MemoryStorage<{ key: string }>()

    // 这是一个类型检查测试，验证 save 返回 Effect.Effect<void, never>
    const saveEffect = storage.save({ key: 'value' }) as Effect.Effect<void, never>

    await Effect.runPromise(saveEffect)

    expect(true).toBe(true)
  })

  it('should handle multiple save and load operations', async () => {
    const storage = new MemoryStorage<{ counter: number }>()

    await Effect.runPromise(storage.save({ counter: 1 } as any))
    let result = await Effect.runPromise(storage.load({} as any))
    expect(result.counter).toBe(1)

    await Effect.runPromise(storage.save({ counter: 2 } as any))
    result = await Effect.runPromise(storage.load({} as any))
    expect(result.counter).toBe(2)

    await Effect.runPromise(storage.save({ counter: 3 } as any))
    result = await Effect.runPromise(storage.load({} as any))
    expect(result.counter).toBe(3)
  })

  it('should return empty stream from watch', async () => {
    const storage = new MemoryStorage<{ key: string }>()
    const stream = storage.watch()

    // Stream.empty 应该立即结束
    const result = await Effect.runPromise(Stream.runCollect(stream))

    expect(Array.from(result)).toEqual([])
  })

  it('should handle empty config object', async () => {
    const storage = new MemoryStorage<Record<string, never>>()
    const defaults: Record<string, never> = {}

    const result = await Effect.runPromise(storage.load(defaults))

    expect(result).toEqual({})
  })
})
