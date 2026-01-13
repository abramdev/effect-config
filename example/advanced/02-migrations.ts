/**
 * 高级用法示例 2: 配置迁移
 *
 * 展示如何使用版本化的配置迁移系统
 *
 * 注意：此示例使用 MemoryStorage（内存存储），数据不会持久化到文件。
 * 实际项目中请使用 FileSystemStorage 进行持久化存储。
 */

import {
  MemoryStorage,
  StorageTag,
  makeConfigService,
  runMigrationsTyped,
  validateMigrationChain,
  type MigrationMap,
} from '../../src/index.ts'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'

// 定义版本化的迁移映射
const migrations: MigrationMap = {
  '1.0.0': {
    schema: Schema.Struct({
      name: Schema.String,
      age: Schema.Number,
      _version: Schema.Literal('1.0.0'),
    }),
  },
  '2.0.0': {
    schema: Schema.Struct({
      username: Schema.String,
      userAge: Schema.Number,
      theme: Schema.Literal('light', 'dark'),
      _version: Schema.Literal('2.0.0'),
    }),
    migrateFrom: (prevData) =>
      Effect.gen(function* () {
        // 验证输入数据
        const v1 = yield* Schema.decodeUnknown(
          Schema.Struct({
            name: Schema.String,
            age: Schema.Number,
            _version: Schema.Literal('1.0.0'),
          }),
        )(prevData)

        // 迁移到新版本
        return {
          username: v1.name,
          userAge: v1.age,
          theme: 'light',
          _version: '2.0.0',
        }
      }),
  },
  '3.0.0': {
    schema: Schema.Struct({
      username: Schema.String,
      userAge: Schema.Number,
      theme: Schema.Literal('light', 'dark'),
      language: Schema.String,
      _version: Schema.Literal('3.0.0'),
    }),
    migrateFrom: (prevData) =>
      Effect.gen(function* () {
        const v2 = yield* Schema.decodeUnknown(
          Schema.Struct({
            username: Schema.String,
            userAge: Schema.Number,
            theme: Schema.Literal('light', 'dark'),
            _version: Schema.Literal('2.0.0'),
          }),
        )(prevData)

        return {
          ...v2,
          language: 'en-US',
          _version: '3.0.0',
        }
      }),
  },
}

// 创建内存存储实例
const storage = new MemoryStorage()

// 创建并运行配置程序
Effect.runPromise(
  makeConfigService({
    configVersion: '3.0.0',
    migrations,
    defaults: {
      username: 'Guest',
      userAge: 0,
      theme: 'light',
      language: 'en-US',
      _version: '3.0.0',
    },
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== 高级示例 2: 配置迁移 ===\n')

      // 1. 验证迁移链
      console.log('1. 验证迁移链...')
      const validation = yield* Effect.either(
        validateMigrationChain(migrations),
      )
      if (validation._tag === 'Left') {
        console.log(`✗ 迁移链无效: ${validation.left.message}`)
        return
      }
      console.log('✓ 迁移链验证通过\n')

      // 2. 模拟从 v1.0.0 迁移到 v3.0.0
      console.log('2. 从 v1.0.0 迁移到 v3.0.0...')
      const oldConfig = {
        name: 'Alice',
        age: 30,
        _version: '1.0.0' as const,
      }

      console.log('原始配置 (v1.0.0):')
      console.log(JSON.stringify(oldConfig, null, 2))
      console.log('')

      const newConfig = yield* runMigrationsTyped(oldConfig, '3.0.0', migrations)

      console.log('迁移后配置 (v3.0.0):')
      console.log(JSON.stringify(newConfig, null, 2))
      console.log('')

      // 3. 类型安全访问
      console.log('3. 类型安全访问新字段...')
      console.log(`username: ${newConfig.username}`)
      console.log(`userAge: ${newConfig.userAge}`)
      console.log(`theme: ${newConfig.theme}`)
      console.log(`language: ${newConfig.language}`)
      console.log('')

      // 4. 直接从 v2.0.0 迁移
      console.log('4. 从 v2.0.0 迁移到 v3.0.0...')
      const v2Config = {
        username: 'Bob',
        userAge: 25,
        theme: 'dark' as const,
        _version: '2.0.0' as const,
      }

      console.log('原始配置 (v2.0.0):')
      console.log(JSON.stringify(v2Config, null, 2))
      console.log('')

      const v3Config = yield* runMigrationsTyped(v2Config, '3.0.0', migrations)

      console.log('迁移后配置 (v3.0.0):')
      console.log(JSON.stringify(v3Config, null, 2))
      console.log('')

      // 5. 使用带迁移的配置服务
      console.log('5. 使用带迁移的配置服务...')
      yield* config.set('username', 'Charlie')
      yield* config.set('userAge', 35)
      console.log('✓ 配置已保存（版本: 3.0.0）\n')
    })),
  ),
)
