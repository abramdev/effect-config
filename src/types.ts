import type * as Schema from 'effect/Schema'
import type * as Effect from 'effect/Effect'
import type * as Option from 'effect/Option'
import type * as Stream from 'effect/Stream'
import type * as Scope from 'effect/Scope'
import { Data } from 'effect'
import type { PlatformError } from '@effect/platform/Error'
import type { ParseError } from 'effect/ParseResult'

/**
 * 配置验证错误
 * 当配置值不符合扁平结构要求时抛出
 */
export class ConfigValidationError extends Data.TaggedError('ConfigValidationError')<{
  readonly message: string
  readonly key?: string
  readonly value?: unknown
}> {}

/**
 * 配置解析错误
 * 当 JSON 解析或序列化失败时抛出
 */
export class ConfigParseError extends Data.TaggedError('ConfigParseError')<{
  readonly message: string
  readonly content?: string
}> {}

/**
 * 配置变更事件
 * 包含配置值变更的信息
 */
export interface ConfigChangeEvent<T extends Record<string, unknown>> {
  /** 发生变更的键 */
  readonly key: string
  /** 新值（删除操作时为 undefined） */
  readonly newValue: FlatConfigValue | undefined
  /** 旧值（新增键时为 undefined） */
  readonly oldValue: FlatConfigValue | undefined
  /** 变更后的完整配置状态 */
  readonly config: Readonly<T>
}

/**
 * 所有可能的配置错误的联合类型
 */
export type ConfigError =
  | PlatformError
  | ParseError
  | ConfigValidationError
  | ConfigParseError
  | EncryptionError
  | MigrationError

/**
 * 加密错误
 */
export class EncryptionError extends Data.TaggedError('EncryptionError')<{
  readonly message: string
  readonly operation: 'encrypt' | 'decrypt' | 'deriveKey'
}> {}

/**
 * 迁移错误
 */
export class MigrationError extends Data.TaggedError('MigrationError')<{
  readonly message: string
  readonly fromVersion: string | number
  readonly toVersion: string | number
}> {}

/**
 * 缓存策略
 */
export type CacheStrategy = 'memory' | 'none'

/**
 * 迁移函数类型
 */
export type MigrationFunction<T = unknown> = (oldData: T) => Effect.Effect<T, MigrationError>

export interface ConfigOptions<T extends Record<string, unknown>> {
  /** 默认配置值（可选） */
  readonly defaults?: Readonly<T>
  /** 配置验证 Schema（可选） */
  readonly schema?: Schema.Schema<T>
  /** 配置文件名（默认："config"） */
  readonly configName?: string
  /** 项目名称 */
  readonly projectName?: string
  /** 项目版本 */
  readonly projectVersion?: string
  /** 配置文件目录（默认："~/.config/app"） */
  readonly cwd?: string
  /** 加密密钥（字符串将使用 PBKDF2 派生，或直接提供 Uint8Array） */
  readonly encryptionKey?: string | Uint8Array
  /** 文件扩展名（默认："json"） */
  readonly fileExtension?: string
  /** 点表示法访问控制（扁平结构下此选项无影响，点始终作为普通字符处理） */
  readonly accessPropertiesByDotNotation?: boolean
  /** 是否监听文件变更（默认：false） */
  readonly watch?: boolean
  /** 自动保存的防抖时间（毫秒，默认：0，无防抖） */
  readonly debounceMs?: number
  /** 是否启用自动保存（默认：true） */
  readonly autoSave?: boolean
  /** PubSub 事件队列容量（默认：1000，使用无界队列时忽略） */
  readonly eventQueueCapacity?: number
  /** 是否使用滑动策略处理事件（默认：false，使用无界队列） */
  readonly useSlidingEvents?: boolean
  /** 配置版本号（用于迁移管理） */
  readonly configVersion?: string | number
  /** 迁移函数映射（版本号 -> 迁移函数） */
  readonly migrations?: Record<string | number, MigrationFunction>
  /** 自定义序列化函数（Effect 类型，支持异步和错误处理） */
  readonly serialize?: (data: T) => Effect.Effect<string, never>
  /** 自定义反序列化函数（Effect 类型，支持异步和错误处理） */
  readonly deserialize?: (data: string) => Effect.Effect<T, ConfigError>
  /** 缓存策略（默认："memory"，使用内存缓存减少文件 I/O） */
  readonly cache?: CacheStrategy
}

/**
 * 扁平配置值类型
 * 仅允许基本类型、null、数组
 */
export type FlatConfigValue = string | number | boolean | null | readonly FlatConfigValue[]

export type ConfigValue<T> = T extends Record<string, unknown> ? T : unknown

export interface OnDidChangeCallback<T> {
  (newValue: T | undefined, oldValue: T | undefined): void
}

export interface OnDidAnyChangeCallback<T extends Record<string, unknown>> {
  (event: ConfigChangeEvent<T>): void
}

export type Unsubscribe = Effect.Effect<void, never, never>

/**
 * 存储后端接口
 *
 * 定义配置持久化后端需要实现的方法
 *
 * @template T - 配置类型
 * @template R - 依赖类型（FileSystem、Path、Scope 等）
 */
