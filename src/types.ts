import type * as Option from 'effect/Option'
import type * as Scope from 'effect/Scope'
import type * as Layer from 'effect/Layer'

import * as Effect from 'effect/Effect'
import * as Stream from 'effect/Stream'
import * as Data from 'effect/Data'
import * as Schema from 'effect/Schema'
import * as Redacted from 'effect/Redacted'

import type { FileSystem as FileSystemInterface } from '@effect/platform/FileSystem'
import type { Path as PathInterface } from '@effect/platform/Path'
import type { WatchEvent } from '@effect/platform/FileSystem'

import type { ConfigError, MigrationError, ServiceNotProvidedError } from './errors'

export interface ConfigChangeEvent<T extends Record<string, unknown>> {
  readonly key: string
  readonly newValue: FlatConfigValue | undefined
  readonly oldValue: FlatConfigValue | undefined
  readonly config: Readonly<T>
}

export type MigrationFunction<T = unknown> = (oldData: T) => Effect.Effect<T, MigrationError>

export interface ConfigOptions<T extends Record<string, unknown>> {
  readonly defaults?: Readonly<T>
  readonly schema?: Schema.Schema<T>
  readonly configName?: string
  readonly projectName?: string
  readonly projectVersion?: string
  readonly cwd?: string
  /**
   * 加密密钥，使用 Redacted 包装以防止意外泄露到日志中
   *
   * @example
   * ```ts
   * // 从环境变量创建（推荐）
   * encryptionKey: Redacted.make("my-secret-key")
   *
   * // 或者从 Config.redacted 读取
   * const encryptionKey = yield* Config.redacted("ENCRYPTION_KEY")
   * ```
   */
  readonly encryptionKey?: Redacted.Redacted
  readonly fileExtension?: string
  readonly watch?: boolean
  readonly debounceMs?: number
  readonly autoSave?: boolean
  readonly eventQueueCapacity?: number
  readonly useSlidingEvents?: boolean
  readonly configVersion?: string | number
  readonly migrations?: Record<string | number, MigrationFunction>
  readonly enableMigration?: boolean
  readonly serialize?: (data: T) => Effect.Effect<string, never>
  readonly deserialize?: (data: string) => Effect.Effect<T, ConfigError>
  readonly fsync?: boolean
  readonly storage: Storage<T, FileSystemInterface | PathInterface | Scope.Scope>
}

export type FlatConfigValue = string | number | boolean | null | readonly FlatConfigValue[]

export interface OnDidChangeCallback<T> {
  (newValue: T | undefined, oldValue: T | undefined): void
}

export interface OnDidAnyChangeCallback<T extends Record<string, unknown>> {
  (event: ConfigChangeEvent<T>): void
}

export type Unsubscribe = Effect.Effect<void, never, never>

export class StorageTag extends Effect.Service<StorageTag>()('Storage', {
  sync: (): Storage<any, FileSystemInterface | PathInterface | Scope.Scope> & {
    readonly _tag: 'Storage'
  } => ({
    _tag: 'Storage',
    load: (_defaults, _schema, _options) =>
      Effect.fail(
        Data.struct({
          _tag: 'ServiceNotProvidedError',
          message: 'Storage service not provided',
          serviceName: 'Storage',
        }) as ServiceNotProvidedError,
      ),
    save: (_config, _options) =>
      Effect.fail(
        Data.struct({
          _tag: 'ServiceNotProvidedError',
          message: 'Storage service not provided',
          serviceName: 'Storage',
        }) as ServiceNotProvidedError,
      ),
    watch: () =>
      Stream.fail(
        Data.struct({
          _tag: 'ServiceNotProvidedError',
          message: 'Storage service not provided',
          serviceName: 'Storage',
        }) as ServiceNotProvidedError,
      ),
  }),
}) {
  static FileSystem: <T extends Record<string, unknown>>(
    options: ConfigOptions<T>,
  ) => Layer.Layer<StorageTag, never, FileSystemInterface | PathInterface | Scope.Scope>
  static Memory: <T extends Record<string, unknown>>(
    initialConfig?: T,
  ) => Layer.Layer<StorageTag, never, never>
}

export interface Storage<T extends Record<string, unknown>, R = never> {
  readonly load: (
    defaults: T,
    schema?: Schema.Schema<T>,
    options?: ConfigOptions<T>,
  ) => Effect.Effect<T, ConfigError, R>

  readonly save: (
    config: T,
    options?: ConfigOptions<T>,
  ) => Effect.Effect<void, ConfigError | never, R>

  readonly watch: () => Stream.Stream<WatchEvent, ConfigError, R>
}

export interface Config<T extends Record<string, unknown>, R = never> {
  readonly get: (key: string) => Effect.Effect<Option.Option<FlatConfigValue>, never, R>
  readonly set: (
    keyOrItems: string | Record<string, FlatConfigValue>,
    value?: FlatConfigValue,
  ) => Effect.Effect<void, ConfigError, R>
  readonly delete: (key: string) => Effect.Effect<void, ConfigError, R>
  readonly clear: () => Effect.Effect<void, ConfigError, R>
  readonly has: (key: string) => Effect.Effect<boolean, never, R>
  readonly save: () => Effect.Effect<void, ConfigError, R>
  readonly reload: () => Effect.Effect<void, ConfigError, R>
  readonly onChange: (
    key: string,
    callback: OnDidChangeCallback<FlatConfigValue>,
  ) => Effect.Effect<Effect.Effect<void>, never, R>
  readonly onAnyChange: (
    callback: OnDidAnyChangeCallback<T>,
  ) => Effect.Effect<Effect.Effect<void>, never, R>
  readonly onChangeStream: (key: string) => Stream.Stream<ConfigChangeEvent<T>, never, Scope.Scope>
  readonly onAnyChangeStream: () => Stream.Stream<ConfigChangeEvent<T>, never, Scope.Scope>
}
