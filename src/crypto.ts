import * as Effect from 'effect/Effect'
import * as crypto from 'node:crypto'
import * as Redacted from 'effect/Redacted'

import { EncryptionKeyError, EncryptionFormatError, EncryptionOperationError } from './errors'

// ============================================================================
// 加密模式检测
// ============================================================================

/**
 * 加密模式类型
 */
export type EncryptionMode = 'none' | 'full' | 'field'

/**
 * 检测加密模式
 *
 * 通过检查 `_encrypted` 字段的类型来判断加密模式。
 *
 * @param data - 包含加密数据的对象
 * @returns 加密模式：'full'（全量加密）、'field'（字段级加密）或 'none'（无加密）
 */
export const detectEncryptionMode = (data: Record<string, unknown>): EncryptionMode => {
  const encryptedValue = data['_encrypted']

  if (typeof encryptedValue === 'string' && encryptedValue.length > 0) {
    return 'full'
  }

  if (
    typeof encryptedValue === 'object' &&
    encryptedValue !== null &&
    Object.keys(encryptedValue).length > 0
  ) {
    return 'field'
  }

  return 'none'
}

// ============================================================================
// 版本和加密容器辅助函数
// ============================================================================

/**
 * 添加版本字段到数据对象
 *
 * @template T - 对象类型
 * @param data - 原始数据对象
 * @param configVersion - 配置版本号
 * @param versionField - 版本字段名（默认：'_version'）
 * @returns 带有版本字段的对象
 */
export const addVersionToData = <T extends Record<string, unknown>>(
  data: T,
  configVersion?: string | number,
  versionField: string = '_version',
): T & Record<typeof versionField, string | number> => {
  return {
    ...data,
    [versionField]: (data[versionField as keyof T] as string | number) ?? configVersion,
  } as T & Record<typeof versionField, string | number>
}

/**
 * 创建全量加密容器
 *
 * @param encrypted - 加密后的数据
 * @param config - 原始配置对象
 * @param options - 选项
 * @returns 包含加密数据和版本字段的容器对象
 */
export const createFullEncryptionContainer = (
  encrypted: string,
  config: Record<string, unknown>,
  options?: { configVersion?: string | number },
): Record<string, unknown> => {
  return {
    _encrypted: encrypted,
    _version: config._version || options?.configVersion,
  }
}

/**
 * 创建字段级加密容器
 *
 * @param encryptedData - 加密后的字段数据
 * @param config - 原始配置对象
 * @param options - 选项
 * @returns 包含加密字段和版本字段的容器对象
 */
export const createFieldEncryptionContainer = (
  encryptedData: Record<string, unknown>,
  config: Record<string, unknown>,
  options?: { configVersion?: string | number },
): Record<string, unknown> => {
  return {
    ...encryptedData,
    _version: config._version || options?.configVersion,
  }
}

// ============================================================================
// 密钥派生和加密/解密
// ============================================================================

// 盐值长度（字节）
const SALT_LENGTH = 16
// 密钥长度（字节）
const KEY_LENGTH = 32
// PBKDF2 迭代次数
const PBKDF2_ITERATIONS = 100000

/**
 * 派生加密密钥
 *
 * 从字符串或 Uint8Array 派生用于 AES-256-GCM 加密的密钥。
 *
 * @param key - 密钥输入，可以是字符串或 32 字节的 Uint8Array
 * @param salt - 可选的盐值，如果不提供则自动生成
 * @returns 包含派生密钥和盐值的 Effect
 * @throws EncryptionKeyError 密钥派生失败时抛出
 *
 * @example
 * ```ts
 * // 从字符串派生
 * const { key, salt } = yield* deriveKey("my-password")
 *
 * // 从 Redacted 派生（推荐）
 * const redactedKey = Redacted.make("my-password")
 * const { key, salt } = yield* deriveKeyFromRedacted(redactedKey)
 * ```
 */
