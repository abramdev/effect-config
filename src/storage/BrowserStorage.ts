import type { ConfigOptions, Storage } from '../types'
import type { ConfigError } from '../errors'
import type { WatchEvent } from '@effect/platform/FileSystem'
import {
  BrowserStorageUnavailableError,
  BrowserStorageQuotaExceededError,
  BrowserStorageAccessDeniedError,
  BrowserStorageWatchError,
} from '../errors'
import { parseJsonObject, jsonSerialize } from '../json-utils'
import { validateConfigForSave } from '../validation'
import { configMigrationPipeline } from '../migration'

import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'

/**
 * 浏览器存储类型
 */
export type BrowserStorageType = 'localStorage' | 'sessionStorage'

/**
 * 浏览器存储配置接口
 */
export interface BrowserStorageConfig {
  /** 存储键名，用于标识配置在 Web Storage 中的键 */
  readonly storageKey: string
  /** 存储类型 */
  readonly storageType: BrowserStorageType
}

/**
 * Web Storage API 接口（用于类型标注，避免全局 DOM 依赖）
 */
export interface WebStorage {
  readonly length: number
  clear(): void
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  key(index: number): string | null
}

/**
 * 转换 DOMException 为配置错误
 *
 * @param storageType - 存储类型
 * @param operation - 操作类型
 * @returns 错误转换函数
 */
const convertDOMException =
  (storageType: BrowserStorageType, operation: 'read' | 'write' | 'delete') =>
  (error: unknown): ConfigError => {
    // 检查是否是 DOMException（通过鸭子类型检测）
    const isDOMException =
      error instanceof Object &&
      'name' in error &&
      ('code' in error || 'message' in error)

    if (!isDOMException) {
      return error as ConfigError
    }

    const err = error as { name?: string; code?: number; message?: string }

    if (err.code === 22 || err.name === 'QuotaExceededError') {
      return new BrowserStorageQuotaExceededError({
        message: `${storageType} 配额已满，无法完成 ${operation} 操作`,
        storageType,
        cause: error,
      })
    }

    if (err.code === 18 || err.name === 'SecurityError') {
      return new BrowserStorageAccessDeniedError({
        message: `${storageType} 访问被拒绝，无法完成 ${operation} 操作`,
        storageType,
        cause: error,
      })
    }

    return new BrowserStorageUnavailableError({
      message: `${storageType} 不可用: ${String(error)}`,
      storageType,
      cause: error,
    })
  }

/**
 * 创建浏览器存储服务
 *
 * 提供基于 Web Storage API 的配置存储功能的工厂函数。
 * 支持 Schema 验证、迁移，但不支持加密（浏览器环境建议使用其他加密机制）。
 *
 * **注意**：
 * - LocalStorage: 数据持久化存储，除非用户手动清除
 * - SessionStorage: 数据仅在当前会话（标签页）有效，关闭后清除
 * - 存储空间限制通常为 5-10MB
 * - 只能存储字符串，需要 JSON 序列化
 * - 同步 API，操作会阻塞主线程（但通常很快）
 *
 * @param config - 存储配置
 * @param getWebStorage - 获取 Web Storage 实例的函数
 * @returns 浏览器存储服务
 */
export const makeBrowserStorage = <T extends Record<string, unknown>>(
  config: BrowserStorageConfig,
  getWebStorage: () => Effect.Effect<WebStorage, ConfigError>,
): Storage<T> => {
  const storageKey = config.storageKey
  const storageType = config.storageType

  return {
    /**
     * 从浏览器存储加载配置
     *
     * 读取并解析存储的配置，支持 Schema 验证和迁移。
     *
     * @param defaults - 默认配置值，存储中没有数据时使用
     * @param schema - 可选的配置验证 Schema
     * @param options - 配置选项
     * @returns 加载的配置数据
     */
    load: (
      defaults: T,
      schema?: Schema.Schema<T>,
      options?: ConfigOptions<T>,
    ): Effect.Effect<T, ConfigError> => {
      return Effect.gen(function* () {
        const storage = yield* getWebStorage()

        const content = yield* Effect.try({
          try: () => storage.getItem(storageKey),
          catch: convertDOMException(storageType, 'read'),
        })

        if (content === null) {
          return defaults
        }

        let parsed: Record<string, unknown>

        // 注意：浏览器存储暂不支持解密，如需加密请自行在应用层实现
        if (options?.deserialize) {
          parsed = yield* options.deserialize(content)
        } else {
          parsed = yield* parseJsonObject<Record<string, unknown>>(content)
        }

        let merged: T = { ...defaults, ...parsed } as T

        const migrationEnabled = options?.enableMigration !== false

        if (migrationEnabled) {
          merged = yield* configMigrationPipeline(merged, {
            schema,
            migrations: options?.migrations,
            configVersion: options?.configVersion,
            enableMigration: true,
          })
        }

        return merged as T
      })
    },

    /**
     * 保存配置到浏览器存储
     *
     * 将配置序列化并写入存储。
     *
     * @param config - 要保存的配置对象
     * @param options - 配置选项
     * @returns 保存操作完成后的 Effect
     */
    save: (
      configData: T,
      options?: ConfigOptions<T>,
    ): Effect.Effect<void, ConfigError> => {
      return Effect.gen(function* () {
        const storage = yield* getWebStorage()

        const validatedConfig = yield* validateConfigForSave(
          configData,
          options?.schema,
          `${storageType}:${storageKey}`,
        )

        // 注意：浏览器存储暂不支持加密，如需加密请自行在应用层实现
        let content: string

        if (options?.serialize) {
          content = yield* options.serialize(validatedConfig)
        } else {
          content = yield* jsonSerialize(validatedConfig, `序列化配置失败 [${storageKey}]`, 2)
        }

        yield* Effect.try({
          try: () => storage.setItem(storageKey, content),
          catch: convertDOMException(storageType, 'write'),
        })
      })
    },

    /**
     * 监听存储变更
     *
     * 创建一个变更事件流，当其他标签页/窗口修改同一存储项时触发事件。
     *
     * **注意**：
     * - storage 事件仅在**其他**标签页/窗口修改存储时触发
     * - 当前页面的修改不会触发事件
     * - SessionStorage 只在同一标签页的不同 iframe/worker 间触发
     *
     * @returns 存储变更事件 Stream
     */
    watch: (): Stream.Stream<WatchEvent, ConfigError> => {
      return Stream.fromEffect(
        Effect.gen(function* () {
          return yield* new BrowserStorageWatchError({
            message: `浏览器存储暂不支持 watch 功能，因为该项目未配置 DOM 类型支持。如需此功能，请在浏览器环境中直接使用 Web Storage API 的 storage 事件`,
            storageType: storageType,
            cause: undefined,
          }) as ConfigError
        }),
      )
    },
  }
}
