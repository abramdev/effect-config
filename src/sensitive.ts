import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as AST from 'effect/SchemaAST'
import * as Redacted from 'effect/Redacted'
import * as crypto from 'node:crypto'
import { encrypt, decrypt, deriveKeyFromRedacted } from './crypto'
import {
  EncryptionKeyError,
  EncryptionFormatError,
  EncryptionOperationError,
  DataValidationError,
} from './errors'

export const SENSITIVE_FIELD = Symbol('sensitive')

export type SensitiveAnnotation = {
  readonly sensitive: true
}

export type EncryptedField = string

export type EncryptedDataContainer = {
  readonly _encrypted: Record<string, EncryptedField>
}

/**
 * 通过点分隔路径获取对象中的值
 *
 * @param obj - 要查询的对象
 * @param path - 点分隔的路径（如 "user.name"）
 * @returns 路径对应的值，路径不存在时返回 undefined
 */
const getValueByPath = (obj: Record<string, unknown>, path: string): unknown => {
  const keys = path.split('.')
  let current: unknown = obj

  for (const key of keys) {
    if (typeof current === 'object' && current !== null && key in current) {
      current = (current as Record<string, unknown>)[key]
    } else {
      return undefined
    }
  }

  return current
}

/**
 * 通过点分隔路径设置对象中的值
 *
 * @param obj - 要修改的对象
 * @param path - 点分隔的路径（如 "user.name"）
 * @param value - 要设置的值
 */
const setValueByPath = (
  obj: Record<string, unknown>,
  path: string,
  value: unknown,
): Effect.Effect<void, DataValidationError> =>
  Effect.gen(function* () {
    const keys = path.split('.')

    // Validate path is not empty
    if (keys.every((k) => k === '')) {
      return yield* Effect.fail(
        new DataValidationError({
          message: 'Path cannot be empty',
          field: 'path',
        }),
      )
    }

    const lastKey = keys.pop()!

    // Validate against prototype pollution
    const dangerousKeys = ['__proto__', 'constructor', 'prototype']
    for (const key of [...keys, lastKey]) {
      if (dangerousKeys.includes(key)) {
        return yield* Effect.fail(
          new DataValidationError({
            message: `Invalid path segment: ${key}`,
            field: 'path',
          }),
        )
      }
    }

    let current: Record<string, unknown> = obj
    for (const key of keys) {
      if (typeof current[key] !== 'object' || current[key] === null) {
        current[key] = {}
      }
      current = current[key] as Record<string, unknown>
    }

    current[lastKey] = value
  })

/**
 * 通过点分隔路径删除对象中的属性
 *
 * @param obj - 要修改的对象
 * @param path - 点分隔的路径（如 "user.name"）
 */
const deleteByPath = (
  obj: Record<string, unknown>,
  path: string,
): Effect.Effect<void, DataValidationError> =>
  Effect.gen(function* () {
    const keys = path.split('.')

    // Validate path is not empty
    if (keys.every((k) => k === '')) {
      return yield* Effect.fail(
        new DataValidationError({
          message: 'Path cannot be empty',
          field: 'path',
        }),
      )
    }

    const lastKey = keys.pop()!

    // Validate against prototype pollution
    const dangerousKeys = ['__proto__', 'constructor', 'prototype']
    for (const key of [...keys, lastKey]) {
      if (dangerousKeys.includes(key)) {
        return yield* Effect.fail(
          new DataValidationError({
            message: `Invalid path segment: ${key}`,
            field: 'path',
          }),
        )
      }
    }

    let current: Record<string, unknown> = obj
    for (const key of keys) {
      if (typeof current[key] !== 'object' || current[key] === null) {
        return
      }
      current = current[key] as Record<string, unknown>
    }

    delete current[lastKey]
  })

/**
 * 从 Schema 中提取所有标记为敏感的字段路径
 *
 * 通过遍历 AST 查找所有带有 `sensitive` 注释的字段。
 *
 * @param schema - 要分析的 Schema
 * @returns 敏感字段路径数组（点分隔格式）
 */
