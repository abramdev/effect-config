import * as Data from 'effect/Data'

import type { PlatformError } from '@effect/platform/Error'
import type { ParseError } from 'effect/ParseResult'

// ============================================================================
// 文件操作错误（细化）
// ============================================================================

/** 文件不存在错误 */
export class FileNotFoundError extends Data.TaggedError('FileNotFoundError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

/** 权限不足错误 */
export class PermissionDeniedError extends Data.TaggedError('PermissionDeniedError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

/** 通用文件读取错误（保留原有类型） */
export class FileReadError extends Data.TaggedError('FileReadError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

/** 通用文件写入错误（保留原有类型） */
export class FileWriteError extends Data.TaggedError('FileWriteError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

/** 文件监听错误（保留原有类型） */
export class FileWatchError extends Data.TaggedError('FileWatchError')<{
  readonly message: string
  readonly path: string
  readonly cause?: unknown
}> {}

// ============================================================================
// 配置验证错误（细化）
// ============================================================================

/** 数据验证失败错误 */
export class DataValidationError extends Data.TaggedError('DataValidationError')<{
  readonly message: string
  readonly field: string
  readonly cause?: unknown
}> {}

/** 类型验证失败错误 */
export class TypeValidationError extends Data.TaggedError('TypeValidationError')<{
  readonly message: string
  readonly key: string
  readonly expectedType: string
  readonly actualValue: unknown
  readonly cause?: unknown
}> {}

/** 必填字段缺失错误 */
export class RequiredFieldError extends Data.TaggedError('RequiredFieldError')<{
  readonly message: string
  readonly key: string
  readonly cause?: unknown
}> {}

/** 多错误收集 - 包含多个验证错误 */
export class ConfigValidationErrors extends Data.TaggedError('ConfigValidationErrors')<{
  readonly errors: Array<{
    readonly key: string
    readonly value: unknown
    readonly message: string
  }>
  readonly message: string
}> {}

/** 通用配置验证错误（保留原有类型，向后兼容） */
export class ConfigValidationError extends Data.TaggedError('ConfigValidationError')<{
  readonly message: string
  readonly key?: string
  readonly value?: unknown
  readonly cause?: unknown
}> {}

// ============================================================================
// 序列化/反序列化错误
// ============================================================================

/** JSON解析失败错误 */
export class JsonParseError extends Data.TaggedError('JsonParseError')<{
  readonly message: string
  readonly content: string
  readonly cause?: unknown
}> {}

/** JSON序列化失败错误 */
export class JsonSerializeError extends Data.TaggedError('JsonSerializeError')<{
  readonly message: string
  readonly data: unknown
  readonly cause?: unknown
}> {}

/** 通用反序列化错误（保留原有类型） */
export class DeserializeError extends Data.TaggedError('DeserializeError')<{
  readonly message: string
  readonly content?: string
  readonly cause?: unknown
}> {}

/** 通用序列化错误（保留原有类型） */
export class SerializeError extends Data.TaggedError('SerializeError')<{
  readonly message: string
  readonly cause?: unknown
}> {}

// ============================================================================
// 加密操作错误
// ============================================================================

/** 密钥派生失败错误（保留原有类型） */
export class EncryptionKeyError extends Data.TaggedError('EncryptionKeyError')<{
  readonly message: string
  readonly operation: 'deriveKey' | 'deriveKeyFromRedacted'
  readonly cause?: unknown
}> {}

/** 加密格式错误（保留原有类型） */
export class EncryptionFormatError extends Data.TaggedError('EncryptionFormatError')<{
  readonly message: string
  readonly operation: 'encrypt' | 'decrypt'
  readonly cause?: unknown
}> {}

/** 加密操作失败错误（保留原有类型） */
export class EncryptionOperationError extends Data.TaggedError('EncryptionOperationError')<{
  readonly message: string
  readonly operation: 'encrypt' | 'decrypt'
  readonly cause?: unknown
}> {}

// ============================================================================
// 迁移操作错误
// ============================================================================

/** 迁移解析失败错误（保留原有类型） */
export class MigrationParseError extends Data.TaggedError('MigrationParseError')<{
  readonly message: string
  readonly version: string | number
  readonly cause?: unknown
}> {}

/** 迁移步骤失败错误（保留原有类型） */
export class MigrationStepError extends Data.TaggedError('MigrationStepError')<{
  readonly message: string
  readonly fromVersion: string | number
  readonly toVersion: string | number
  readonly cause?: unknown
}> {}

// ============================================================================
// 依赖注入错误
// ============================================================================

/** 服务未提供错误 */
export class ServiceNotProvidedError extends Data.TaggedError('ServiceNotProvidedError')<{
  readonly message: string
  readonly serviceName: string
}> {}

// ============================================================================
// 配置调度错误
// ============================================================================

/** 配置层写入被拒绝错误 */
export class LayerWriteDeniedError extends Data.TaggedError('LayerWriteDeniedError')<{
  readonly message: string
  readonly layerName: string
  readonly operation: 'set' | 'delete' | 'clear'
}> {}

// ============================================================================
// 错误分类联合类型
// ============================================================================

/** 文件操作错误联合类型 */
export type FileError =
  | FileNotFoundError
  | PermissionDeniedError
  | FileReadError
  | FileWriteError
  | FileWatchError

/** 配置验证错误联合类型 */
export type ValidationError =
  | DataValidationError
  | TypeValidationError
  | RequiredFieldError
  | ConfigValidationErrors
  | ConfigValidationError

// ============================================================================
// 浏览器存储错误
// ============================================================================

/** 浏览器存储不可用错误 */
export class BrowserStorageUnavailableError extends Data.TaggedError('BrowserStorageUnavailableError')<{
  readonly message: string
  readonly storageType: 'localStorage' | 'sessionStorage'
  readonly cause?: unknown
}> {}

/** 浏览器存储配额超限错误 */
export class BrowserStorageQuotaExceededError extends Data.TaggedError('BrowserStorageQuotaExceededError')<{
  readonly message: string
  readonly storageType: 'localStorage' | 'sessionStorage'
  readonly key?: string
  readonly cause?: unknown
}> {}

/** 浏览器存储访问被拒绝错误（如隐私模式） */
export class BrowserStorageAccessDeniedError extends Data.TaggedError('BrowserStorageAccessDeniedError')<{
  readonly message: string
  readonly storageType: 'localStorage' | 'sessionStorage'
  readonly cause?: unknown
}> {}

/** 浏览器存储事件监听错误 */
export class BrowserStorageWatchError extends Data.TaggedError('BrowserStorageWatchError')<{
  readonly message: string
  readonly storageType: 'localStorage' | 'sessionStorage'
  readonly cause?: unknown
}> {}

/** 配置组合错误联合类型 */
export type ComposerError = LayerWriteDeniedError

/** 浏览器存储错误联合类型 */
export type BrowserStorageError =
  | BrowserStorageUnavailableError
  | BrowserStorageQuotaExceededError
  | BrowserStorageAccessDeniedError
  | BrowserStorageWatchError

/** 序列化错误联合类型 */
export type SerializationError =
  | JsonParseError
  | JsonSerializeError
  | DeserializeError
  | SerializeError

/** 加密错误联合类型 */
export type EncryptionError = EncryptionKeyError | EncryptionFormatError | EncryptionOperationError

/** 迁移错误联合类型 */
export type MigrationError = MigrationParseError | MigrationStepError

// ============================================================================
// 主错误联合类型
// ============================================================================

/** 配置错误主联合类型 - 包含所有可能的错误类型 */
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
