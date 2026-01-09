import { describe, it, expect } from 'bun:test'
import * as Effect from 'effect/Effect'
import { deriveKey, encrypt, decrypt } from '../src/crypto'
import { EncryptionError } from '../src/types'

describe('crypto', () => {
  describe('deriveKey', () => {
    it('should derive key from string password', async () => {
      const result = await Effect.runPromise(deriveKey('password123'))

      expect(result.key).toBeInstanceOf(Buffer)
      expect(result.key.length).toBe(32) // AES-256 需要 32 字节密钥
      expect(result.salt).toBeInstanceOf(Buffer)
      expect(result.salt.length).toBe(16) // PBKDF2 默认 16 字节 salt
    })

    it('should derive consistent key with same password and salt', async () => {
      const password = 'password123'
      const result1 = await Effect.runPromise(deriveKey(password))
      const result2 = await Effect.runPromise(deriveKey(password, result1.salt))

      expect(result1.key.toString('hex')).toEqual(result2.key.toString('hex'))
      expect(result1.salt).toEqual(result2.salt)
    })

    it('should use 32-byte Uint8Array as key directly', async () => {
      const keyBytes = new Uint8Array(32)
      for (let i = 0; i < 32; i++) {
        keyBytes[i] = i
      }

      const result = await Effect.runPromise(deriveKey(keyBytes))

      expect(Buffer.from(result.key)).toEqual(Buffer.from(keyBytes))
      expect(result.salt).toBeInstanceOf(Buffer)
      expect(result.salt.length).toBe(16)
    })

    it('should fail for invalid key length', async () => {
      const keyBytes = new Uint8Array(16) // 不是 32 字节

      const result = await Effect.runPromise(Effect.either(deriveKey(keyBytes)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(EncryptionError)
        expect(result.left.message).toContain('密钥长度必须是 32 字节')
      }
    })
  })

  describe('encrypt', () => {
    it('should encrypt data successfully', async () => {
      const key = Buffer.alloc(32, 0) // 32 字节的零密钥
      const plaintext = 'secret message'

      const result = await Effect.runPromise(encrypt(plaintext, key))

      expect(result.data).toBeDefined()
      expect(result.data).toBeTypeOf('string')
      expect(result.iv).toBeDefined()
      expect(result.iv.length).toBe(24) // 12 字节的 hex 编码 IV
      expect(result.authTag).toBeDefined()
      expect(result.authTag.length).toBe(32) // 16 字节的 hex 编码 authTag
    })

    it('should produce different ciphertext for same plaintext', async () => {
      const key = Buffer.alloc(32, 0)
      const plaintext = 'secret message'

      const result1 = await Effect.runPromise(encrypt(plaintext, key))
      const result2 = await Effect.runPromise(encrypt(plaintext, key))

      // 由于使用随机 IV，加密结果应该不同
      expect(result1.data).not.toBe(result2.data)
      expect(result1.iv).not.toBe(result2.iv)
      expect(result1.authTag).not.toBe(result2.authTag)
    })
  })

  describe('decrypt', () => {
    it('should decrypt encrypted data', async () => {
      const key = Buffer.alloc(32, 0)
      const plaintext = 'secret message'

      const encrypted = await Effect.runPromise(encrypt(plaintext, key))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key))

      expect(decrypted).toBe(plaintext)
    })

    it('should decrypt unicode text correctly', async () => {
      const key = Buffer.alloc(32, 0)
      const plaintext = 'Hello 世界 🌍'

      const encrypted = await Effect.runPromise(encrypt(plaintext, key))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key))

      expect(decrypted).toBe(plaintext)
    })

    it('should decrypt empty string', async () => {
      const key = Buffer.alloc(32, 0)
      const plaintext = ''

      const encrypted = await Effect.runPromise(encrypt(plaintext, key))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key))

      expect(decrypted).toBe(plaintext)
    })

    it('should handle long text', async () => {
      const key = Buffer.alloc(32, 0)
      const plaintext = 'a'.repeat(10000)

      const encrypted = await Effect.runPromise(encrypt(plaintext, key))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key))

      expect(decrypted).toBe(plaintext)
    })

    it('should fail with wrong key', async () => {
      const correctKey = Buffer.alloc(32, 0)
      const wrongKey = Buffer.alloc(32, 1)
      const plaintext = 'secret message'

      const encrypted = await Effect.runPromise(encrypt(plaintext, correctKey))
      const result = await Effect.runPromise(Effect.either(decrypt(encrypted, wrongKey)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(EncryptionError)
        expect(result.left.message).toContain('解密失败')
        expect(result.left.operation).toBe('decrypt')
      }
    })

    it('should fail with tampered data', async () => {
      const key = Buffer.alloc(32, 0)
      const plaintext = 'secret message'

      const encrypted = await Effect.runPromise(encrypt(plaintext, key))
      const tamperedEncrypted = {
        ...encrypted,
        data: encrypted.data.slice(0, -1) + '0', // 修改最后一个字符
      }
      const result = await Effect.runPromise(Effect.either(decrypt(tamperedEncrypted, key)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(EncryptionError)
      }
    })

    it('should fail with invalid IV', async () => {
      const key = Buffer.alloc(32, 0)
      const invalidEncrypted = {
        data: 'abc',
        iv: 'invalid', // 不是 24 字符的 hex 字符串
        authTag: '012345678901234567890123456789012',
      }

      const result = await Effect.runPromise(Effect.either(decrypt(invalidEncrypted as any, key)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(EncryptionError)
      }
    })
  })

  describe('encrypt-decrypt roundtrip', () => {
    it('should handle roundtrip correctly', async () => {
      const key = await Effect.runPromise(deriveKey('my-secure-password'))
      const originalText = 'Important secret data!'

      const encrypted = await Effect.runPromise(encrypt(originalText, key.key))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key.key))

      expect(decrypted).toBe(originalText)
    })

    it('should handle multiple roundtrips', async () => {
      const key = await Effect.runPromise(deriveKey('password'))
      const texts = [
        'short',
        'medium length text',
        'a very long text that contains multiple sentences and special characters!@#$%',
        '1234567890',
        '',
      ]

      for (const text of texts) {
        const encrypted = await Effect.runPromise(encrypt(text, key.key))
        const decrypted = await Effect.runPromise(decrypt(encrypted, key.key))
        expect(decrypted).toBe(text)
      }
    })
  })
})