export const getSensitiveFieldPaths = (
  schema: Schema.Schema.All,
): Effect.Effect<readonly string[], never> =>
  Effect.try({
    try: () => {
      const paths: string[] = []

      // 递归遍历 AST
      const traverse = (ast: AST.AST, currentPath: string = ''): void => {
        if (!ast) return

        // 处理 TypeLiteral 节点
        if (ast._tag === 'TypeLiteral') {
          const typeLiteral = ast as AST.TypeLiteral

          for (const property of typeLiteral.propertySignatures) {
            const propertyName = property.name

            // 只处理字符串属性名
            if (typeof propertyName !== 'string') {
              continue
            }

            const childPath = currentPath ? `${currentPath}.${propertyName}` : propertyName

            // 检查属性是否有敏感标记
            const annotations = property.type.annotations
            if (annotations && annotations[SENSITIVE_FIELD] === true) {
              paths.push(childPath)
            } else {
              // 递归遍历子类型
              traverse(property.type, childPath)
            }
          }
        }
        // 处理 Union 节点（可能包含可选字段）
        else if (ast._tag === 'Union') {
          const union = ast as AST.Union
          for (const type of union.types) {
            traverse(type, currentPath)
          }
        }
        // 处理 Refinement 节点（可能包含经过修饰的类型）
        else if (ast._tag === 'Refinement') {
          const refinement = ast as AST.Refinement
          traverse(refinement.from, currentPath)
        }
        // 处理 Transformation 节点（如 withDefault）
        else if (ast._tag === 'Transformation') {
          const transformation = ast as AST.Transformation
          traverse(transformation.from, currentPath)
        }
      }

      const schemaAst = schema.ast
      if (schemaAst) {
        traverse(schemaAst)
      }

      return paths
    },
    catch: (error) =>
      new DataValidationError({
        message: 'getSensitiveFieldPaths: AST 遍历失败',
        field: 'schema',
        cause: error,
      }),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning('getSensitiveFieldPaths: AST 遍历部分失败', error).pipe(
        Effect.as([] as const),
      ),
    ),
  )

/**
 * 加密指定的敏感字段
 *
 * 将对象中的敏感字段值加密，并将加密结果存储在 `_encrypted` 字段中。
 * 同时生成 HMAC 签名以验证数据完整性。
 *
 * @param data - 包含敏感字段的对象
 * @param sensitivePaths - 敏感字段路径数组（点分隔格式）
 * @param encryptionKey - Redacted 包装的加密密钥（防止意外泄露）
 * @returns 加密后的数据对象，敏感字段被移除并存储在 `_encrypted` 字段中
 */
export const encryptFields = (
  data: Record<string, unknown>,
  sensitivePaths: readonly string[],
  encryptionKey: Redacted.Redacted,
): Effect.Effect<
  Record<string, unknown>,
  EncryptionKeyError | EncryptionOperationError | DataValidationError
> =>
  Effect.gen(function* () {
    // 输入验证
    if (!data || typeof data !== 'object') {
      return yield* Effect.fail(
        new DataValidationError({
          message: 'encryptFields: data 必须是一个有效的对象',
          field: 'data',
        }),
      )
    }

    if (!Array.isArray(sensitivePaths) || sensitivePaths.length === 0) {
      // 没有敏感字段需要加密，直接返回原数据
      return { ...data }
    }

    // Generate a single salt for this encryption operation (fixes salt reuse issue)
    const { key: keyBuffer, salt: saltValue } = yield* deriveKeyFromRedacted(encryptionKey)

    const encryptedData: Record<string, EncryptedField> = {}
    const result: Record<string, unknown> = { ...data }

    for (const path of sensitivePaths) {
      const value = getValueByPath(data, path)

      if (value !== undefined && value !== null) {
        // 确定数据类型
        const type: 'string' | 'number' | 'boolean' | 'null' =
          typeof value === 'string'
            ? 'string'
            : typeof value === 'number'
              ? 'number'
              : typeof value === 'boolean'
                ? 'boolean'
                : 'null'

        // 加密值（使用相同的盐值）
        const encrypted = yield* encrypt(String(value), keyBuffer, saltValue, type)

        encryptedData[path] = encrypted

        // 从原数据中删除敏感字段
        yield* deleteByPath(result, path)
      }
    }

    // 如果有加密数据，添加到结果中
    if (Object.keys(encryptedData).length > 0) {
      result['_encrypted'] = encryptedData

      // Generate HMAC signature for integrity authentication
      const hmac = crypto.createHmac('sha256', keyBuffer)
      // Create canonical JSON with sorted keys
      const sortedObj: Record<string, unknown> = {}
      for (const key of Object.keys(result).sort()) {
        sortedObj[key] = result[key]
      }
      hmac.update(JSON.stringify(sortedObj))
      const signature = hmac.digest('hex')
      result['_signature'] = signature
      // 保存用于 HMAC 签名的盐值，以便解密时使用相同的密钥
      result['_signatureSalt'] = saltValue.toString('hex')
    }

    return result
  })

