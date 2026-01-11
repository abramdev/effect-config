import type {
  ConfigOptions,
  Config,
  FlatConfigValue,
  ConfigChangeEvent,
  OnDidChangeCallback,
  OnDidAnyChangeCallback,
  Unsubscribe,
} from './types'
import type { ConfigError } from './errors'
import { ConfigValidationError } from './errors'
import type { Scope as ScopeInterface } from 'effect/Scope'

import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Ref from 'effect/Ref'
import * as Stream from 'effect/Stream'
import * as Fiber from 'effect/Fiber'
import * as PubSub from 'effect/PubSub'
import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import type { Path as PathInterface } from '@effect/platform/Path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'

import { getConfigPath, isFlatValue, loadConfigFromFile, saveConfigToFile } from './file'

/**
 * 创建配置服务实例
 *
 * 此函数创建一个支持文件持久化的配置服务。
 * 配置会自动从文件加载，修改后自动保存。
 *
 * @template T - 配置类型，必须是对象类型
 * @param options - 配置选项
 * @param options.defaults - 默认配置值（可选）
 * @param options.cwd - 配置文件目录（默认："~/.config/app"）
 * @param options.configName - 配置文件名（默认："config"）
 * @param options.fileExtension - 文件扩展名（默认："json"）
 * @param options.schema - 配置验证 Schema（可选）
 * @param options.watch - 是否监听文件变更（默认：false）
 * @returns 返回配置服务实例的 Effect
 */
export const makeConfig = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Effect.Effect<
  Config<T, FileSystemInterface | PathInterface | ScopeInterface>,
  ConfigError,
  FileSystemInterface | PathInterface | ScopeInterface
