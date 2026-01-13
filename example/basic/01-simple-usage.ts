/**
 * 基础用法示例 1: 简单的配置服务
 *
 * 展示如何创建一个基础的配置服务，进行读取和写入操作
 *
 * 注意：此示例使用 MemoryStorage（内存存储），数据不会持久化到文件。
 * 实际项目中请使用 FileSystemStorage 进行持久化存储。
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import * as Effect from 'effect/Effect'

// 创建内存存储实例
const storage = new MemoryStorage()

// 创建并运行配置程序
Effect.runPromise(
  makeConfigService({}).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      // 设置配置值
      yield* config.set('theme', 'dark')
      yield* config.set('language', 'zh-CN')
      yield* config.set('fontSize', 14)

      // 读取配置值
      const theme = yield* config.get('theme')
      const language = yield* config.get('language')
      const fontSize = yield* config.get('fontSize')

      console.log(`=== 示例 1: 简单的配置服务 ===`)
      console.log(`1. 配置已设置`)
      console.log(`theme: ${theme.value}`)
      console.log(`language: ${language.value}`)
      console.log(`fontSize: ${fontSize.value}`)

      // 检查配置是否存在
      const hasTheme = yield* config.has('theme')
      const hasMissing = yield* config.has('missingKey')
      console.log(`\n2. 检查配置`)
      console.log(`has 'theme': ${hasTheme}`)
      console.log(`has 'missingKey': ${hasMissing}`)

      // 删除配置
      yield* config.delete('fontSize')
      const hasFontSize = yield* config.has('fontSize')
      console.log(`\n3. 删除后`)
      console.log(`has 'fontSize': ${hasFontSize}`)

      // 清空所有配置
      yield* config.clear()
      const hasThemeAfterClear = yield* config.has('theme')
      console.log(`\n4. 清空后`)
      console.log(`has 'theme': ${hasThemeAfterClear}`)
    })),
  ),
)
