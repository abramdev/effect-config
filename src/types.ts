import type * as Schema from 'effect/Schema'
import type * as Effect from 'effect/Effect'
import type * as Option from 'effect/Option'
import type { PlatformError } from '@effect/platform/Error'
import type { ParseError } from 'effect/ParseResult'

export interface ConfigOptions<T extends Record<string, unknown>> {
  /** Default config values (optional) */
  readonly defaults?: Readonly<T>
  /** Schema for validating config (optional) */
  readonly schema?: Schema.Schema<T>
  /** Config file name (default: "config") */
  readonly configName?: string
  /** Project name */
  readonly projectName?: string
  /** Project version */
  readonly projectVersion?: string
  /** Config file directory (default: "~/.config/app") */
  readonly cwd?: string
  /** Encryption key (not implemented yet) */
  readonly encryptionKey?: string | Uint8Array
  /** File extension (default: "json") */
  readonly fileExtension?: string
  /** Whether to clear invalid config files (not implemented yet) */
  readonly clearInvalidConfig?: boolean
  /** Whether to watch file changes (default: false) */
  readonly watch?: boolean
}

/**
 * Flat config value type
 * Only allows basic types, null, arrays
 */
export type FlatConfigValue =
  | string
  | number
  | boolean
  | null
  | readonly FlatConfigValue[]
  | Record<string, unknown>

export type ConfigValue<T> = T extends Record<string, unknown> ? T : unknown

export interface OnDidChangeCallback<T> {
  (newValue: T, oldValue: T): void
}

export interface OnDidAnyChangeCallback<T> {
  (newValue: Readonly<T>, oldValue: Readonly<T>): void
}

export type Unsubscribe = () => void

export interface Config<T extends Record<string, unknown>, R = never> {
  /**
   * Get config value
   * Supports dot notation for accessing array elements and nested properties
   * @param key - Config key, supports dot notation (e.g., "database.host" or "tags.0")
   * @returns Returns Option of config value
   */
  readonly get: (key: string) => Effect.Effect<Option.Option<FlatConfigValue>, never, R>
  /**
   * Set config value
   * Supports dot notation for setting array elements and nested properties
   * @param key - Config key, supports dot notation (e.g., "database.host" or "tags.0")
   * @param value - Config value, must be basic type, null or array
   * @returns Effect of set operation
   */
  readonly set: (
    key: string,
    value: FlatConfigValue,
  ) => Effect.Effect<void, PlatformError | ParseError, R>
  /**
   * Delete config item
   * @param key - Config key, supports dot notation
   * @returns Effect of delete operation
   */
  readonly delete: (key: string) => Effect.Effect<void, PlatformError | ParseError, R>
  /**
   * Clear config
   * Resets config to default values
   * @returns Effect of clear operation
   */
  readonly clear: () => Effect.Effect<void, PlatformError | ParseError, R>
  /**
   * Check if config item exists
   * @param key - Config key, supports dot notation
   * @returns Returns boolean indicating if key exists
   */
  readonly has: (key: string) => Effect.Effect<boolean, never, R>
  /**
   * Save config to file
   * @returns Effect of save operation
   */
  readonly save: () => Effect.Effect<void, PlatformError | ParseError, R>
  /**
   * Reload config from file
   * @returns Effect of reload operation
   */
  readonly reload: () => Effect.Effect<void, PlatformError | ParseError, R>
}