> => {
  return Effect.gen(function* () {
    /** 合并后的配置选项，包含默认值 */
    const mergedOptions = {
      configName: 'config',
      fileExtension: 'json',
      ...options,
    }

    /** 配置文件的完整路径 */
    const configPath = yield* getConfigPath(mergedOptions as ConfigOptions<Record<string, unknown>>)

    /** 配置的默认值 */
    const defaults = mergedOptions.defaults ?? ({} as T)

    /** 配置验证的 Schema */
    const schema = mergedOptions.schema

    /** 是否监听文件变更 */
    const shouldWatch = mergedOptions.watch ?? false

    /** 自动保存的防抖时间 */
    const debounceMs = mergedOptions.debounceMs ?? 0

    /** 是否启用自动保存 */
    const autoSave = mergedOptions.autoSave ?? true

    /** 初始配置值 */
    const initialConfig = yield* loadConfigFromFile(configPath, defaults, schema, mergedOptions)

    /** 存储配置的引用 */
    const storeRef = yield* Ref.make<T>(initialConfig)

    /** 防抖定时器 Fiber 的引用 */
    const timerRef = yield* Ref.make<Option.Option<Fiber.RuntimeFiber<void, ConfigError>>>(
      Option.none(),
    )

    /** 变更监听器的引用 */
    const listenersRef = yield* Ref.make<Map<string, Set<OnDidChangeCallback<FlatConfigValue>>>>(
      new Map(),
    )

    /** 全局变更监听器的引用 */
    const globalListenersRef = yield* Ref.make<Set<OnDidAnyChangeCallback<T>>>(new Set())

    /** PubSub 事件队列容量 */
    const eventCapacity = mergedOptions.eventQueueCapacity ?? 1000
    /** 是否使用滑动策略处理事件 */
    const useSliding = mergedOptions.useSlidingEvents ?? false

    /** 特定键变更事件的 PubSub */
    const keyEventPubSub = yield* useSliding
      ? PubSub.sliding<ConfigChangeEvent<T>>(eventCapacity)
      : PubSub.bounded<ConfigChangeEvent<T>>(eventCapacity)

    /** 全局变更事件的 PubSub */
    const globalEventPubSub = yield* useSliding
      ? PubSub.sliding<ConfigChangeEvent<T>>(eventCapacity)
      : PubSub.bounded<ConfigChangeEvent<T>>(eventCapacity)

    /**
     * 保存配置到文件
     *
     * 将当前配置保存到文件
     *
     * @returns 保存操作的 Effect
     * @throws PlatformError 文件操作失败时抛出
     */
    const save = (): Effect.Effect<
      void,
      ConfigError,
      FileSystemInterface | PathInterface | ScopeInterface
    > =>
      Effect.gen(function* () {
        const store = yield* Ref.get(storeRef)
        yield* saveConfigToFile(configPath, store, mergedOptions)
      })

    /**
     * 防抖保存配置到文件
     *6
     * 防抖保存操作以避免频繁的文件写入
     *
     * @returns 防抖保存操作的 Effect
     */
    const debouncedSave = (): Effect.Effect<
      void,
      ConfigError,
      FileSystemInterface | PathInterface | ScopeInterface
    > =>
      Effect.gen(function* () {
        // 取消任何现有定时器
        const currentTimer = yield* Ref.get(timerRef)
        if (Option.isSome(currentTimer)) {
          yield* Fiber.interrupt(currentTimer.value)
        }

        if (debounceMs <= 0) {
          // 无防抖，立即保存
          yield* save()
        } else {
          // 创建新的防抖定时器
          const timer = yield* Effect.fork(Effect.sleep(debounceMs).pipe(Effect.zipRight(save())))
          yield* Ref.set(timerRef, Option.some(timer))
        }
      })

    /**
     * 通知监听器发生变更
     */
    const notifyChange = (
      key: string,
      newValue: FlatConfigValue | undefined,
      oldValue: FlatConfigValue | undefined,
    ): Effect.Effect<void, never, never> =>
      Effect.gen(function* () {
        const currentConfig = yield* Ref.get(storeRef)

        // 定义变更事件
        const event: ConfigChangeEvent<T> = {
          key,
          newValue,
          oldValue,
          config: currentConfig,
        }

        // 通知特定键监听器（旧的回调系统）
        const listeners = yield* Ref.get(listenersRef)
        const keyListeners = listeners.get(key)
        if (keyListeners) {
          for (const callback of keyListeners) {
            yield* Effect.sync(() => callback(newValue, oldValue))
          }
        }

        // 通知全局监听器（旧的回调系统）
        const globalListeners = yield* Ref.get(globalListenersRef)
        for (const callback of globalListeners) {
          yield* Effect.sync(() => callback(event))
        }

        // 发布到 PubSub（新的事件系统）
        yield* PubSub.publish(keyEventPubSub, event)
        yield* PubSub.publish(globalEventPubSub, event)
      })

    /**
     * 获取配置项
     *
     * 使用扁平结构获取指定键的配置值
     *
     * @param key - 使用扁平命名约定的配置键
     * @returns 返回配置值的 Option，不存在时为 None
     */
    const get = (key: string): Effect.Effect<Option.Option<FlatConfigValue>, never, never> =>
      Ref.get(storeRef).pipe(
        Effect.map((store) => {
          const value = store[key as keyof T]
          if (key in store) {
            return Option.some(value as FlatConfigValue)
          }
          return Option.none()
        }),
      )

    /**
     * 设置配置项
     *
     * 支持两种调用方式：
     * 1. 设置单个键值: set('key', value)
     * 2. 批量设置多个键值: set({ key1: value1, key2: value2 })
     *
     * @param keyOrItems - 配置键或包含多个键值对的对象
     * @param value - 配置值（仅在第一个参数为字符串时使用）
     * @returns 设置操作的 Effect
     * @throws PlatformError 文件操作失败时抛出
     */
    const set = (
      keyOrItems: string | Record<string, FlatConfigValue>,
      value?: FlatConfigValue,
    ): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface | ScopeInterface> =>
      Effect.gen(function* () {
        if (typeof keyOrItems === 'string') {
          if (value === undefined) {
            return yield* Effect.fail(
              new ConfigValidationError({
                message: `配置项 "${keyOrItems}" 的值不能为 undefined`,
                key: keyOrItems,
                value,
              }),
            )
          }

          if (!isFlatValue(value)) {
            return yield* Effect.fail(
              new ConfigValidationError({
                message: `配置项 "${keyOrItems}" 的值必须是扁平结构（基本类型、null 或数组），不支持嵌套对象`,
                key: keyOrItems,
                value,
              }),
            )
          }

          const oldValue = yield* Ref.get(storeRef).pipe(
            Effect.map((store) => store[keyOrItems as keyof T]),
          )

          yield* Ref.update(storeRef, (store) => ({
            ...store,
            [keyOrItems]: value as T[keyof T],
          }))

          yield* notifyChange(keyOrItems, value, oldValue as FlatConfigValue | undefined)
        } else {
          const items = keyOrItems

          for (const [key, itemValue] of Object.entries(items)) {
            if (!isFlatValue(itemValue)) {
              return yield* Effect.fail(
                new ConfigValidationError({
                  message: `配置项 "${key}" 的值必须是扁平结构（基本类型、null 或数组），不支持嵌套对象`,
                  key,
                  value: itemValue,
                }),
              )
            }
          }

          const oldValues = yield* Ref.get(storeRef).pipe(
            Effect.map((store) => {
              const result: Record<string, FlatConfigValue | undefined> = {}
              for (const key of Object.keys(items)) {
                result[key] = store[key as keyof T] as FlatConfigValue | undefined
              }
              return result
            }),
          )

          yield* Ref.update(storeRef, (store) => ({
            ...store,
            ...Object.fromEntries(
              Object.entries(items).map(([key, itemValue]) => [key, itemValue as T[keyof T]]),
            ),
          }))

          for (const [key, itemValue] of Object.entries(items)) {
            yield* notifyChange(key, itemValue, oldValues[key])
          }
        }

        if (autoSave) {
          yield* debouncedSave()
        }
      })

    /**
     * 删除配置项
     *
     * 使用扁平结构删除指定键的配置，并自动保存到文件
     *
     * @param key - 使用扁平命名约定的配置键
     * @returns 删除操作的 Effect
     * @throws PlatformError 文件操作失败时抛出
     */
    const remove = (
      key: string,
    ): Effect.Effect<void, ConfigError, FileSystemInterface | PathInterface | ScopeInterface> =>
      Effect.gen(function* () {
        const oldValue = yield* Ref.get(storeRef).pipe(Effect.map((store) => store[key as keyof T]))

        yield* Ref.update(storeRef, (store) => {
          const entries = Object.entries(store as Record<string, unknown>)
          const filtered = entries.filter(([k]) => k !== key)
          return Object.fromEntries(filtered) as T
        })

        yield* notifyChange(key, undefined, oldValue as FlatConfigValue | undefined)

        if (autoSave) {
          yield* debouncedSave()
        }
      })

    /**
     * 清空配置
     *
     * 将配置重置为默认值，并自动保存到文件
     *
     * @returns 清空操作的 Effect
     * @throws PlatformError 文件操作失败时抛出
     */
    const clear = (): Effect.Effect<
      void,
      ConfigError,
      FileSystemInterface | PathInterface | ScopeInterface
    > =>
      Effect.gen(function* () {
        // 获取当前配置用于比较
        const currentConfig = yield* Ref.get(storeRef)

        // 比较变更
        const changes: Array<{
          key: string
          newValue: FlatConfigValue | undefined
          oldValue: FlatConfigValue | undefined
        }> = []

        for (const key of Object.keys(currentConfig)) {
          const oldValue = currentConfig[key as keyof T] as FlatConfigValue
          const newValue = defaults[key] as FlatConfigValue | undefined

          // 只有值发生变化时才记录
          if (oldValue !== newValue) {
            changes.push({ key, newValue, oldValue })
          }
        }

        // 检查新增的键（存在于 defaults 但不存在于当前配置）
        for (const key of Object.keys(defaults)) {
          if (!(key in currentConfig)) {
            const newValue = defaults[key] as FlatConfigValue
            changes.push({ key, newValue, oldValue: undefined })
          }
        }

        // 更新存储为默认值
        yield* Ref.set(storeRef, defaults)

        // 通知所有变更
        for (const change of changes) {
          yield* notifyChange(change.key, change.newValue, change.oldValue)
        }

        if (autoSave) {
          yield* debouncedSave()
        }
      })

    /**
     * 检查配置项是否存在
     *
     * 使用扁平结构检查指定键是否存在于配置中
     *
     * @param key - 使用扁平命名约定的配置键
     * @returns 返回布尔值，表示键是否存在
     */
    const has = (key: string): Effect.Effect<boolean, never, never> =>
      Ref.get(storeRef).pipe(Effect.map((store) => key in store))

    /**
     * 重新加载配置
     *
     * 从文件重新加载配置并更新内存中的配置值
     *
     * @returns 重新加载操作的 Effect
     * @throws PlatformError 文件操作失败时抛出
     * @throws ParseResult.ParseError 配置解析失败时抛出
     * @throws ConfigValidationError 配置验证失败时抛出
     */
    const reload = (): Effect.Effect<
      void,
      ConfigError,
      FileSystemInterface | PathInterface | ScopeInterface
    > =>
      Effect.gen(function* () {
        // 获取当前配置用于比较
        const currentConfig = yield* Ref.get(storeRef)

        // 从文件加载新配置
        const loadedConfig = yield* loadConfigFromFile(configPath, defaults, schema, mergedOptions)

        // 比较变更
        const changes: Array<{
          key: string
          newValue: FlatConfigValue | undefined
          oldValue: FlatConfigValue | undefined
        }> = []

        for (const key of Object.keys(loadedConfig)) {
          const oldValue = currentConfig[key as keyof T] as FlatConfigValue | undefined
          const newValue = loadedConfig[key as keyof T] as FlatConfigValue | undefined

          // 只有值发生变化时才记录
          if (oldValue !== newValue) {
            changes.push({ key, newValue, oldValue })
          }
        }

        // 检查被删除的键
        for (const key of Object.keys(currentConfig)) {
          if (!(key in loadedConfig)) {
            const oldValue = currentConfig[key as keyof T] as FlatConfigValue
            changes.push({ key, newValue: undefined, oldValue })
          }
        }

        // 更新存储
        yield* Ref.set(storeRef, loadedConfig)

        // 通知所有变更
        for (const change of changes) {
          yield* notifyChange(change.key, change.newValue, change.oldValue)
        }
      })

    if (shouldWatch) {
      // 使用受控 Fiber 绑定监听生命周期。
      yield* Effect.forkScoped(
        mergedOptions.storage.watch().pipe(
          Stream.runForEach((event) => {
            if (event._tag === 'Update' || event._tag === 'Create') {
              return reload().pipe(
                Effect.catchAllCause((cause) =>
                  Effect.logError('Failed to reload config').pipe(
                    Effect.annotateLogs('path', configPath),
                    Effect.annotateLogs('event', event._tag),
                    Effect.annotateLogs('cause', String(cause)),
                  ),
                ),
              )
            }
            if (event._tag === 'Remove') {
              // 文件被删除时，保持当前状态，不重新加载
              // 这样即使配置文件被意外删除，内存中的配置仍然可用
              return Effect.log('配置文件已删除，保持内存中的配置状态').pipe(
                Effect.annotateLogs('path', configPath),
                Effect.annotateLogs('event', 'file_deleted'),
                Effect.annotateLogs('action', 'preserve_state'),
              )
            }
            return Effect.void
          }),
        ),
      )
    }

    /**
     * 监听特定键的变更
     */
    const onChange = (
      key: string,
      callback: OnDidChangeCallback<FlatConfigValue>,
    ): Effect.Effect<Unsubscribe, never, never> =>
      Effect.gen(function* () {
        yield* Ref.update(listenersRef, (listeners) => {
          const keyListeners = listeners.get(key) ?? new Set()
          keyListeners.add(callback)
          listeners.set(key, keyListeners)
          return listeners
        })

        return Effect.gen(function* () {
          yield* Ref.update(listenersRef, (listeners) => {
            const keyListeners = listeners.get(key)
            if (keyListeners) {
              keyListeners.delete(callback)
              if (keyListeners.size === 0) {
                listeners.delete(key)
              }
            }
            return listeners
          })
        })
      })

    /**
     * 监听配置的任何变更
     */
    const onAnyChange = (
      callback: OnDidAnyChangeCallback<T>,
    ): Effect.Effect<Unsubscribe, never, never> =>
      Effect.gen(function* () {
        yield* Ref.update(globalListenersRef, (listeners) => {
          listeners.add(callback)
          return listeners
        })

        return Effect.gen(function* () {
          yield* Ref.update(globalListenersRef, (listeners) => {
            listeners.delete(callback)
            return listeners
          })
        })
      })

    /**
     * 使用 Stream 订阅特定键的变更事件
     *
     * 创建一个过滤到指定键的变更事件流
     *
     * @param key - 要监听的配置键
     * @returns 指定键的变更事件 Stream
     */
    const onChangeStream = (
      key: string,
    ): Stream.Stream<ConfigChangeEvent<T>, never, ScopeInterface> =>
      Stream.unwrapScoped(
        Effect.gen(function* () {
          const dequeue = yield* PubSub.subscribe(keyEventPubSub)
          return Stream.fromQueue(dequeue, {
            shutdown: false,
          }).pipe(Stream.filter((event) => event.key === key))
        }),
      )

    /**
     * 使用 Stream 订阅所有配置变更事件
     *
     * 创建包含所有配置变更事件的流
     *
     * @returns 所有配置变更事件的 Stream
     */
    const onAnyChangeStream = (): Stream.Stream<ConfigChangeEvent<T>, never, ScopeInterface> =>
      Stream.unwrapScoped(
        Effect.gen(function* () {
          const dequeue = yield* PubSub.subscribe(globalEventPubSub)
          return Stream.fromQueue(dequeue, {
            shutdown: false,
          })
        }),
      )

    return {
      get,
      set,
      delete: remove,
      clear,
      has,
      save,
      reload,
      onChange,
      onAnyChange,
      onChangeStream,
      onAnyChangeStream,
    }
  })
}

