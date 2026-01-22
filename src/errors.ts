import * as Data from 'effect/Data'

import type { PlatformError } from '@effect/platform/Error'
import type { ParseError } from 'effect/ParseResult'

// ============================================================================
// File Operation Errors
// ============================================================================

/** Error thrown when a file is not found */
export class FileNotFoundError extends Data.TaggedError('FileNotFoundError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

/** Error thrown when permission is denied to access a file */
export class PermissionDeniedError extends Data.TaggedError('PermissionDeniedError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

/** General file reading error */
export class FileReadError extends Data.TaggedError('FileReadError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

/** General file writing error */
export class FileWriteError extends Data.TaggedError('FileWriteError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

/** File watching error */
export class FileWatchError extends Data.TaggedError('FileWatchError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

// ============================================================================
// Configuration Validation Errors
// ============================================================================

/** Error thrown when data validation fails */
export class DataValidationError extends Data.TaggedError('DataValidationError')<{
  readonly message: string
  readonly field: string
  readonly cause?: unknown
}> {}

/** Error thrown when type validation fails */
export class TypeValidationError extends Data.TaggedError('TypeValidationError')<{
  readonly message: string
  readonly key: string
  readonly expectedType: string
  readonly actualValue: unknown
  readonly cause?: unknown
}> {}

/** Error thrown when a required field is missing */
export class RequiredFieldError extends Data.TaggedError('RequiredFieldError')<{
  readonly message: string
  readonly key: string
  readonly cause?: unknown
}> {}

/** Multiple validation errors collected together */
export class ConfigValidationErrors extends Data.TaggedError('ConfigValidationErrors')<{
  readonly errors: Array<{
    readonly key: string
    readonly value: unknown
    readonly message: string
  }>
  readonly message: string
}> {}

/** General configuration validation error (backwards compatible) */
export class ConfigValidationError extends Data.TaggedError('ConfigValidationError')<{
  readonly message: string
  readonly key?: string
  readonly value?: unknown
  readonly cause?: unknown
}> {}

// ============================================================================
// Serialization/Deserialization Errors
// ============================================================================

/** Error thrown when JSON parsing fails */
export class JsonParseError extends Data.TaggedError('JsonParseError')<{
  readonly message: string
  readonly content: string
  readonly cause?: unknown
}> {}

/** Error thrown when JSON serialization fails */
export class JsonSerializeError extends Data.TaggedError('JsonSerializeError')<{
  readonly message: string
  readonly data: unknown
  readonly cause?: unknown
}> {}

/** General deserialization error */
export class DeserializeError extends Data.TaggedError('DeserializeError')<{
  readonly message: string
  readonly content?: string
  readonly cause?: unknown
}> {}

/** General serialization error */
export class SerializeError extends Data.TaggedError('SerializeError')<{
  readonly message: string
  readonly cause?: unknown
}> {}

// ============================================================================
// Encryption Errors
// ============================================================================

/** Error thrown when encryption key derivation fails */
export class EncryptionKeyError extends Data.TaggedError('EncryptionKeyError')<{
  readonly message: string
  readonly operation: 'deriveKey' | 'deriveKeyFromRedacted'
  readonly cause?: unknown
}> {}

/** Error thrown when encryption format is invalid */
export class EncryptionFormatError extends Data.TaggedError('EncryptionFormatError')<{
  readonly message: string
  readonly operation: 'encrypt' | 'decrypt'
  readonly cause?: unknown
}> {}

/** Error thrown when encryption operation fails */
export class EncryptionOperationError extends Data.TaggedError('EncryptionOperationError')<{
  readonly message: string
  readonly operation: 'encrypt' | 'decrypt'
  readonly cause?: unknown
}> {}

// ============================================================================
// Migration Errors
// ============================================================================

/** Error thrown when migration version parsing fails */
export class MigrationParseError extends Data.TaggedError('MigrationParseError')<{
  readonly message: string
  readonly version: string | number
  readonly cause?: unknown
}> {}

/** Error thrown when a migration step fails */
export class MigrationStepError extends Data.TaggedError('MigrationStepError')<{
  readonly message: string
  readonly fromVersion: string | number
  readonly toVersion: string | number
  readonly cause?: unknown
}> {}

// ============================================================================
// Dependency Injection Errors
// ============================================================================

/** Error thrown when a service is not provided */
export class ServiceNotProvidedError extends Data.TaggedError('ServiceNotProvidedError')<{
  readonly message: string
  readonly serviceName: string
}> {}

// ============================================================================
// Configuration Composer Errors
// ============================================================================

/** Error thrown when layer write is denied */
export class LayerWriteDeniedError extends Data.TaggedError('LayerWriteDeniedError')<{
  readonly message: string
  readonly layerName: string
  readonly operation: 'set' | 'delete' | 'clear'
}> {}

// ============================================================================
// Error Type Unions
// ============================================================================

/** File operation errors union type */
export type FileError =
  | FileNotFoundError
  | PermissionDeniedError
  | FileReadError
  | FileWriteError
  | FileWatchError

/** Configuration validation errors union type */
export type ValidationError =
  | DataValidationError
  | TypeValidationError
  | RequiredFieldError
  | ConfigValidationErrors
  | ConfigValidationError

// ============================================================================
// Browser Storage Errors
// ============================================================================

/** Error thrown when browser storage is unavailable */
export class BrowserStorageUnavailableError extends Data.TaggedError(
  'BrowserStorageUnavailableError',
)<{
  readonly message: string
  readonly storageType: 'localStorage' | 'sessionStorage'
  readonly cause?: unknown
}> {}

/** Error thrown when browser storage quota is exceeded */
export class BrowserStorageQuotaExceededError extends Data.TaggedError(
  'BrowserStorageQuotaExceededError',
)<{
  readonly message: string
  readonly storageType: 'localStorage' | 'sessionStorage'
  readonly key?: string
  readonly cause?: unknown
}> {}

/** Error thrown when browser storage access is denied (e.g., privacy mode) */
export class BrowserStorageAccessDeniedError extends Data.TaggedError(
  'BrowserStorageAccessDeniedError',
)<{
  readonly message: string
  readonly storageType: 'localStorage' | 'sessionStorage'
  readonly cause?: unknown
}> {}

/** Error thrown when browser storage watch fails */
export class BrowserStorageWatchError extends Data.TaggedError('BrowserStorageWatchError')<{
  readonly message: string
  readonly storageType: 'localStorage' | 'sessionStorage'
  readonly cause?: unknown
}> {}

/** Configuration composer error union type */
export type ComposerError = LayerWriteDeniedError

/** Browser storage error union type */
export type BrowserStorageError =
  | BrowserStorageUnavailableError
  | BrowserStorageQuotaExceededError
  | BrowserStorageAccessDeniedError
  | BrowserStorageWatchError

/** Serialization error union type */
export type SerializationError =
  | JsonParseError
  | JsonSerializeError
  | DeserializeError
  | SerializeError

/** Encryption error union type */
export type EncryptionError = EncryptionKeyError | EncryptionFormatError | EncryptionOperationError

/** Migration error union type */
export type MigrationError = MigrationParseError | MigrationStepError

// ============================================================================
// Main Error Union Type
// ============================================================================

/** Main configuration error union type - includes all possible error types */
export type ConfigError =
  | PlatformError
  | ParseError
  | FileError
  | ValidationError
  | ComposerError
  | SerializationError
  | EncryptionError
  | MigrationError
  | ServiceNotProvidedError
  | BrowserStorageError
