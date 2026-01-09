import type { ConfigOptions, ConfigError, Storage } from '../types'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'

/**
 * 内存存储实现
 *
 * 使用内存作为配置存储后端。
 *
 * **注意**：
 * - 数据仅保存在内存中，进程退出后会丢失
 * - 不支持文件监听（watch 方法返回空 Stream）
 * - 不需要任何外部依赖
 * - 适合测试或临时配置场景
 */
export class MemoryStorage<T extends Record<string, unknown>> implements Storage<T> {
  private internalConfig: T

  /**
   * 创建内存存储实例
   *
   * @param initialConfig - 初始配置值（可选）
   */
  constructor(initialConfig?: T) {
    this.internalConfig = (initialConfig ?? {}) as T
  }

  /**
   * 从内存加载配置
   *
   * 直接返回内部存储的配置值。
   *
   * @param defaults - 默认配置值，当内部配置为空时使用
   * @param schema - 可选的配置验证 Schema
   * @param options - 配置选项
   * @returns 内部存储的配置数据
   */
  readonly load = (
    defaults: T,
    schema?: Schema.Schema<T>,
    options?: ConfigOptions<T>,
  ): Effect.Effect<T, ConfigError> => {
    const internalConfig = this.internalConfig

    return Effect.gen(function* () {
      let config = { ...defaults, ...internalConfig }

      if (schema) {
        const decoded = yield* Schema.decodeUnknown(schema)(config)
        config = decoded
      }

      return config
    })
  }

  /**
   * 保存配置到内存
   *
   * 直接更新内部存储的配置值。
   *
   * @param config - 要保存的配置对象
   * @param options - 配置选项
   * @returns 保存操作完成后的 Effect
   */
  readonly save = (config: T, _options?: ConfigOptions<T>): Effect.Effect<void, ConfigError> =>
    Effect.sync(() => {
      this.internalConfig = { ...config }
    })

  /**
   * 监听配置变更
   *
   * **注意**：内存存储不支持文件监听，此方法返回空 Stream。
   *
   * @returns 空的变更事件 Stream
   */
  readonly watch = (): Stream.Stream<never, never, never> => {
    return Stream.empty
  }
}
