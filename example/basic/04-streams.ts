/**
 * 基础用法示例 4: Stream API
 *
 * 展示如何使用 Stream API 处理配置变化流
 *
 * 注意：此示例使用 MemoryStorage（内存存储），数据不会持久化到文件。
 * 实际项目中请使用 FileSystemStorage 进行持久化存储。
 */

import { MemoryStorage, StorageTag, makeConfigService } from '../../src/index.ts'
import * as Effect from 'effect/Effect'
import * as Stream from 'effect/Stream'
import * as Fiber from 'effect/Fiber'

// 创建内存存储实例
const storage = new MemoryStorage()

// 创建并运行配置程序
Effect.runPromise(
  makeConfigService({
    defaults: {
      counter: 0,
      theme: 'light',
    },
  }).pipe(
    Effect.provideService(StorageTag, storage),
    Effect.scoped,
    Effect.flatMap((config) => Effect.gen(function* () {
      console.log('=== 示例 4: Stream API ===\n')

      // 示例 1: 监听单个键的 Stream
      console.log('1. 监听单个键的变化流 (theme)...')
      const themeStream = config.onChangeStream('theme')

      const themeProgram = Stream.runForEach(themeStream, (event) =>
        console.log(
          `[Stream] theme 变化: "${event.oldValue}" → "${event.newValue}"`,
        ),
      )

      // 在后台运行 stream 监听
      const themeFiber = yield* Effect.fork(themeProgram)

      // 触发一些变化
      console.log('触发变化...')
      yield* config.set('theme', 'dark')
      yield* Effect.sleep('200 millis')
      yield* config.set('theme', 'light')
      yield* Effect.sleep('200 millis')

      // 示例 2: 监听所有键的 Stream
      console.log('\n2. 监听所有键的变化流...')
      const allStream = config.onAnyChangeStream()

      const allProgram = Stream.runForEach(allStream, (event) =>
        console.log(
          `[Stream] 配置变化: ${event.key} = "${event.oldValue}" → "${event.newValue}"`,
        ),
      )

      const allFiber = yield* Effect.fork(allProgram)

      // 触发更多变化
      console.log('触发变化...')
      yield* config.set('counter', 1)
      yield* Effect.sleep('200 millis')
      yield* config.set('counter', 2)
      yield* Effect.sleep('200 millis')
      yield* config.set('theme', 'dim')
      yield* Effect.sleep('200 millis')

      // 示例 3: 使用 Stream 的其他操作
      console.log('\n3. 使用 Stream 操作（取前 3 个事件）...')
      const limitedStream = Stream.take(allStream, 3)

      const limitedProgram = Stream.runForEach(limitedStream, (event) =>
        console.log(`[Limited Stream] ${event.key}: ${event.newValue}`),
      )

      console.log('触发变化（只显示前 3 个）...')
      yield* limitedProgram
      yield* config.set('counter', 10)
      yield* Effect.sleep('100 millis')
      yield* config.set('counter', 20)
      yield* Effect.sleep('100 millis')
      yield* config.set('counter', 30)
      yield* Effect.sleep('100 millis')
      yield* config.set('counter', 40) // 这个不会被显示
      yield* Effect.sleep('200 millis')

      // 清理
      console.log('\n4. 清理...')
      yield* Fiber.join(themeFiber)
      yield* Fiber.join(allFiber)
      console.log('✓ 所有 fiber 已完成\n')
    })),
  ),
)
