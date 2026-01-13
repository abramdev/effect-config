/**
 * 高级用法示例 5: 自定义序列化
 *
 * 展示如何使用自定义的序列化和反序列化函数
 *
 * 注意：此示例使用 MemoryStorage（内存存储），数据不会持久化到文件。
 * 实际项目中请使用 FileSystemStorage 进行持久化存储。
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import * as Effect from 'effect/Effect'

// 示例 1: 格式化的 JSON（Pretty Print）
const storage1 = new MemoryStorage()

const prettyJsonSerialization = makeConfigService({
  serialize: (data) => Effect.succeed(JSON.stringify(data, null, 2)),
  deserialize: (data) =>
    Effect.try({
      try: () => JSON.parse(data),
      catch: (error) => new Error(`解析失败: ${String(error)}`),
    }),
  defaults: {
    name: 'MyApp',
    theme: 'dark',
    settings: {
      fontSize: 14,
      wordWrap: true,
    },
  },
}).pipe(
  Effect.provideService(StorageTag, storage1),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 5a: 格式化的 JSON ===\n')

    console.log('1. 设置配置...')
    yield* config.set('name', 'PrettyApp')
    yield* config.set('theme', 'light')
    yield* config.set('settings.fontSize', 16)
    console.log('✓ 配置已保存（格式化的 JSON）\n')

    console.log('提示: 在实际项目中，配置文件会包含格式化的、易读的 JSON\n')

    const name = yield* config.get('name')
    console.log(`2. 读取配置: name = ${name.value}\n`)
  })),
)

// 示例 2: 带注释的 JSON（自定义格式）
const storage2 = new MemoryStorage()

const commentedJsonSerialization = makeConfigService({
  serialize: (data: Record<string, unknown>) =>
    Effect.succeed(
      [
        '// MyApp 配置文件',
        '// 最后修改时间: ' + new Date().toISOString(),
        '// 警告: 请谨慎修改此文件',
        '',
        JSON.stringify(data, null, 2),
      ].join('\n'),
    ),
  deserialize: (text: string) =>
    Effect.try({
      try: () => {
        const lines = text.split('\n')
        const jsonLines = lines.filter(
          (line) => !line.trim().startsWith('//'),
        )
        return JSON.parse(jsonLines.join('\n'))
      },
      catch: (error) => new Error(`解析失败: ${String(error)}`),
    }),
  defaults: {
    theme: 'dark',
    language: 'zh-CN',
  },
}).pipe(
  Effect.provideService(StorageTag, storage2),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 5b: 带注释的配置文件 ===\n')

    console.log('1. 设置配置...')
    yield* config.set('theme', 'light')
    yield* config.set('language', 'en-US')
    console.log('✓ 配置已保存（带注释）\n')

    console.log('提示: 在实际项目中，配置文件顶部会有注释\n')

    const theme = yield* config.get('theme')
    console.log(`2. 读取配置: theme = ${theme.value}\n`)
  })),
)

// 示例 3: Base64 编码的配置
const storage3 = new MemoryStorage()

const base64Serialization = makeConfigService({
  serialize: (data) =>
    Effect.succeed(
      btoa(JSON.stringify(data)),
    ),
  deserialize: (data) =>
    Effect.try({
      try: () => JSON.parse(atob(data)),
      catch: (error) => new Error(`Base64 解码失败: ${String(error)}`),
    }),
  defaults: {
    secret: 'my-secret-data',
    token: 'my-token',
  },
}).pipe(
  Effect.provideService(StorageTag, storage3),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 5c: Base64 编码的配置 ===\n')

    console.log('1. 设置配置...')
    yield* config.set('secret', 'updated-secret')
    yield* config.set('token', 'updated-token')
    console.log('✓ 配置已保存（Base64 编码）\n')

    console.log('提示: 在实际项目中，配置文件会包含 Base64 编码的内容\n')

    const secret = yield* config.get('secret')
    console.log(`2. 读取配置: secret = ${secret.value}\n`)
  })),
)

// 示例 4: 压缩的 JSON（使用简单的压缩模拟）
const storage4 = new MemoryStorage()

const compressedSerialization = makeConfigService({
  serialize: (data: Record<string, unknown>) =>
    Effect.succeed(
      JSON.stringify(data).replace(/\s+/g, ''), // 移除所有空格
    ),
  deserialize: (text: string) =>
    Effect.try({
      try: () => JSON.parse(text),
      catch: (error) => new Error(`解压失败: ${String(error)}`),
    }),
  defaults: {
    data1: 'value1',
    data2: 'value2',
    data3: 'value3',
  },
}).pipe(
  Effect.provideService(StorageTag, storage4),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 5d: 简化的压缩配置 ===\n')

    console.log('1. 设置配置...')
    yield* config.set('data1', 'compressed-data1')
    yield* config.set('data2', 'compressed-data2')
    console.log('✓ 配置已保存（压缩格式）\n')

    const data1 = yield* config.get('data1')
    console.log(`2. 读取配置: data1 = ${data1.value}\n`)
  })),
)

// 运行所有示例
const program = Effect.gen(function* () {
  yield* prettyJsonSerialization
  yield* Effect.sleep('500 millis')

  yield* commentedJsonSerialization
  yield* Effect.sleep('500 millis')

  yield* base64Serialization
  yield* Effect.sleep('500 millis')

  yield* compressedSerialization
})

Effect.runPromise(program)
