import * as Effect from 'effect/Effect'
import { EncryptionError } from './types'
import * as crypto from 'node:crypto'

/**
 * 从密钥派生 32 字节的 AES-256 密钥
 *
 * @param key - 密钥（字符串或字节数组）
 * @param salt - 可选的 salt（用于解密时使用已保存的 salt）
 * @returns 返回 32 字节的密钥 Buffer 和使用的 salt
 */
export const deriveKey = (
  key: string | Uint8Array,
  salt?: Buffer,
): Effect.Effect<{ key: Buffer; salt: Buffer }, EncryptionError> =>
  Effect.gen(function* () {
    const isStringKey = typeof key === 'string'
    const isUint8Key = !isStringKey && key.length === 32

    if (isStringKey) {
      const saltValue = salt ?? crypto.randomBytes(16)
      const derivedKey = yield* Effect.try({
        try: () => crypto.pbkdf2Sync(key, saltValue, 100000, 32, 'sha256'),
        catch: (error) =>
          new EncryptionError({
            message: `密钥派生失败: ${error}`,
            operation: 'deriveKey',
          }),
      })
      return { key: derivedKey, salt: saltValue }
    }

    if (isUint8Key) {
      return { key: Buffer.from(key), salt: Buffer.alloc(16) }
    }

    return yield* Effect.fail(
      new EncryptionError({
        message: '密钥长度必须是 32 字节',
        operation: 'deriveKey',
      }),
    )
  })

/**
 * 加密数据（AES-256-GCM）
 *
 * @param data - 要加密的数据
 * @param key - 32 字节的密钥
 * @returns 返回加密后的对象，包含 data、iv、authTag
 */
export const encrypt = (
  data: string,
  key: Buffer,
): Effect.Effect<{ data: string; iv: string; authTag: string }, EncryptionError> =>
  Effect.try({
    try: () => {
      const iv = crypto.randomBytes(12)
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
      let encrypted = cipher.update(data, 'utf8', 'hex')
      encrypted += cipher.final('hex')
      const authTag = cipher.getAuthTag()
      return {
        data: encrypted,
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
      }
    },
    catch: (error) =>
      new EncryptionError({
        message: `加密失败: ${error}`,
        operation: 'encrypt',
      }),
  })

/**
 * 解密数据（AES-256-GCM）
 *
 * @param encryptedData - 加密的数据对象
 * @param key - 32 字节的密钥
 * @returns 返回解密后的字符串
 */
export const decrypt = (
  encryptedData: { data: string; iv: string; authTag: string },
  key: Buffer,
): Effect.Effect<string, EncryptionError> =>
  Effect.try({
    try: () => {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(encryptedData.iv, 'hex'),
      )
      decipher.setAuthTag(Buffer.from(encryptedData.authTag, 'hex'))
      let decrypted = decipher.update(encryptedData.data, 'hex', 'utf8')
      decrypted += decipher.final('utf8')
      return decrypted
    },
    catch: (error) =>
      new EncryptionError({
        message: `解密失败: ${error}`,
        operation: 'decrypt',
      }),
  })
