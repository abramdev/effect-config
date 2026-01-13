/**
 * 基础用法示例 5: 批量操作
 *
 * 展示如何进行批量配置操作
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
      console.log('=== 示例 5: 批量操作 ===\n')

      // 批量设置配置
      console.log('1. 批量设置配置...')
      yield* config.set({
        'app.name': 'MyApp',
        'app.version': '1.0.0',
        'app.theme': 'dark',
        'user.name': 'Alice',
        'user.email': 'alice@example.com',
        'user.preferences.language': 'zh-CN',
        'user.preferences.fontSize': 14,
        'server.host': 'localhost',
        'server.port': 3000,
        'server.ssl': false,
      })
      console.log('✓ 已批量设置 9 个配置项\n')

      // 读取所有设置的值
      console.log('2. 读取配置值...')
      const appName = yield* config.get('app.name')
      const appVersion = yield* config.get('app.version')
      const userName = yield* config.get('user.name')
      const serverPort = yield* config.get('server.port')

      console.log(`app.name: ${appName.value}`)
      console.log(`app.version: ${appVersion.value}`)
      console.log(`user.name: ${userName.value}`)
      console.log(`server.port: ${serverPort.value}\n`)

      // 批量更新嵌套配置
      console.log('3. 批量更新嵌套配置...')
      yield* config.set({
        'user.preferences.fontSize': 16,
        'user.preferences.theme': 'light',
        'server.port': 8080,
        'server.ssl': true,
      })
      console.log('✓ 已批量更新 4 个配置项\n')

      // 验证更新
      const newFontSize = yield* config.get('user.preferences.fontSize')
      const newServerPort = yield* config.get('server.port')
      console.log(`user.preferences.fontSize: ${newFontSize.value}`)
      console.log(`server.port: ${newServerPort.value}\n`)

      // 使用循环批量设置
      console.log('4. 使用循环批量设置...')
      const items: Record<string, string | number | boolean> = {}
      for (let i = 0; i < 5; i++) {
        items[`item.${i}.name`] = `Item ${i}`
        items[`item.${i}.value`] = i * 10
      }
      yield* config.set(items)
      console.log(`✓ 已批量设置 ${Object.keys(items).length} 个配置项\n`)

      // 检查批量设置的值
      console.log('5. 检查批量设置的值...')
      const item0Name = yield* config.get('item.0.name')
      const item3Value = yield* config.get('item.3.value')
      console.log(`item.0.name: ${item0Name.value}`)
      console.log(`item.3.value: ${item3Value.value}\n`)

      // 清空
      console.log('6. 清空所有配置...')
      yield* config.clear()
      console.log('✓ 配置已清空\n')
    })),
  ),
)