export interface Storage<T extends Record<string, unknown>, R = never> {
  /**
   * 从存储后端加载配置
   *
   * @param defaults - 默认配置值
   * @param schema - 可选的配置验证 Schema
   * @param options - 配置选项
   * @returns 加载的配置
   */
  readonly load: (
    defaults: T,
    schema?: Schema.Schema<T>,
    options?: ConfigOptions<T>,
  ) => Effect.Effect<T, ConfigError, R>

  /**
   * 保存配置到存储后端
   *
   * 注意：不同实现可能返回不同的错误类型
   * - MemoryStorage: Effect.Effect<void, never, never>
   * - FileSystemStorage: Effect.Effect<void, ConfigError, R>
   *
   * @param config - 要保存的配置对象
   * @param options - 配置选项
   * @returns 保存操作
   */
  readonly save: (
    config: T,
    options?: ConfigOptions<T>,
  ) => Effect.Effect<void, ConfigError | never, R>

  /**
   * 监听文件变更
   *
   * **注意**：此功能需要使用 ParcelWatcher。使用时需要提供 ParcelWatcher.layer
   *
   * @returns 文件系统变更事件的 Stream
   */
  readonly watch: () => Stream.Stream<unknown, ConfigError, R>
}

export interface Config<T extends Record<string, unknown>, R = never> {
  /**
   * 获取配置值
   * 使用扁平键结构（例如："database.host"、"app.theme.color"）
   * @param key - 使用扁平命名约定的配置键
   * @returns 返回配置值的 Option
   */
  readonly get: (key: string) => Effect.Effect<Option.Option<FlatConfigValue>, never, R>
  /**
   * 设置配置值
   * 使用扁平键结构（例如："database.host"、"app.theme.color"）
   * @param key - 使用扁平命名约定的配置键
   * @param value - 配置值，必须是基本类型、null 或数组
   * @returns 设置操作的 Effect
   */
  readonly set: (key: string, value: FlatConfigValue) => Effect.Effect<void, ConfigError, R>
  /**
   * 删除配置项
   * @param key - 使用扁平命名约定的配置键
   * @returns 删除操作的 Effect
   */
  readonly delete: (key: string) => Effect.Effect<void, ConfigError, R>
  /**
   * 清空配置
   * 将配置重置为默认值
   * @returns 清空操作的 Effect
   */
  readonly clear: () => Effect.Effect<void, ConfigError, R>
  /**
   * 检查配置项是否存在
   * @param key - 使用扁平命名约定的配置键
   * @returns 返回布尔值，表示键是否存在
   */
  readonly has: (key: string) => Effect.Effect<boolean, never, R>
  /**
   * 获取指定前缀的所有配置项
   * 返回以该前缀开头的键构建的对象，自动移除前缀
   * @param prefix - 配置键前缀（例如："app"）
   * @returns 包含所有匹配键值对的对象
   */
  readonly getGroup: (prefix: string) => Effect.Effect<Record<string, FlatConfigValue>, never, R>
  /**
   * 手动保存配置到文件
   * @returns 保存操作的 Effect
   */
  readonly save: () => Effect.Effect<void, ConfigError, R>
  /**
   * 从文件重新加载配置
   * @returns 重新加载操作的 Effect
   */
  readonly reload: () => Effect.Effect<void, ConfigError, R>
  /**
   * 监听特定键的变更
   * @param key - 要监听的配置键
   * @param callback - 键变更时调用的函数
   * @returns 取消订阅的 Effect
   */
  readonly onChange: (
    key: string,
    callback: OnDidChangeCallback<FlatConfigValue>,
  ) => Effect.Effect<Effect.Effect<void>, never, R>
  /**
   * 监听配置的任何变更
   * @param callback - 配置变更时调用的函数
   * @returns 取消订阅的 Effect
   */
  readonly onAnyChange: (
    callback: OnDidAnyChangeCallback<T>,
  ) => Effect.Effect<Effect.Effect<void>, never, R>
  /**
   * 批量设置多个配置项
   * @param items - 要设置的键值对记录
   * @returns 批量设置操作的 Effect
   */
  readonly setMultiple: (
    items: Record<string, FlatConfigValue>,
  ) => Effect.Effect<void, ConfigError, R>
  /**
   * 批量删除多个配置项
   * @param keys - 要删除的键数组
   * @returns 批量删除操作的 Effect
   */
  readonly deleteMultiple: (keys: string[]) => Effect.Effect<void, ConfigError, R>
  /**
   * 使用 Stream 订阅特定键的变更事件
   * @param key - 要监听的配置键
   * @returns 指定键的变更事件 Stream（需要 Scope）
   */
  readonly onChangeStream: (key: string) => Stream.Stream<ConfigChangeEvent<T>, never, Scope.Scope>
  /**
   * 使用 Stream 订阅所有配置变更事件
   * @returns 所有配置变更事件的 Stream（需要 Scope）
   */
  readonly onAnyChangeStream: () => Stream.Stream<ConfigChangeEvent<T>, never, Scope.Scope>
}
