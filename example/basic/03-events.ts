/**
 * 基础用法示例 3: 事件监听
 *
 * 展示如何监听配置变化事件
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
    defaults: {
      theme: 'light',
      language: 'en-US',
    },
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== 示例 3: 事件监听 ===\n')

      // 监听单个键的变化
      console.log('1. 监听单个键的变化 (theme)...')
      const unsubscribeTheme = yield* config.onChange(
        'theme',
        (newValue, oldValue) => {
          console.log(`[事件] theme 从 "${oldValue}" 变为 "${newValue}"`)
        },
      )
      console.log('✓ 已注册 theme 监听器\n')

      // 监听所有键的变化
      console.log('2. 监听所有键的变化...')
      const unsubscribeAll = yield* config.onAnyChange((event) => {
        console.log(
          `[事件] 配置变化: ${event.key} = "${event.oldValue}" → "${event.newValue}"`,
        )
      })
      console.log('✓ 已注册全局监听器\n')

      // 触发一些变化
      console.log('3. 触发配置变化...')
      yield* config.set('theme', 'dark')
      yield* Effect.sleep('100 millis')
      yield* config.set('language', 'zh-CN')
      yield* Effect.sleep('100 millis')
      yield* config.set('theme', 'light')
      yield* Effect.sleep('100 millis')

      console.log('\n4. 取消监听...')
      yield* unsubscribeTheme
      console.log('✓ 已取消 theme 监听器')

      // 再次修改，不会触发 theme 监听器
      console.log('\n5. 修改 theme（已取消监听，不会有事件）...')
      yield* config.set('theme', 'dim')
      yield* Effect.sleep('100 millis')

      // 全局监听器仍在工作
      console.log('\n6. 清理所有监听器...')
      yield* unsubscribeAll
      console.log('✓ 已取消全局监听器\n')
    })),
  ),
)
