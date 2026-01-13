import type { ConfigOptions, Storage } from '../types'
import type { ConfigError } from '../errors'
import {
  makeBrowserStorage,
  type BrowserStorageConfig,
  type WebStorage,
} from './BrowserStorage'
import {
  BrowserStorageUnavailableError,
  BrowserStorageQuotaExceededError,
  BrowserStorageAccessDeniedError,
} from '../errors'
import { StorageTag } from '../types'

import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

/**
 * LocalStorage 配置接口
 */
export interface LocalStorageConfig {
  /** 存储键名，用于标识配置在 localStorage 中的键 */
  readonly storageKey: string
}

/**
 * 获取 localStorage 实例
 *
 * 检查浏览器环境并返回可用的 localStorage 实例。
 *
 * @returns localStorage 实例
 */
const getLocalStorage = (): Effect.Effect<WebStorage, ConfigError> => {
  return Effect.try({
    try: () => {
      // 检查是否在浏览器环境中（通过 typeof 检查全局对象）
      const globalWindow = typeof globalThis !== 'undefined' ? globalThis : undefined
      const hasWindow = globalWindow && typeof (globalWindow as any).localStorage !== 'undefined'

      if (!hasWindow) {
        throw new BrowserStorageUnavailableError({
          message: '浏览器环境不可用，无法访问 localStorage API',
          storageType: 'localStorage',
          cause: undefined,
        })
      }

      const storage = (globalWindow as any).localStorage as WebStorage

      // 测试 localStorage 是否真正可用
      try {
        const testKey = '__localStorage_test__'
        storage.setItem(testKey, 'test')
        storage.removeItem(testKey)
      } catch (error) {
        // 通过鸭子类型检测 DOMException
        const err = error as { name?: string; code?: number }
        if (err.code === 22 || err.name === 'QuotaExceededError') {
          throw new BrowserStorageQuotaExceededError({
            message: 'localStorage 配额已满或被禁用',
            storageType: 'localStorage',
            cause: error,
          })
        }
        if (err.code === 18 || err.name === 'SecurityError') {
          throw new BrowserStorageAccessDeniedError({
            message: 'localStorage 访问被拒绝（可能在隐私模式下）',
            storageType: 'localStorage',
            cause: error,
          })
        }
        throw new BrowserStorageUnavailableError({
          message: '无法访问 localStorage',
          storageType: 'localStorage',
          cause: error,
        })
      }

      return storage
    },
    catch: (error) => error as ConfigError,
  })
}

/**
 * LocalStorage 存储实现
 *
 * 使用浏览器的 localStorage API 作为配置存储后端。
 *
 * **特点**：
 * - 数据持久化存储，除非用户手动清除浏览器数据
 * - 同源（same-origin）的所有标签页和窗口共享数据
 * - 存储空间限制通常为 5-10MB
 * - 只能存储字符串，自动进行 JSON 序列化/反序列化
 * - 支持 Schema 验证和数据迁移
 *
 * **注意**：
 * - 不支持加密（浏览器环境建议使用其他加密机制）
 * - localStorage 是同步 API，但通常操作很快
 * - 在隐私模式（无痕模式）下，localStorage 可能被禁用
 * - watch 功能暂不可用（需要在浏览器环境中直接使用 storage 事件）
 *
 * @example
 * ```ts
 * import { LocalStorageLive } from './storage'
 * import { Schema } from '@effect/schema'
 *
 * // 定义配置类型
 * interface Config {
 *   theme: 'light' | 'dark'
 *   fontSize: number
 * }
 *
 * const ConfigSchema = Schema.Struct({
 *   theme: Schema.Literal('light', 'dark'),
 *   fontSize: Schema.Number,
 * })
 *
 * // 创建 Layer
 * const storageLayer = LocalStorageLive<Config>({
 *   storageKey: 'my-app-config',
 *   schema: ConfigSchema,
 *   configName: 'my-app',
 * })
 *
 * // 使用
 * const program = Effect.gen(function* () {
 *   const storage = yield* StorageTag
 *   const config = yield* storage.load(
 *     { theme: 'light', fontSize: 14 },
 *     ConfigSchema
 *   )
 *   console.log(config)
 * })
 *
 * program.pipe(
 *   Effect.provide(storageLayer),
 *   Effect.runPromise
 * )
 * ```
 */

/**
 * 创建 LocalStorage 存储服务的 Layer
 *
 * @template T - 配置类型
 * @param options - 配置选项
 * @returns 存储服务的 Layer
 *
 * @example
 * ```ts
 * const storageLayer = LocalStorageLive<MyConfig>({
 *   storageKey: 'my-app-config',
 *   schema: MyConfigSchema,
 *   configName: 'my-app',
 * })
 * ```
 */
export const LocalStorageLive = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<StorageTag, never, never> =>
  Layer.effect(
    StorageTag,
    Effect.sync(() => {
      const storageKey = options.configName ?? 'app-config'
      const config: BrowserStorageConfig = {
        storageKey,
        storageType: 'localStorage',
      }

      return makeBrowserStorage<T>(config, getLocalStorage)
    }),
  )