/**
 * 解密指定的敏感字段
 *
 * 将存储在 `_encrypted` 字段中的加密数据解密，并恢复到原始位置。
 * 验证 HMAC 签名以确保数据完整性。
 *
 * @param data - 包含加密数据的对象
 * @param encryptionKey - Redacted 包装的加密密钥（防止意外泄露）
 * @returns 解密后的数据对象，`_encrypted` 字段被移除
 */
export const decryptFields = (
  data: Record<string, unknown>,
  encryptionKey: Redacted.Redacted,
): Effect.Effect<
  Record<string, unknown>,
  EncryptionKeyError | EncryptionFormatError | EncryptionOperationError | DataValidationError
> =>
  Effect.gen(function* () {
    // 输入验证
    if (!data || typeof data !== 'object') {
      return yield* Effect.fail(
        new DataValidationError({
          message: 'decryptFields: data 必须是一个有效的对象',
          field: 'data',
        }),
      )
    }

    const encryptedData = data['_encrypted'] as Record<string, EncryptedField> | undefined
    const signature = data['_signature'] as string | undefined

    if (!encryptedData) {
      // 没有加密数据，直接返回原数据
      return { ...data }
    }

    if (typeof encryptedData !== 'object' || Array.isArray(encryptedData)) {
      return yield* Effect.fail(
        new DataValidationError({
          message: 'decryptFields: _encrypted 字段必须是一个对象',
          field: '_encrypted',
        }),
      )
    }

    // Derive key for signature verification using the saved salt
    const signatureSalt = data['_signatureSalt'] as string | undefined
    const saltBuffer = signatureSalt ? Buffer.from(signatureSalt, 'hex') : undefined
    const { key: keyBuffer } = yield* deriveKeyFromRedacted(encryptionKey, saltBuffer)

    // Verify HMAC signature if present (backward compatible: skip if no signature)
    if (signature) {
      const hmac = crypto.createHmac('sha256', keyBuffer)
      // Compute signature over data without _signature field, using canonical JSON
      const dataForSig: Record<string, unknown> = {}
      for (const key of Object.keys(data).sort()) {
        if (key !== '_signature' && key !== '_signatureSalt') {
          dataForSig[key] = data[key]
        }
      }
      hmac.update(JSON.stringify(dataForSig))
      const expectedSignature = hmac.digest('hex')

      // Use timing-safe comparison to prevent timing attacks
      const signatureBuffer = Buffer.from(signature, 'hex')
      const expectedBuffer = Buffer.from(expectedSignature, 'hex')

      if (
        signatureBuffer.length !== expectedBuffer.length ||
        !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)
      ) {
        return yield* Effect.fail(
          new EncryptionFormatError({
            message: 'HMAC signature verification failed: data may have been tampered with',
            operation: 'decrypt',
            cause: undefined,
          }),
        )
      }
    } else {
      // No signature found - this is legacy data, log a warning but continue
      yield* Effect.logWarning(
        'Encrypted data lacks HMAC signature. Consider re-encrypting with updated version for enhanced security.',
      )
    }

    // Decrypt all fields atomically (fixes partial decryption leak issue)
    const decryptedFields: Array<{ path: string; value: unknown }> = []

    for (const [path, encryptedField] of Object.entries(encryptedData)) {
      const json = yield* Effect.try({
        try: () => Buffer.from(encryptedField, 'base64').toString('utf8'),
        catch: (error) =>
          new EncryptionFormatError({
            message: `字段 [${path}] Base64 解码失败: ${error}`,
            operation: 'decrypt',
            cause: error,
          }),
      })

      const parsed = yield* Effect.try({
        try: () =>
          JSON.parse(json) as {
            s?: string
            i: string
            a: string
            d: string
            t: string
          },
        catch: (error) =>
          new EncryptionFormatError({
            message: `字段 [${path}] JSON 解析失败: ${error}`,
            operation: 'decrypt',
            cause: error,
          }),
      })

      const salt = parsed.s ? Buffer.from(parsed.s, 'hex') : Buffer.alloc(0)

      // 派生密钥（使用 Redacted 安全地提取密钥值）
      const { key: fieldKeyBuffer } = yield* deriveKeyFromRedacted(encryptionKey, salt)
      const decrypted = yield* decrypt(encryptedField, fieldKeyBuffer)

      decryptedFields.push({ path, value: decrypted.data })
    }

    // Apply all decrypted fields atomically
    const result: Record<string, unknown> = { ...data }
    delete result['_encrypted']
    delete result['_signature']

    for (const { path, value } of decryptedFields) {
      yield* setValueByPath(result, path, value)
    }

    return result
  })
