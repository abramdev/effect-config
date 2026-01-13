/**
 * 基础用法示例 2: 带选项的配置服务
 *
 * 展示如何使用默认值、防抖、文件监听等选项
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
  makeConfigService({
    // 默认配置值
    defaults: {
      theme: 'light',
      language: 'en-US',
      fontSize: 12,
      notifications: true,
    },

    // 防抖延迟（毫秒），减少频繁的 I/O 操作
    debounceMs: 1000,

    // 事件队列容量
    eventQueueCapacity: 1000,
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== 示例 2: 带选项的配置服务 ===\n')

      console.log('1. 使用默认值初始化配置...')
      // 首次加载时，如果配置文件不存在，会使用默认值
      const theme = yield* config.get('theme')
      const language = yield* config.get('language')
      console.log(`theme (默认值): ${theme.value}`)
      console.log(`language (默认值): ${language.value}\n`)

      console.log('2. 修改配置值（带防抖）...')
      yield* config.set('theme', 'dark')
      yield* config.set('language', 'zh-CN')

      // 由于设置了 debounceMs: 1000，这里等待一下让保存完成
      yield* Effect.sleep('1 second')
      console.log('✓ 配置已保存（带防抖）\n')

      console.log('3. 读取修改后的值...')
      const newTheme = yield* config.get('theme')
      const newLanguage = yield* config.get('language')
      console.log(`theme: ${newTheme.value}`)
      console.log(`language: ${newLanguage.value}\n`)

      console.log('提示: 此示例使用内存存储，配置不会持久化到文件')
    })),
  ),
)
