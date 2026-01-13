/**
 * 高级用法示例 6: 存储抽象层
 *
 * 展示如何使用存储抽象层
 *
 * 注意：此示例主要展示 MemoryStorage 的使用。
 * 实际项目中，FileSystemStorage 会将配置持久化到文件系统。
 */

import {
  MemoryStorage,
  StorageTag,
  makeConfigService,
} from '../../src/index.ts'
import * as Effect from 'effect/Effect'

// 示例 1: 基本的内存存储
const storage1 = new MemoryStorage()

const basicStorage = makeConfigService({
  defaults: {
    theme: 'dark',
    language: 'zh-CN',
  },
}).pipe(
  Effect.provideService(StorageTag, storage1),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 6a: 基本内存存储 ===\n')

    console.log('1. 设置配置...')
    yield* config.set('theme', 'light')
    yield* config.set('language', 'en-US')
    console.log('✓ 配置已保存到内存存储\n')

    const theme = yield* config.get('theme')
    console.log(`2. 读取配置: theme = ${theme.value}\n`)

    console.log('提示: 在实际项目中使用 FileSystemStorage 会持久化到文件系统\n')
  })),
)

// 示例 2: 带初始配置的内存存储
const storage2 = new MemoryStorage({
  initialConfig: {
    theme: 'light',
    fontSize: 14,
    notifications: true,
  },
})

const storageWithInitialConfig = makeConfigService({}).pipe(
  Effect.provideService(StorageTag, storage2),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 6b: 带初始配置的内存存储 ===\n')

    console.log('1. 读取初始配置（从内存）...')
    const theme = yield* config.get('theme')
    const fontSize = yield* config.get('fontSize')
    console.log(`theme: ${theme.value}`)
    console.log(`fontSize: ${fontSize.value}\n`)

    console.log('2. 修改配置...')
    yield* config.set('theme', 'dark')
    yield* config.set('fontSize', 16)
    console.log('✓ 内存配置已更新\n')

    const newTheme = yield* config.get('theme')
    console.log(`3. 读取新配置: theme = ${newTheme.value}\n`)

    console.log('提示: 内存存储不会持久化到文件')
    console.log('适合用于测试和临时数据\n')
  })),
)

// 示例 3: 直接使用存储抽象层
const storage3 = new MemoryStorage()

const directStorageUsage = Effect.gen(function* () {
  console.log('=== 高级示例 6c: 直接使用存储层 ===\n')

  const storage = yield* StorageTag

  console.log('1. 直接加载配置...')
  const config = yield* storage.load(
    {},
    undefined,
    {
      theme: 'dark',
      language: 'zh-CN',
    },
  )
  console.log('✓ 配置已加载')
  console.log(JSON.stringify(config, null, 2))
  console.log('')

  console.log('2. 直接保存配置...')
  yield* storage.save({
    theme: 'light',
    language: 'en-US',
    timestamp: Date.now(),
  })
  console.log('✓ 配置已保存\n')

  console.log('3. 再次加载...')
  const config2 = yield* storage.load({})
  console.log('✓ 配置已加载')
  console.log(JSON.stringify(config2, null, 2))
  console.log('')
}).pipe(
  Effect.provideService(StorageTag, storage3),
)

// 示例 4: 多个配置服务使用不同的存储
const storage4a = new MemoryStorage({
  initialConfig: { name: 'App1', storage: 'memory1' },
})

const storage4b = new MemoryStorage({
  initialConfig: { name: 'App2', storage: 'memory2' },
})

const multipleStorages = Effect.gen(function* () {
  console.log('=== 高级示例 6d: 多个配置服务使用不同存储 ===\n')

  // 配置 1: 使用第一个存储
  const config1 = yield* makeConfigService({
    defaults: { name: 'App1', storage: 'memory1' },
  })

  console.log('1. App1 (第一个存储)...')
  yield* config1.set('version', '1.0.0')
  const name1 = yield* config1.get('name')
  console.log(`   ${name1.value}: v1.0.0\n`)

  // 配置 2: 使用第二个存储
  const config2 = yield* makeConfigService({})

  console.log('2. App2 (第二个存储)...')
  yield* config2.set('version', '2.0.0')
  const name2 = yield* config2.get('name')
  console.log(`   ${name2.value}: v2.0.0\n`)

  console.log('提示: 可以在不同的 Effect 中使用不同的存储后端\n')
}).pipe(
  // First provide storage4a for config1
  Effect.provideService(StorageTag, storage4a),
  // Then use a nested scope for config2 with storage4b
  Effect.flatMap(() => Effect.gen(function* () {
    const config2 = yield* makeConfigService({})
    yield* config2.set('version', '2.0.0')
    const name2 = yield* config2.get('name')
    console.log(`   ${name2.value}: v2.0.0\n`)
    console.log('提示: 可以在不同的 Effect 中使用不同的存储后端\n')
  }).pipe(Effect.provideService(StorageTag, storage4b))),
)

// 运行所有示例
const program = Effect.gen(function* () {
  yield* basicStorage
  yield* Effect.sleep('500 millis')

  yield* storageWithInitialConfig
  yield* Effect.sleep('500 millis')

  yield* directStorageUsage
  yield* Effect.sleep('500 millis')

  yield* multipleStorages
})

Effect.runPromise(program)