export const deriveKey = (
  key: string | Uint8Array,
  salt?: Buffer,
): Effect.Effect<{ key: Buffer; salt: Buffer }, EncryptionKeyError> =>
  Effect.gen(function* () {
    // 判断是否为字符串密钥
    const isStringKey = typeof key === 'string'
    // 验证 Uint8Array 密钥长度是否有效
    const isValidUint8Key = !isStringKey && key.length === KEY_LENGTH

    if (isStringKey) {
      // 生成或使用提供的盐值
      const saltValue = salt ?? crypto.randomBytes(SALT_LENGTH)
      // 使用 PBKDF2 派生密钥
      const derivedKey = yield* Effect.try({
        try: () => crypto.pbkdf2Sync(key, saltValue, PBKDF2_ITERATIONS, KEY_LENGTH, 'sha256'),
        catch: (error) =>
          new EncryptionKeyError({
            message: `密钥派生失败: ${error}`,
            operation: 'deriveKey',
            cause: error,
          }),
      })
      return { key: derivedKey, salt: saltValue }
    }

    if (isValidUint8Key) {
      // For Uint8Array keys, generate a random salt if not provided
      // The salt will be stored with the encrypted data for later decryption
      const saltValue = salt ?? crypto.randomBytes(SALT_LENGTH)
      return { key: Buffer.from(key), salt: saltValue }
    }

    return yield* Effect.fail(
      new EncryptionKeyError({
        message: `密钥长度必须是 ${KEY_LENGTH} 字节`,
        operation: 'deriveKey',
        cause: undefined,
      }),
    )
  })

/**
 * 从 Redacted 密钥派生加密密钥
 *
 * 这是推荐使用的 API，可以防止密钥意外泄露到日志中。
 *
 * @param redactedKey - Redacted 包装的密钥
 * @param salt - 可选的盐值，如果不提供则自动生成
 * @returns 包含派生密钥和盐值的 Effect
 * @throws EncryptionKeyError 密钥派生失败时抛出
 *
 * @example
 * ```ts
 * import { Redacted } from 'effect/Redacted'
 *
 * // 从环境变量创建 Redacted 密钥（推荐）
 * const redactedKey = Redacted.make("my-secret-password")
 * const { key, salt } = yield* deriveKeyFromRedacted(redactedKey)
 * ```
 */
export const deriveKeyFromRedacted = (
  redactedKey: Redacted.Redacted,
  salt?: Buffer,
): Effect.Effect<{ key: Buffer; salt: Buffer }, EncryptionKeyError> =>
  Effect.gen(function* () {
    // 安全地提取 Redacted 的值
    const keyValue = Redacted.value(redactedKey)

    // 根据提取的值类型决定如何处理
    if (typeof keyValue === 'string') {
      return yield* deriveKey(keyValue, salt)
    }

    // 使用 ArrayBuffer.isView 检查是否为 Uint8Array
    const keyAsUnknown = keyValue as unknown
    if (
      ArrayBuffer.isView(keyAsUnknown) &&
      (keyAsUnknown as ArrayBufferView).constructor === Uint8Array
    ) {
      return yield* deriveKey(keyAsUnknown as Uint8Array, salt)
    }

    // Reject unknown types instead of coercing them
    return yield* Effect.fail(
      new EncryptionKeyError({
        message: `Redacted key must be string or Uint8Array, got ${typeof keyValue}`,
        operation: 'deriveKeyFromRedacted',
        cause: undefined,
      }),
    )
  })

/**
 * 加密数据
 *
 * 使用 AES-256-GCM 算法加密数据。
 *
 * @param data - 要加密的字符串数据
 * @param key - 32 字节的加密密钥
 * @param salt - 盐值
 * @param type - 数据类型标识，用于解密时恢复原始类型
 * @returns Base64 编码的加密数据
 * @throws EncryptionOperationError 加密失败时抛出
 */
