import { describe, it, expect } from 'bun:test'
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

describe('fieldCrypto', () => {
  describe('annotations', () => {
    it('应该为 Schema 添加敏感标记', () => {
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
    it('应该识别顶层敏感字段', async () => {
      const schema = Schema.Struct({
        apiKey: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        theme: Schema.String,
      })

      const paths = await Effect.runPromise(getSensitiveFieldPaths(schema))
      expect(paths).toEqual(['apiKey'])
    })

    it('应该识别嵌套敏感字段', async () => {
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

    it('应该识别多个敏感字段', async () => {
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

    it('空 Schema 应该返回空数组', async () => {
      const schema = Schema.Struct({
        theme: Schema.String,
        language: Schema.String,
      })

      const paths = await Effect.runPromise(getSensitiveFieldPaths(schema))
      expect(paths).toEqual([])
    })
  })

  describe('encryptFields', () => {
    it('应该加密指定的敏感字段', async () => {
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
      expect(result['_encrypted']).toBeDefined()
      expect(result['_encrypted']?.['apiKey']).toBeDefined()
      expect(typeof result['_encrypted']?.['apiKey']).toBe('string')

      // 验证加密数据格式: base64 编码的 JSON 字符串
      const encryptedValue = result['_encrypted']?.['apiKey']
      const decoded = Buffer.from(encryptedValue as string, 'base64').toString('utf8')
      const parsed = JSON.parse(decoded)
      expect(parsed.s).toBeDefined()
      expect(parsed.i).toBeDefined()
      expect(parsed.a).toBeDefined()
      expect(parsed.d).toBeDefined()

      // 验证解密后的值等于原始值
      const decrypted = await Effect.runPromise(decryptFields(result, encryptionKey))
      expect(decrypted.apiKey).toBe(originalData.apiKey)
    })

    it('应该加密嵌套敏感字段', async () => {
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
      expect(result['_encrypted']?.['database.password']).toBeDefined()
    })

    it('不存在的字段不应该加密', async () => {
      const data = {
        theme: 'dark',
      }

      const sensitivePaths = ['nonexistent']
      const encryptionKey = Redacted.make('test-encryption-key')

      const result = await Effect.runPromise(encryptFields(data, sensitivePaths, encryptionKey))

      expect(result.theme).toBe('dark')
      expect(result['_encrypted']).toBeUndefined()
    })

    it('没有敏感字段时应该保持原样', async () => {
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
    it('应该解密指定的敏感字段', async () => {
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

    it('应该解密嵌套敏感字段', async () => {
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

    it('没有加密数据时应该保持原样', async () => {
      const data = {
        theme: 'dark',
        language: 'zh-CN',
      }

      const encryptionKey = Redacted.make('test-encryption-key')

      const result = await Effect.runPromise(decryptFields(data, encryptionKey))

      expect(result).toEqual(data)
    })

    it('应该正确解密多个敏感字段', async () => {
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
    it('应该能够加密和解密相同的数据', async () => {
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

    it('应该正确处理中文敏感数据', async () => {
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

  describe('Uint8Array 密钥测试', () => {
    it('应该使用 Uint8Array 密钥加密字段', async () => {
      const data = {
        theme: 'dark',
        apiKey: 'secret-key-123',
        language: 'zh-CN',
      }

      const keyArray = new Uint8Array(32)
      for (let i = 0; i < 32; i++) {
        keyArray[i] = i
      }
      const encryptionKey = Redacted.make(keyArray)

      const result = await Effect.runPromise(encryptFields(data, ['apiKey'], encryptionKey))
      const decrypted = await Effect.runPromise(decryptFields(result, encryptionKey))

      expect(result.apiKey).toBeUndefined()
      expect(result['_encrypted']).toBeDefined()
      expect(decrypted.apiKey).toBe('secret-key-123')
      expect(decrypted.theme).toBe('dark')
      expect(decrypted.language).toBe('zh-CN')
    })

    it('应该使用 Uint8Array 密钥加密多个字段', async () => {
      const data = {
        theme: 'dark',
        apiKey: 'key-1',
        secret: 'key-2',
      }

      const keyArray = new Uint8Array(32)
      for (let i = 0; i < 32; i++) {
        keyArray[i] = i
      }
      const encryptionKey = Redacted.make(keyArray)

      const result = await Effect.runPromise(
        encryptFields(data, ['apiKey', 'secret'], encryptionKey),
      )
      const decrypted = await Effect.runPromise(decryptFields(result, encryptionKey))

      expect(result.apiKey).toBeUndefined()
      expect(result.secret).toBeUndefined()
      expect(decrypted.apiKey).toBe('key-1')
      expect(decrypted.secret).toBe('key-2')
    })

    it('应该使用 Uint8Array 密钥加密嵌套字段', async () => {
      const keyArray = new Uint8Array(32)
      for (let i = 0; i < 32; i++) {
        keyArray[i] = i
      }
      const encryptionKey = Redacted.make(keyArray)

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

  describe('类型保真测试', () => {
    it('应该正确还原 number 类型', async () => {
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

    it('应该正确还原 boolean 类型', async () => {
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

    it('应该正确还原多个不同类型的字段', async () => {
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

  describe('安全完整性测试', () => {
    it('应该拒绝被篡改的加密数据', async () => {
      const encryptionKey = Redacted.make('test-key')
      const originalData = {
        theme: 'dark',
        apiKey: 'secret-key-123',
      }

      const encrypted = await Effect.runPromise(
        encryptFields(originalData, ['apiKey'], encryptionKey),
      )

      const tampered = { ...encrypted }
      const originalEncrypted = tampered._encrypted?.['apiKey']
      tampered._encrypted = { apiKey: (originalEncrypted as string).slice(0, -10) + 'invalid' }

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

    it('应该拒绝无效的 base64 数据', async () => {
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
        expect(result.left.message).toContain('失败')
      }
    })

    it('应该拒绝缺少必需字段的加密数据', async () => {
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
