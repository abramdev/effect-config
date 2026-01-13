/**
 * 高级用法示例 1: Schema 验证
 *
 * 展示如何使用 @effect/schema 进行配置验证
 *
 * 注意：此示例使用 MemoryStorage（内存存储），数据不会持久化到文件。
 * 实际项目中请使用 FileSystemStorage 进行持久化存储。
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'

// 定义配置 Schema
const AppConfigSchema = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  port: Schema.Number.pipe(Schema.int(), Schema.greaterThan(0), Schema.lessThanOrEqualTo(65535)),
  theme: Schema.Literal('light', 'dark', 'auto'),
  database: Schema.Struct({
    host: Schema.String,
    port: Schema.Number,
    username: Schema.String,
    password: Schema.String,
  }),
  features: Schema.Struct({
    analytics: Schema.Boolean,
    notifications: Schema.Boolean,
    autoUpdate: Schema.Boolean,
  }),
})

type AppConfig = Schema.Schema.Type<typeof AppConfigSchema>

// 创建内存存储实例
const storage = new MemoryStorage()

// 创建并运行配置程序
Effect.runPromise(
  makeConfigService({
    schema: AppConfigSchema,
    defaults: {
      name: 'MyApp',
      version: '1.0.0',
      port: 3000,
      theme: 'dark',
      database: {
        host: 'localhost',
        port: 5432,
        username: 'admin',
        password: 'secret',
      },
      features: {
        analytics: true,
        notifications: true,
        autoUpdate: false,
      },
    },
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== 高级示例 1: Schema 验证 ===\n')

      console.log('1. 设置符合 Schema 的配置...')
      yield* config.set('name', 'MyApplication')
      yield* config.set('port', 8080)
      yield* config.set('theme', 'light')
      console.log('✓ 配置已验证并保存\n')

      console.log('2. 读取配置...')
      const name = yield* config.get('name')
      const port = yield* config.get('port')
      const theme = yield* config.get('theme')
      console.log(`name: ${name.value}`)
      console.log(`port: ${port.value}`)
      console.log(`theme: ${theme.value}\n`)

      console.log('3. 设置嵌套配置...')
      yield* config.set('database.host', 'db.example.com')
      yield* config.set('database.port', 3306)
      yield* config.set('features.analytics', false)
      console.log('✓ 嵌套配置已保存\n')

      console.log('4. 尝试设置无效的端口（会触发验证错误）...')
      const invalidResult = yield* Effect.either(
        config.set('port', -1),
      )
      if (invalidResult._tag === 'Left') {
        console.log(`✓ 验证错误被捕获: ${invalidResult.left.message}\n`)
      }

      console.log('5. 尝试设置无效的主题（会触发验证错误）...')
      const invalidThemeResult = yield* Effect.either(
        config.set('theme', 'invalid'),
      )
      if (invalidThemeResult._tag === 'Left') {
        console.log(`✓ 验证错误被捕获: ${invalidThemeResult.left.message}\n`)
      }

      console.log('6. 验证端口范围...')
      const portResults = [
        yield* Effect.either(config.set('port', 0)),
        yield* Effect.either(config.set('port', 65536)),
        yield* Effect.either(config.set('port', 80)),
      ]
      for (const result of portResults) {
        if (result._tag === 'Left') {
          console.log(`✓ 验证错误: ${result.left.message}`)
        } else {
          console.log(`✓ 端口验证通过`)
        }
      }
      console.log('')
    })),
  ),
)