/**
 * 配置服务的 Context Tag
 *
 * 用于在 Effect 上下文中获取配置服务实例。
 */
export class ConfigTag extends Effect.Service<ConfigTag>()('Config', {
  effect: (options: ConfigOptions<Record<string, unknown>>) => makeConfig(options),
}) {}

/**
 * 创建配置服务的 Layer（不含文件系统依赖）
 *
 * 此 Layer 提供配置服务但不包含 FileSystem 和 Path 依赖。
 * 使用时需要手动提供这些依赖。
 *
 * @template T - 配置类型
 * @param options - 配置选项（必须包含 storage）
 * @returns 返回配置服务的 Layer
 */
export const ConfigLive = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<ConfigTag, ConfigError, FileSystemInterface | PathInterface | ScopeInterface> =>
  ConfigTag.Default(options as unknown as ConfigOptions<Record<string, unknown>>)

/**
 * 创建完整的配置服务 Layer（包含依赖）
 *
 * 此 Layer 同时提供配置服务及其依赖（FileSystem 和 Path）。
 * 可以直接使用，无需额外依赖。
 *
 * @template T - 配置类型
 * @param options - 配置选项（必须包含 storage）
 * @returns 返回包含所有依赖的配置服务 Layer
 */
export const ConfigLayer = <T extends Record<string, unknown>>(
  options: ConfigOptions<T>,
): Layer.Layer<ConfigTag, ConfigError, ScopeInterface> =>
  ConfigLive(options).pipe(Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)))
