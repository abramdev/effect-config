import { describe, it, expect } from 'bun:test'
import * as Effect from 'effect/Effect'
import { deriveKey, encrypt, decrypt } from '../src/crypto'
import { EncryptionKeyError, EncryptionFormatError, EncryptionOperationError } from '../src/errors'
import * as crypto from 'node:crypto'

describe('crypto', () => {
  describe('deriveKey', () => {
    it('should derive key from string password', async () => {
      const result = await Effect.runPromise(deriveKey('password123'))

      expect(result.key).toBeInstanceOf(Buffer)
      expect(result.key.length).toBe(32)
      expect(result.salt).toBeInstanceOf(Buffer)
      expect(result.salt.length).toBe(16)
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
      const keyBytes = new Uint8Array(16)

      const result = await Effect.runPromise(Effect.either(deriveKey(keyBytes)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(EncryptionKeyError)
        expect(result.left.message).toContain('密钥长度必须是 32 字节')
      }
    })
  })

  describe('encrypt', () => {
    it('should encrypt data successfully', async () => {
      const key = Buffer.alloc(32, 0)
      const salt = crypto.randomBytes(16)
      const plaintext = 'secret message'

      const result = await Effect.runPromise(encrypt(plaintext, key, salt))

      expect(result).toBeTypeOf('string')
      expect(result.length).toBeGreaterThan(0)

      const decoded = Buffer.from(result, 'base64').toString('utf8')
      const parsed = JSON.parse(decoded)
      expect(parsed.s).toBeDefined()
      expect(parsed.i).toBeDefined()
      expect(parsed.a).toBeDefined()
      expect(parsed.d).toBeDefined()
    })

    it('should produce different ciphertext for same plaintext', async () => {
      const key = Buffer.alloc(32, 0)
      const salt = crypto.randomBytes(16)
      const plaintext = 'secret message'

      const result1 = await Effect.runPromise(encrypt(plaintext, key, salt))
      const result2 = await Effect.runPromise(encrypt(plaintext, key, salt))

      expect(result1).not.toBe(result2)
    })
  })

  describe('decrypt', () => {
    it('should decrypt encrypted data', async () => {
      const key = Buffer.alloc(32, 0)
      const salt = crypto.randomBytes(16)
      const plaintext = 'secret message'

      const encrypted = await Effect.runPromise(encrypt(plaintext, key, salt))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key))

      expect(decrypted.data).toBe(plaintext)
    })

    it('should decrypt unicode text correctly', async () => {
      const key = Buffer.alloc(32, 0)
      const salt = crypto.randomBytes(16)
      const plaintext = 'Hello 世界 🌍'

      const encrypted = await Effect.runPromise(encrypt(plaintext, key, salt))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key))

      expect(decrypted.data).toBe(plaintext)
    })

    it('should decrypt empty string', async () => {
      const key = Buffer.alloc(32, 0)
      const salt = crypto.randomBytes(16)
      const plaintext = ''

      const encrypted = await Effect.runPromise(encrypt(plaintext, key, salt))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key))

      expect(decrypted.data).toBe(plaintext)
    })

    it('should handle long text', async () => {
      const key = Buffer.alloc(32, 0)
      const salt = crypto.randomBytes(16)
      const plaintext = 'a'.repeat(10000)

      const encrypted = await Effect.runPromise(encrypt(plaintext, key, salt))
      const decrypted = await Effect.runPromise(decrypt(encrypted, key))

      expect(decrypted.data).toBe(plaintext)
    })

    it('should fail with wrong key', async () => {
      const correctKey = Buffer.alloc(32, 0)
      const wrongKey = Buffer.alloc(32, 1)
      const salt = crypto.randomBytes(16)
      const plaintext = 'secret message'

      const encrypted = await Effect.runPromise(encrypt(plaintext, correctKey, salt))
      const result = await Effect.runPromise(Effect.either(decrypt(encrypted, wrongKey)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(EncryptionOperationError)
        expect(result.left.message).toContain('解密失败')
        expect(result.left.operation).toBe('decrypt')
      }
    })

    it('should fail with tampered data', async () => {
      const key = Buffer.alloc(32, 0)
      const salt = crypto.randomBytes(16)
      const plaintext = 'secret message'

      const encrypted = await Effect.runPromise(encrypt(plaintext, key, salt))
      const tamperedEncrypted = encrypted.slice(0, -5) + '00000'
      const result = await Effect.runPromise(Effect.either(decrypt(tamperedEncrypted, key)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        // 篡改数据可能导致 EncryptionFormatError 或 EncryptionOperationError
        expect(
          result.left instanceof EncryptionFormatError ||
            result.left instanceof EncryptionOperationError,
        ).toBe(true)
      }
    })

    it('should fail with invalid IV', async () => {
      const key = Buffer.alloc(32, 0)
      const invalidEncrypted = {
        data: 'abc',
        iv: 'invalid',
        authTag: '012345678901234567890123456789012',
      }

      const result = await Effect.runPromise(Effect.either(decrypt(invalidEncrypted as any, key)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        // 无效的 IV 可能导致 EncryptionFormatError
        expect(
          result.left instanceof EncryptionFormatError ||
            result.left instanceof EncryptionOperationError,
        ).toBe(true)
      }
    })
  })

  describe('encrypt-decrypt roundtrip', () => {
    it('should handle roundtrip correctly', async () => {
      const keyResult = await Effect.runPromise(deriveKey('my-secure-password'))
      const originalText = 'Important secret data!'

      const encrypted = await Effect.runPromise(
        encrypt(originalText, keyResult.key, keyResult.salt),
      )
      const decrypted = await Effect.runPromise(decrypt(encrypted, keyResult.key))

      expect(decrypted.data).toBe(originalText)
    })

    it('should handle multiple roundtrips', async () => {
      const keyResult = await Effect.runPromise(deriveKey('password'))
      const texts = [
        'short',
        'medium length text',
        'a very long text that contains multiple sentences and special characters!@#$%',
        '1234567890',
        '',
      ]

      for (const text of texts) {
        const encrypted = await Effect.runPromise(encrypt(text, keyResult.key, keyResult.salt))
        const decrypted = await Effect.runPromise(decrypt(encrypted, keyResult.key))
        expect(decrypted.data).toBe(text)
      }
    })
  })
})
