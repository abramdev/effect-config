import type * as Option from 'effect/Option'
import type * as Scope from 'effect/Scope'

import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Stream from 'effect/Stream'
import * as Schema from 'effect/Schema'
import * as Redacted from 'effect/Redacted'

import type { WatchEvent } from '@effect/platform/FileSystem'

import type { ConfigError, MigrationError } from './errors'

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

  /** File system directory path, only applicable to FileSystemStorage */
  readonly cwd?: string

  /**
   * Encryption key, wrapped with Redacted to prevent accidental leakage to logs
   *
   * **Note**: Browser storage (LocalStorage/SessionStorage) does not support encryption yet
   *
   * @example
   * ```ts
   * // Create from environment variable (recommended)
   * encryptionKey: Redacted.make("my-secret-key")
   *
   * // Or read from Config.redacted
   * const encryptionKey = yield* Config.redacted("ENCRYPTION_KEY")
   *
   * // Or use string directly (not recommended, for testing only)
   * encryptionKey: "my-secret-key"
   * ```
   */
  readonly encryptionKey?: Redacted.Redacted | string | Uint8Array

  /** File extension, only applicable to FileSystemStorage */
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

  /** Whether to sync file to disk, only applicable to FileSystemStorage */
  readonly fsync?: boolean
}

export type FlatConfigValue = string | number | boolean | null | readonly FlatConfigValue[]

export interface OnDidChangeCallback<T> {
  (newValue: T | undefined, oldValue: T | undefined): void
}

export interface OnDidAnyChangeCallback<T extends Record<string, unknown>> {
  (event: ConfigChangeEvent<T>): void
}

export type Unsubscribe = Effect.Effect<void, never, never>

export class StorageTag extends Context.Tag('Storage')<StorageTag, Storage<any, any>>() {}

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

/**
 * Configuration service interface
 *
 * Defines the capability boundary exposed by the configuration service.
 *
 * @template T - Configuration type
 * @template R - Environment dependency type
 */
export interface ConfigService<T extends Record<string, unknown>, R = never> {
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

/**
 * Config layer policy for composer.
 */
export interface ConfigLayerPolicy {
  /** Whether the layer is read-only. */
  readonly readOnly?: boolean
  /** Whether the layer is disabled for read/write/merge/save/reload/events. */
  readonly disabled?: boolean
}

/**
 * Config layer definition for composer.
 *
 * @template T - Config shape
 * @template R - Environment requirement
 */
export interface ConfigLayerEntry<T extends Record<string, unknown>, R = never> {
  /** Layer name used for routing writes. */
  readonly name: string
  /** Layer policy configuration. */
  readonly policy?: ConfigLayerPolicy
  /** Underlying config service. */
  readonly service: ConfigService<T, R>
}

/**
 * Composer change event with merged values.
 */
export interface ConfigComposerChangeEvent {
  /** Changed key. */
  readonly key: string
  /** Merged new value for the key. */
  readonly newValue: FlatConfigValue | undefined
  /** Merged previous value for the key. */
  readonly oldValue: FlatConfigValue | undefined
  /** Merged config payload containing only the changed key. */
  readonly config: Readonly<Record<string, FlatConfigValue | undefined>>
}

/**
 * Composer change callback with merged values.
 */
export interface OnDidComposerChangeCallback {
  (event: ConfigComposerChangeEvent): void
}

/**
 * Composer inspect result for a specific layer and key.
 */
export interface ConfigComposerInspectResult {
  /** Changed key. */
  readonly key: string
  /** Layer name that was inspected. */
  readonly layerName: string
  /** Value of the key in the selected layer. */
  readonly layerValue: Option.Option<FlatConfigValue>
  /** Merged value across enabled layers. */
  readonly mergedValue: Option.Option<FlatConfigValue>
  /** Whether the layer is enabled. */
  readonly enabled: boolean
  /** Whether the layer is read-only. */
  readonly readOnly: boolean
}

/**
 * Composer write options.
 */
export interface ConfigComposerWriteOptions {
  /** Target layer name for write operations. */
  readonly targetLayerName?: string
}

/**
 * Composer service options.
 *
 * @template T - Config shape
 * @template R - Environment requirement
 */
export interface ConfigComposerOptions<T extends Record<string, unknown>, R = never> {
  /** Layers ordered by merge priority (later overrides earlier). */
  readonly layers: ReadonlyArray<ConfigLayerEntry<T, R>>
  /** Default layer name used for writes. */
  readonly defaultWriteLayer?: string
}

/**
 * Composer service interface with layer-aware callbacks.
 *
 * @template T - Config shape
 * @template R - Environment requirement
 */
export interface ConfigComposerService<T extends Record<string, unknown>, R = never> extends Omit<
  ConfigService<T, R>,
  'onAnyChange' | 'onChange' | 'onAnyChangeStream' | 'onChangeStream'
> {
  readonly set: (
    keyOrItems: string | Record<string, FlatConfigValue>,
    value?: FlatConfigValue,
    options?: ConfigComposerWriteOptions,
  ) => Effect.Effect<void, ConfigError, R>
  readonly delete: (
    key: string,
    options?: ConfigComposerWriteOptions,
  ) => Effect.Effect<void, ConfigError, R>
  readonly clear: (options?: ConfigComposerWriteOptions) => Effect.Effect<void, ConfigError, R>
  readonly inspect: (
    layerName: string,
    key: string,
  ) => Effect.Effect<ConfigComposerInspectResult, ConfigError, R>
  readonly onChange: {
    (
      key: string,
      callback: OnDidChangeCallback<FlatConfigValue>,
    ): Effect.Effect<Effect.Effect<void>, never, R>
    (
      key: string,
      callback: OnDidComposerChangeCallback,
    ): Effect.Effect<Effect.Effect<void>, never, R>
  }
  readonly onAnyChange: (
    callback: OnDidComposerChangeCallback,
  ) => Effect.Effect<Effect.Effect<void>, never, R>
  readonly onChangeStream: (
    key: string,
  ) => Stream.Stream<ConfigComposerChangeEvent, never, Scope.Scope | R>
  readonly onAnyChangeStream: () => Stream.Stream<ConfigComposerChangeEvent, never, Scope.Scope | R>
}

/**
 * Configuration service type alias
 *
 * Consistent with ConfigService for smooth migration.
 *
 * @template T - Configuration type
 * @template R - Environment dependency type
 */
export type Config<T extends Record<string, unknown>, R = never> = ConfigService<T, R>
