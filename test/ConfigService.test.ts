import { describe, it, expect, beforeEach, afterEach } from 'bun:test'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Layer from 'effect/Layer'
import * as FileSystem from '@effect/platform/FileSystem'
import * as Path from '@effect/platform/Path'
import { ConfigTag, ConfigLive, ConfigLayer } from '../src/ConfigService'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import type { ConfigOptions } from '../src/types'

const FileSystemLive = NodeFileSystem.layer
const PathLive = NodePath.layer

const TestConfigLayer = <T extends Record<string, unknown>>(options: ConfigOptions<T>) =>
  Layer.mergeAll(FileSystemLive as any, PathLive as any, ConfigLayer<T>(options) as any) as any

describe('ConfigService', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = `/tmp/config-test-${Date.now()}`
  })

  afterEach(async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const dirExists = yield* fs.exists(tempDir)
        if (dirExists) {
          yield* fs.remove(tempDir, { recursive: true })
        }
      }).pipe(Effect.provide(Layer.mergeAll(FileSystemLive, PathLive))),
    )
  })

  it('应该能够创建和使用配置服务', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('name', 'test')
      const value = yield* config.get('name')

      expect(Option.isSome(value)).toBe(true)
      if (Option.isSome(value)) {
        expect(value.value).toBe('test')
      }
    })

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string }>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该有默认值', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag
      const value = yield* config.get('name')

      expect(Option.isSome(value)).toBe(true)
      if (Option.isSome(value)) {
        expect(value.value).toBe('default')
      }
    })

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string }>({
        defaults: { name: 'default' },
        cwd: tempDir,
      }) as any,
      FileSystemLive as any,
      PathLive as any,
    )

    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该检查键是否存在', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('name', 'test')

      const hasName = yield* config.has('name')
      const hasNonexistent = yield* config.has('nonexistent' as any)

      expect(hasName).toBe(true)
      expect(hasNonexistent).toBe(false)
    })

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string }>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )

    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该删除一个键', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('name', 'test')
      yield* config.delete('name')

      const hasName = yield* config.has('name')
      expect(hasName).toBe(false)
    })

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string }>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )

    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该清空所有值', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('name', 'test')
      yield* config.set('count', 10)
      yield* config.clear()

      const name = yield* config.get('name')
      const count = yield* config.get('count')

      expect(Option.isSome(name)).toBe(true)
      if (Option.isSome(name)) {
        expect(name.value).toBe('default')
      }

      expect(Option.isSome(count)).toBe(true)
      if (Option.isSome(count)) {
        expect(count.value).toBe(0)
      }
    })

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string; count: number }>({
        defaults: { name: 'default', count: 0 },
        cwd: tempDir,
      }) as any,
      FileSystemLive as any,
      PathLive as any,
    )

    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该持久化配置到文件', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path

      yield* config.set('name', 'test')
      yield* config.set('count', 42)

      const configPath = path.join(tempDir, 'config.json')
      const content = yield* fs.readFileString(configPath)
      const parsed = JSON.parse(content)

      expect(parsed.name).toBe('test')
      expect(parsed.count).toBe(42)
    })

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string; count: number }>({
        cwd: tempDir,
      }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该从文件加载配置', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      const name = yield* config.get('name')
      const count = yield* config.get('count')

      expect(Option.isSome(name)).toBe(true)
      if (Option.isSome(name)) {
        expect(name.value).toBe('loaded')
      }

      expect(Option.isSome(count)).toBe(true)
      if (Option.isSome(count)) {
        expect(count.value).toBe(100)
      }
    })

    const fs = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path

        const configPath = path.join(tempDir, 'config.json')
        yield* fs.makeDirectory(tempDir, { recursive: true })
        yield* fs.writeFileString(
          configPath,
          JSON.stringify({ name: 'loaded', count: 100 }, null, 2),
        )

        return fs
      }).pipe(Effect.provide(Layer.merge(FileSystemLive, PathLive))),
    )

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string; count: number }>({
        defaults: { name: 'default', count: 0 },
        cwd: tempDir,
      }) as any,
      FileSystemLive as any,
      PathLive as any,
    )

    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该手动保存配置', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path

      yield* config.set('name', 'test')

      const configPath = path.join(tempDir, 'config.json')
      const contentBefore = yield* fs.exists(configPath)

      expect(contentBefore).toBe(true)

      const content = yield* fs.readFileString(configPath)
      const parsed = JSON.parse(content)

      expect(parsed.name).toBe('test')
    })

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string }>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该从文件重新加载配置', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path

      yield* config.set('name', 'original')

      const configPath = path.join(tempDir, 'config.json')

      yield* fs.writeFileString(
        configPath,
        JSON.stringify({ name: 'reloaded', count: 200 }, null, 2),
      )

      yield* config.reload()

      const name = yield* config.get('name')
      const count = yield* config.get('count')

      expect(Option.isSome(name)).toBe(true)
      if (Option.isSome(name)) {
        expect(name.value).toBe('reloaded')
      }

      expect(Option.isSome(count)).toBe(true)
      if (Option.isSome(count)) {
        expect(count.value).toBe(200)
      }
    })

    const layer = Layer.mergeAll(
      ConfigLayer<{ name: string; count: number }>({
        defaults: { name: 'default', count: 0 },
        cwd: tempDir,
      }) as any,
      FileSystemLive as any,
      PathLive as any,
    )

    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该使用点表示法键存储扁平结构', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path

      yield* config.set('database.host', 'localhost')
      yield* config.set('database.port', 5432)

      const configPath = path.join(tempDir, 'config.json')
      const content = yield* fs.readFileString(configPath)
      const parsed = JSON.parse(content)

      expect(parsed['database.host']).toBe('localhost')
      expect(parsed['database.port']).toBe(5432)
      expect(parsed.database).toBeUndefined()
    })

    const layer = Layer.mergeAll(
      ConfigLayer<any>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该支持数组值', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('tags', ['tag1', 'tag2', 'tag3'])
      yield* config.set('numbers', [1, 2, 3, 4, 5])

      const tags = yield* config.get('tags')
      const numbers = yield* config.get('numbers')

      expect(Option.isSome(tags)).toBe(true)
      if (Option.isSome(tags)) {
        expect(Array.isArray(tags.value)).toBe(true)
        expect(tags.value).toEqual(['tag1', 'tag2', 'tag3'])
      }

      expect(Option.isSome(numbers)).toBe(true)
      if (Option.isSome(numbers)) {
        expect(Array.isArray(numbers.value)).toBe(true)
        expect(numbers.value).toEqual([1, 2, 3, 4, 5])
      }
    })

    const layer = Layer.mergeAll(
      ConfigLayer<any>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该拒绝嵌套对象', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag
      yield* config.set('database', { host: 'localhost', port: 5432 })
    })

    const layer = Layer.mergeAll(
      ConfigLayer<any>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )

    const exit = await Effect.runPromiseExit(program.pipe(Effect.provide(layer)))

    expect(exit._tag).toBe('Failure')
    if (exit._tag === 'Failure') {
      expect(exit.cause._tag).toBe('Fail')
    }
  })

  it('应该支持嵌套点表示法', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('app.config.theme.colors.primary', '#000000')
      yield* config.set('app.config.theme.colors.secondary', '#ffffff')

      const primary = yield* config.get('app.config.theme.colors.primary')
      const secondary = yield* config.get('app.config.theme.colors.secondary')

      expect(Option.isSome(primary)).toBe(true)
      if (Option.isSome(primary)) {
        expect(primary.value).toBe('#000000')
      }

      expect(Option.isSome(secondary)).toBe(true)
      if (Option.isSome(secondary)) {
        expect(secondary.value).toBe('#ffffff')
      }
    })

    const layer = Layer.mergeAll(
      ConfigLayer<any>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该支持 null 值', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('nullableField', null)

      const value = yield* config.get('nullableField')

      expect(Option.isSome(value)).toBe(true)
      if (Option.isSome(value)) {
        expect(value.value).toBeNull()
      }
    })

    const layer = Layer.mergeAll(
      ConfigLayer<any>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该支持布尔值', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('enabled', true)
      yield* config.set('disabled', false)

      const enabled = yield* config.get('enabled')
      const disabled = yield* config.get('disabled')

      expect(Option.isSome(enabled)).toBe(true)
      if (Option.isSome(enabled)) {
        expect(enabled.value).toBe(true)
      }

      expect(Option.isSome(disabled)).toBe(true)
      if (Option.isSome(disabled)) {
        expect(disabled.value).toBe(false)
      }
    })

    const layer = Layer.mergeAll(
      ConfigLayer<any>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该支持加密配置', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path

      yield* config.set('secret', '🔐 加密数据')
      const value = yield* config.get('secret')

      expect(Option.isSome(value)).toBe(true)
      if (Option.isSome(value)) {
        expect(value.value).toBe('🔐 加密数据')
      }

      const configPath = path.join(tempDir, 'config.json')
      const content = yield* fs.readFileString(configPath)
      const parsed = JSON.parse(content)
      expect(parsed.data).toBeDefined()
      expect(parsed.iv).toBeDefined()
      expect(parsed.authTag).toBeDefined()
    })

    const layer = Layer.mergeAll(
      ConfigLayer<any>({
        cwd: tempDir,
        encryptionKey: 'test-encryption-key-32-bytes!!',
      }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })

  it('应该支持 getGroup 获取配置组', async () => {
    const program = Effect.gen(function* () {
      const config = yield* ConfigTag

      yield* config.set('app.name', 'MyApp')
      yield* config.set('app.version', '1.0.0')
      yield* config.set('app.author', 'abramdev')
      yield* config.set('theme.color', 'dark')

      const appConfig = yield* config.getGroup('app')

      expect(appConfig).toEqual({
        name: 'MyApp',
        version: '1.0.0',
        author: 'abramdev',
      })
    })

    const layer = Layer.mergeAll(
      ConfigLayer<any>({ cwd: tempDir }) as any,
      FileSystemLive as any,
      PathLive as any,
    )
    await Effect.runPromise(program.pipe(Effect.provide(layer)))
  })
})
