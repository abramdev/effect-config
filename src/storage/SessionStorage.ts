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
 * SessionStorage 配置接口
 */
export interface SessionStorageConfig {
  /** 存储键名，用于标识配置在 sessionStorage 中的键 */
  readonly storageKey: string
}

/**
 * 获取 sessionStorage 实例
 *
 * 检查浏览器环境并返回可用的 sessionStorage 实例。
 *
 * @returns sessionStorage 实例
 */
const getSessionStorage = (): Effect.Effect<WebStorage, ConfigError> => {
  return Effect.try({
    try: () => {
      // 检查是否在浏览器环境中（通过 typeof 检查全局对象）
      const globalWindow = typeof globalThis !== 'undefined' ? globalThis : undefined
      const hasWindow = globalWindow && typeof (globalWindow as any).sessionStorage !== 'undefined'

      if (!hasWindow) {
        throw new BrowserStorageUnavailableError({
          message: '浏览器环境不可用，无法访问 sessionStorage API',
          storageType: 'sessionStorage',
          cause: undefined,
        })
      }

      const storage = (globalWindow as any).sessionStorage as WebStorage

      // 测试 sessionStorage 是否真正可用
      try {
        const testKey = '__sessionStorage_test__'
        storage.setItem(testKey, 'test')
        storage.removeItem(testKey)
      } catch (error) {
        // 通过鸭子类型检测 DOMException
        const err = error as { name?: string; code?: number }
        if (err.code === 22 || err.name === 'QuotaExceededError') {
          throw new BrowserStorageQuotaExceededError({
            message: 'sessionStorage 配额已满或被禁用',
            storageType: 'sessionStorage',
            cause: error,
          })
        }
        if (err.code === 18 || err.name === 'SecurityError') {
          throw new BrowserStorageAccessDeniedError({
            message: 'sessionStorage 访问被拒绝（可能在隐私模式下）',
            storageType: 'sessionStorage',
            cause: error,
          })
        }
        throw new BrowserStorageUnavailableError({
          message: '无法访问 sessionStorage',
          storageType: 'sessionStorage',
          cause: error,
        })
      }

      return storage
    },
    catch: (error) => error as ConfigError,
  })
}

/**
 * SessionStorage 存储实现
 *
 * 使用浏览器的 sessionStorage API 作为配置存储后端。
 *
 * **特点**：
 * - 数据仅在当前会话（标签页）有效，关闭标签页后清除
 * - 数据仅在创建它们的标签页/窗口中可见
 * - 存储空间限制通常为 5-10MB
 * - 只能存储字符串，自动进行 JSON 序列化/反序列化
 * - 支持 Schema 验证和数据迁移
 *
 * **使用场景**：
 * - 临时会话状态（如向导流程、临时设置）
 * - 页面级别的临时配置
 * - 不需要持久化的临时数据
 * - 隐私敏感的临时数据（关闭后自动清除）
 *
 * **注意**：
 * - 不支持加密（浏览器环境建议使用其他加密机制）
 * - sessionStorage 是同步 API，但通常操作很快
 * - 新标签页/窗口不会继承现有标签页的 sessionStorage
 * - 在隐私模式（无痕模式）下，sessionStorage 可能被禁用
 * - watch 功能暂不可用（需要在浏览器环境中直接使用 storage 事件）
 *
 * @example
 * ```ts
 * import { SessionStorageLive } from './storage'
 * import { Schema } from '@effect/schema'
 *
 * // 定义配置类型
 * interface Config {
 *   wizardStep: number
 *   tempSettings: {
 *     previewMode: boolean
 *   }
 * }
 *
 * const ConfigSchema = Schema.Struct({
 *   wizardStep: Schema.Number,
 *   tempSettings: Schema.Struct({
 *     previewMode: Schema.Boolean,
 *   }),
 * })
 *
 * // 创建 Layer
 * const storageLayer = SessionStorageLive<Config>({
 *   storageKey: 'my-app-session-config',
 *   schema: ConfigSchema,
 *   configName: 'my-app',
 * })
 *
 * // 使用
 * const program = Effect.gen(function* () {
 *   const storage = yield* StorageTag
 *   const config = yield* storage.load(
 *     { wizardStep: 0, tempSettings: { previewMode: false } },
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
 * 创建 SessionStorage 存储服务的 Layer
 *
 * @template T - 配置类型
 * @param options - 配置选项
 * @returns 存储服务的 Layer
 *
 * @example
 * ```ts
 * const storageLayer = SessionStorageLive<MyConfig>({
 *   storageKey: 'my-app-session-config',
 *   schema: MyConfigSchema,
 *   configName: 'my-app',
 * })
 * ```
 */
export const SessionStorageLive = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<StorageTag, never, never> =>
  Layer.effect(
    StorageTag,
    Effect.sync(() => {
      const storageKey = options.configName ?? 'app-config'
      const config: BrowserStorageConfig = {
        storageKey,
        storageType: 'sessionStorage',
      }

      return makeBrowserStorage<T>(config, getSessionStorage)
    }),
  )