export const encrypt = (
  data: string,
  key: Buffer,
  salt: Buffer,
  type: 'string' | 'number' | 'boolean' | 'null' = 'string',
): Effect.Effect<string, EncryptionOperationError> =>
  Effect.try({
    try: () => {
      // 生成 12 字节的初始化向量
      const iv = crypto.randomBytes(12)
      // 创建 AES-256-GCM 加密器
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
      let encrypted = cipher.update(data, 'utf8', 'hex')
      encrypted += cipher.final('hex')
      // 获取认证标签
      const authTag = cipher.getAuthTag()

      // 构建加密数据的 JSON 载荷
      const jsonPayload: Record<string, string> = {
        i: iv.toString('hex'),
        a: authTag.toString('hex'),
        d: encrypted,
        t: type,
      }

      // 如果有盐值，添加到载荷中
      if (salt.length > 0) {
        jsonPayload.s = salt.toString('hex')
      }

      const json = JSON.stringify(jsonPayload)

      return Buffer.from(json).toString('base64')
    },
    catch: (error) =>
      new EncryptionOperationError({
        message: `加密失败: ${error}`,
        operation: 'encrypt',
        cause: error,
      }),
  })

/**
 * 解密数据
 *
 * 使用 AES-256-GCM 算法解密由 encrypt 函数加密的数据。
 *
 * @param encryptedData - Base64 编码的加密数据
 * @param key - 32 字节的解密密钥
 * @returns 包含解密后的数据、盐值和类型的 Effect
 * @throws EncryptionFormatError 加密数据格式无效时抛出
 * @throws EncryptionOperationError 解密操作失败时抛出
 */
export const decrypt = (
  encryptedData: string,
  key: Buffer,
): Effect.Effect<
  {
    data: string | number | boolean | null
    salt: Buffer
    type: 'string' | 'number' | 'boolean' | 'null'
  },
  EncryptionFormatError | EncryptionOperationError
> =>
  Effect.gen(function* () {
    // Base64 解码
    const json = yield* Effect.try({
      try: () => Buffer.from(encryptedData, 'base64').toString('utf8'),
      catch: (error) =>
        new EncryptionFormatError({
          message: `Base64 解码失败: ${error}`,
          operation: 'decrypt',
          cause: error,
        }),
    })

    // JSON 解析
    const parsed = yield* Effect.try({
      try: () => JSON.parse(json) as { s?: string; i: string; a: string; d: string; t?: string },
      catch: (error) =>
        new EncryptionFormatError({
          message: `JSON 解析失败: ${error}`,
          operation: 'decrypt',
          cause: error,
        }),
    })

    const { s, i, a, d, t } = parsed

    // 验证必需字段存在
    if (i === undefined || a === undefined || d === undefined) {
      return yield* Effect.fail(
        new EncryptionFormatError({
          message: '加密数据格式无效：缺少必需字段 (i, a, d)',
          operation: 'decrypt',
          cause: undefined,
        }),
      )
    }

    // 验证类型字段有效
    if (!t || !['string', 'number', 'boolean', 'null'].includes(t)) {
      return yield* Effect.fail(
        new EncryptionFormatError({
          message: '加密数据格式无效：缺少或无效的类型字段 (t)',
          operation: 'decrypt',
          cause: undefined,
        }),
      )
    }

    // 解密数据
    const decrypted = yield* Effect.try({
      try: () => {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(i, 'hex'))
        decipher.setAuthTag(Buffer.from(a, 'hex'))
        let decryptedText = decipher.update(d, 'hex', 'utf8')
        decryptedText += decipher.final('utf8')
        return decryptedText
      },
      catch: (error) =>
        new EncryptionOperationError({
          message: `解密失败: ${error}`,
          operation: 'decrypt',
          cause: error,
        }),
    })

    // 根据类型转换数据
    let data: string | number | boolean | null = decrypted
    if (t === 'number') {
      data = Number(decrypted)
    } else if (t === 'boolean') {
      data = decrypted === 'true'
    } else if (t === 'null') {
      data = null
    }

    return {
      data,
      salt: s ? Buffer.from(s, 'hex') : Buffer.alloc(0),
      type: t as 'string' | 'number' | 'boolean' | 'null',
    }
  })
