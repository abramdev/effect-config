import { describe, it, expect } from 'vitest'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Redacted from 'effect/Redacted'
import {
  SENSITIVE_FIELD,
  getSensitiveFieldPaths,
  encryptFields,
  decryptFields,
} from '../src/sensitive'
import { EncryptionKeyError, EncryptionFormatError, EncryptionOperationError } from '../src/errors'
import type { EncryptionKey } from '../src/crypto'

describe('fieldCrypto', () => {
  describe('annotations', () => {
    it('should add sensitive annotation to Schema', () => {
      const schema = Schema.Struct({
        apiKey: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        theme: Schema.String,
      })

      const annotations = (schema as any).ast?.propertySignatures?.[0]?.type?.annotations

      expect(annotations).toBeDefined()
      expect(annotations?.[SENSITIVE_FIELD]).toBe(true)
    })
  })

  describe('getSensitiveFieldPaths', () => {
    it('should identify top-level sensitive fields', async () => {
      const schema = Schema.Struct({
        apiKey: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        theme: Schema.String,
      })

      const paths = await Effect.runPromise(getSensitiveFieldPaths(schema))
      expect(paths).toEqual(['apiKey'])
    })

    it('should identify nested sensitive fields', async () => {
      const schema = Schema.Struct({
        theme: Schema.String,
        database: Schema.Struct({
          host: Schema.String,
          password: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        }),
      })

      const paths = await Effect.runPromise(getSensitiveFieldPaths(schema))
      expect(paths).toEqual(['database.password'])
    })

    it('should identify multiple sensitive fields', async () => {
      const schema = Schema.Struct({
        apiKey: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        secret: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        theme: Schema.String,
        database: Schema.Struct({
          password: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        }),
      })

      const paths = await Effect.runPromise(getSensitiveFieldPaths(schema))
      expect(paths).toEqual(['apiKey', 'secret', 'database.password'])
    })

    it('should return empty array for Schema without sensitive fields', async () => {
      const schema = Schema.Struct({
        theme: Schema.String,
        language: Schema.String,
      })

      const paths = await Effect.runPromise(getSensitiveFieldPaths(schema))
      expect(paths).toEqual([])
    })
  })

  describe('encryptFields', () => {
    it('should encrypt specified sensitive fields', async () => {
      const encryptionKey = Redacted.make('test-encryption-key')
      const originalData = {
        theme: 'dark',
        apiKey: 'secret-key-123',
        language: 'zh-CN',
      }

      const sensitivePaths = ['apiKey']

      const result = await Effect.runPromise(
        encryptFields(originalData, sensitivePaths, encryptionKey),
      )

      expect(result.theme).toBe('dark')
      expect(result.language).toBe('zh-CN')
      expect(result.apiKey).toBeUndefined()
      expect((result as any)['_encrypted']).toBeDefined()
      expect((result as any)['_encrypted']?.['apiKey']).toBeDefined()
      expect(typeof (result as any)['_encrypted']?.['apiKey']).toBe('string')

      // Verify encrypted data format: base64 encoded JSON string
      const encryptedValue = (result as any)['_encrypted']?.['apiKey']
      const decoded = Buffer.from(encryptedValue as string, 'base64').toString('utf8')
      const parsed = JSON.parse(decoded)
      expect(parsed.s).toBeDefined()
      expect(parsed.i).toBeDefined()
      expect(parsed.a).toBeDefined()
      expect(parsed.d).toBeDefined()

      // Verify decrypted value equals original value
      const decrypted = await Effect.runPromise(decryptFields(result, encryptionKey))
      expect(decrypted.apiKey).toBe(originalData.apiKey)
    })

    it('should encrypt nested sensitive fields', async () => {
      const encryptionKey = Redacted.make('test-encryption-key')
      const originalData = {
        theme: 'dark',
        database: {
          host: 'localhost',
          port: 5432,
          password: 'secret-password',
        },
      }

      const sensitivePaths = ['database.password']

      const result = await Effect.runPromise(
        encryptFields(originalData, sensitivePaths, encryptionKey),
      )

      expect(result.theme).toBe('dark')
      expect((result as any).database.host).toBe('localhost')
      expect((result as any).database.port).toBe(5432)
      expect((result as any).database.password).toBeUndefined()
      expect((result as any)['_encrypted']?.['database.password']).toBeDefined()
    })

    it('should not encrypt nonexistent fields', async () => {
      const data = {
        theme: 'dark',
      }

      const sensitivePaths = ['nonexistent']
      const encryptionKey = Redacted.make('test-encryption-key')

      const result = await Effect.runPromise(encryptFields(data, sensitivePaths, encryptionKey))

      expect(result.theme).toBe('dark')
      expect(result['_encrypted']).toBeUndefined()
    })

    it('should keep original data when no sensitive fields', async () => {
      const data = {
        theme: 'dark',
        language: 'zh-CN',
      }

      const sensitivePaths: string[] = []
      const encryptionKey = Redacted.make('test-encryption-key')

      const result = await Effect.runPromise(encryptFields(data, sensitivePaths, encryptionKey))

      expect(result).toEqual(data)
    })
  })

  describe('decryptFields', () => {
    it('should decrypt specified sensitive fields', async () => {
      const encryptionKey = Redacted.make('test-encryption-key')

      const result = await Effect.runPromise(
        Effect.gen(function* () {
          const originalData = {
            theme: 'dark',
            language: 'zh-CN',
            apiKey: 'secret-key-123',
          }

          const encrypted = yield* encryptFields(originalData, ['apiKey'], encryptionKey)

          const decrypted = yield* decryptFields(
            encrypted as Record<string, unknown>,
            encryptionKey,
          )

          return decrypted
        }),
      )

      expect(result.theme).toBe('dark')
      expect(result.language).toBe('zh-CN')
      expect(result.apiKey).toBe('secret-key-123')
      expect(result['_encrypted']).toBeUndefined()
    })

    it('should decrypt nested sensitive fields', async () => {
      const encryptionKey = Redacted.make('test-encryption-key')

      const result = await Effect.runPromise(
        Effect.gen(function* () {
          const originalData = {
            theme: 'dark',
            database: {
              host: 'localhost',
              port: 5432,
              password: 'secret-password',
            },
          }

          const encrypted = yield* encryptFields(originalData, ['database.password'], encryptionKey)

          const decrypted = yield* decryptFields(
            encrypted as Record<string, unknown>,
            encryptionKey,
          )

          return decrypted
        }),
      )

      expect(result.theme).toBe('dark')
      expect((result as any).database.host).toBe('localhost')
      expect((result as any).database.port).toBe(5432)
      expect((result as any).database.password).toBe('secret-password')
      expect(result['_encrypted']).toBeUndefined()
    })

    it('should keep original data when no encrypted data', async () => {
      const data = {
        theme: 'dark',
        language: 'zh-CN',
      }

      const encryptionKey = Redacted.make('test-encryption-key')

      const result = await Effect.runPromise(decryptFields(data, encryptionKey))

      expect(result).toEqual(data)
    })

    it('should correctly decrypt multiple sensitive fields', async () => {
      const encryptionKey = Redacted.make('test-encryption-key')

      const result = await Effect.runPromise(
        Effect.gen(function* () {
          const originalData = {
            theme: 'dark',
            apiKey: 'key-1',
            secret: 'key-2',
          }

          const encrypted = yield* encryptFields(originalData, ['apiKey', 'secret'], encryptionKey)

          const decrypted = yield* decryptFields(
            encrypted as Record<string, unknown>,
            encryptionKey,
          )

          return decrypted
        }),
      )

      expect(result.theme).toBe('dark')
      expect(result.apiKey).toBe('key-1')
      expect(result.secret).toBe('key-2')
      expect(result['_encrypted']).toBeUndefined()
    })
  })

  describe('encryption/decryption roundtrip', () => {
    it('should be able to encrypt and decrypt the same data', async () => {
      const originalData = {
        theme: 'dark',
        language: 'zh-CN',
        apiKey: 'secret-api-key-123456',
        database: {
          host: 'localhost',
          port: 5432,
          password: 'secure-password-789',
        },
      }

      const sensitivePaths = ['apiKey', 'database.password']
      const encryptionKey = Redacted.make('test-encryption-key')

      const finalData = await Effect.runPromise(
        Effect.gen(function* () {
          const encrypted = yield* encryptFields(originalData, sensitivePaths, encryptionKey)

          const decrypted = yield* decryptFields(
            encrypted as Record<string, unknown>,
            encryptionKey,
          )

          return decrypted
        }),
      )

      expect(finalData.theme).toBe(originalData.theme)
      expect(finalData.language).toBe(originalData.language)
      expect(finalData.apiKey).toBe(originalData.apiKey)
      expect((finalData as any).database.host).toBe((originalData as any).database.host)
      expect((finalData as any).database.port).toBe((originalData as any).database.port)
      expect((finalData as any).database.password).toBe((originalData as any).database.password)
    })

    it('should correctly handle Chinese sensitive data', async () => {
      const originalData = {
        username: '测试用户',
        password: '测试密码',
      }

      const sensitivePaths = ['password']
      const encryptionKey = Redacted.make('测试密钥')

      const finalData = await Effect.runPromise(
        Effect.gen(function* () {
          const encrypted = yield* encryptFields(originalData, sensitivePaths, encryptionKey)

          const decrypted = yield* decryptFields(
            encrypted as Record<string, unknown>,
            encryptionKey,
          )

          return decrypted
        }),
      )

      expect(finalData.username).toBe(originalData.username)
      expect(finalData.password).toBe(originalData.password)
    })
  })

  describe('Uint8Array key tests', () => {
    it('should use Uint8Array key to encrypt fields', async () => {
      const data = {
        theme: 'dark',
        apiKey: 'secret-key-123',
        language: 'zh-CN',
      }

      const keyArray = new Uint8Array(32)
      for (let i = 0; i < 32; i++) {
        keyArray[i] = i
      }
      const encryptionKey = keyArray as EncryptionKey

      const result = await Effect.runPromise(encryptFields(data, ['apiKey'], encryptionKey))
      const decrypted = await Effect.runPromise(decryptFields(result, encryptionKey))

      expect(result.apiKey).toBeUndefined()
      expect(result['_encrypted']).toBeDefined()
      expect(decrypted.apiKey).toBe('secret-key-123')
      expect(decrypted.theme).toBe('dark')
      expect(decrypted.language).toBe('zh-CN')
    })

    it('should use Uint8Array key to encrypt multiple fields', async () => {
      const data = {
        apiKey: 'key-1',
        secret: 'key-2',
        language: 'zh-CN',
      }

      const keyArray = new Uint8Array(32)
      for (let i = 0; i < 32; i++) {
        keyArray[i] = i
      }
      const encryptionKey: EncryptionKey = keyArray

      const result = await Effect.runPromise(
        encryptFields(data, ['apiKey', 'secret'], encryptionKey),
      )
      const decrypted = await Effect.runPromise(decryptFields(result, encryptionKey))

      expect(result.apiKey).toBeUndefined()
      expect(result.secret).toBeUndefined()
      expect(decrypted.apiKey).toBe('key-1')
      expect(decrypted.secret).toBe('key-2')
    })

    it('should use Uint8Array key to encrypt nested fields', async () => {
      const keyArray = new Uint8Array(32)
      for (let i = 0; i < 32; i++) {
        keyArray[i] = i
      }
      const encryptionKey: EncryptionKey = keyArray

      const originalData = {
        theme: 'dark',
        database: {
          host: 'localhost',
          port: 5432,
          password: 'secure-password',
        },
      }

      const result = await Effect.runPromise(
        encryptFields(originalData, ['database.password'], encryptionKey),
      )

      expect(result.theme).toBe('dark')
      expect((result as any).database.host).toBe('localhost')
      expect((result as any).database.port).toBe(5432)
      expect((result as any).database.password).toBeUndefined()
      expect(result['_encrypted']).toBeDefined()

      const decrypted = await Effect.runPromise(decryptFields(result, encryptionKey))
      expect((decrypted as any).database.host).toBe('localhost')
      expect((decrypted as any).database.port).toBe(5432)
      expect((decrypted as any).database.password).toBe('secure-password')
    })
  })

  describe('Type fidelity tests', () => {
    it('should correctly restore number type', async () => {
      const encryptionKey = Redacted.make('test-key')
      const originalData = {
        theme: 'dark',
        port: 5432,
        apiKey: 'secret-key',
      }

      const result = await Effect.runPromise(
        Effect.gen(function* () {
          const encrypted = yield* encryptFields(originalData, ['port'], encryptionKey)
          const decrypted = yield* decryptFields(
            encrypted as Record<string, unknown>,
            encryptionKey,
          )
          return decrypted
        }),
      )

      expect(result.theme).toBe('dark')
      expect(result.port).toBe(5432)
      expect(typeof result.port).toBe('number')
      expect(result.apiKey).toBe('secret-key')
      expect(result['_encrypted']).toBeUndefined()
    })

    it('should correctly restore boolean type', async () => {
      const encryptionKey = Redacted.make('test-key')
      const originalData = {
        enabled: true,
        apiKey: 'secret-key',
      }

      const result = await Effect.runPromise(
        Effect.gen(function* () {
          const encrypted = yield* encryptFields(originalData, ['enabled'], encryptionKey)
          const decrypted = yield* decryptFields(
            encrypted as Record<string, unknown>,
            encryptionKey,
          )
          return decrypted
        }),
      )

      expect(result.enabled).toBe(true)
      expect(typeof result.enabled).toBe('boolean')
      expect(result.apiKey).toBe('secret-key')
      expect(result['_encrypted']).toBeUndefined()
    })

    it('should correctly restore multiple different type fields', async () => {
      const encryptionKey = Redacted.make('test-key')
      const originalData = {
        name: 'app-name',
        port: 8080,
        enabled: false,
        apiKey: 'secret-key',
      }

      const result = await Effect.runPromise(
        Effect.gen(function* () {
          const encrypted = yield* encryptFields(
            originalData,
            ['port', 'enabled', 'apiKey'],
            encryptionKey,
          )
          const decrypted = yield* decryptFields(
            encrypted as Record<string, unknown>,
            encryptionKey,
          )
          return decrypted
        }),
      )

      expect(result.name).toBe('app-name')
      expect(result.port).toBe(8080)
      expect(typeof result.port).toBe('number')
      expect(result.enabled).toBe(false)
      expect(typeof result.enabled).toBe('boolean')
      expect(result.apiKey).toBe('secret-key')
      expect(typeof result.apiKey).toBe('string')
      expect(result['_encrypted']).toBeUndefined()
    })
  })

  describe('Security integrity tests', () => {
    it('should reject tampered encrypted data', async () => {
      const encryptionKey = Redacted.make('test-key')
      const originalData = {
        theme: 'dark',
        apiKey: 'secret-key-123',
      }

      const encrypted = await Effect.runPromise(
        encryptFields(originalData, ['apiKey'], encryptionKey),
      )

      const tampered = { ...encrypted }
      const originalEncrypted = (tampered as any)._encrypted?.['apiKey']
      ;(tampered as any)._encrypted = {
        apiKey: (originalEncrypted as string).slice(0, -10) + 'invalid',
      }

      const result = await Effect.runPromise(Effect.either(decryptFields(tampered, encryptionKey)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(
          result.left instanceof EncryptionKeyError ||
            result.left instanceof EncryptionFormatError ||
            result.left instanceof EncryptionOperationError,
        ).toBe(true)
      }
    })

    it('should reject invalid base64 data', async () => {
      const encryptionKey = Redacted.make('test-key')
      const data = {
        _encrypted: { apiKey: 'invalid-base64!!!' },
        theme: 'dark',
      }

      const result = await Effect.runPromise(Effect.either(decryptFields(data, encryptionKey)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(
          result.left instanceof EncryptionKeyError ||
            result.left instanceof EncryptionFormatError ||
            result.left instanceof EncryptionOperationError,
        ).toBe(true)
        expect(result.left.message).toContain('failed')
      }
    })

    it('should reject encrypted data missing required fields', async () => {
      const encryptionKey = Redacted.make('test-key')
      const invalidEncrypted = Buffer.from(JSON.stringify({ s: 'aa', i: 'bb' })).toString('base64')
      const data = {
        _encrypted: { apiKey: invalidEncrypted },
        theme: 'dark',
      }

      const result = await Effect.runPromise(Effect.either(decryptFields(data, encryptionKey)))

      expect(result._tag).toBe('Left')
    })
  })
})
