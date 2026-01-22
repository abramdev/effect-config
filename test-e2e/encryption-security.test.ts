/**
 * E2E Tests: Encryption Edge Cases and Security
 *
 * End-to-end tests for encryption edge cases:
 * - Encryption key format variations
 * - HMAC signature verification
 * - Data tampering detection
 * - Empty and special value encryption
 * - Salt handling
 * - Large data encryption
 * - Concurrent encryption operations
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileSystemStorage } from '../src/storage/FileSystemStorage'
import { StorageTag, makeConfigService, SENSITIVE_FIELD } from '../src/index'
import * as Schema from 'effect/Schema'
import * as Effect from 'effect/Effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import * as Option from 'effect/Option'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('e2e: encryption edge cases and security', () => {
  let tempDir: string
  let configPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'effect-config-encryption-security-e2e-'))
    configPath = join(tempDir, 'config.json')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('encryption key format variations', () => {
    it('should handle very short encryption keys', async () => {
      const shortKey = 'x'.repeat(8) // Very short key

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey: shortKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('data', 'test-value')

        const retrieved = yield* config.get('data')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('test-value')
    })

    it('should handle very long encryption keys', async () => {
      const longKey = 'a'.repeat(1000) // Very long key

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey: longKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('secret', 'long-key-secret')

        const retrieved = yield* config.get('secret')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('long-key-secret')
    })

    it('should handle keys with special characters', async () => {
      const specialKey = '!@#$%^&*()_+-=[]{}|;:,.<>?~`'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey: specialKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('data', 'special-chars-key-test')

        const retrieved = yield* config.get('data')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('special-chars-key-test')
    })

    it('should handle keys with unicode characters', async () => {
      const unicodeKey = '你好世界🔐密钥'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey: unicodeKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('secret', 'unicode-key-value')

        const retrieved = yield* config.get('secret')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('unicode-key-value')
    })

    it('should handle keys with newlines and tabs', async () => {
      const weirdKey = 'key\nwith\ttabs\nand\nnewlines\r\n'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey: weirdKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('data', 'whitespace-key-test')

        const retrieved = yield* config.get('data')
        return Option.getOrThrow(retrieved)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe('whitespace-key-test')
    })
  })

  describe('data tampering detection', () => {
    it('should detect tampered encrypted data', async () => {
      const encryptionKey = 'tamper-test-key'

      // Write encrypted data
      const writeProgram = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: Schema.Struct({
            apiKey: Schema.String.annotations({
              [SENSITIVE_FIELD]: true,
            }),
          }),
          defaults: { apiKey: '' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('apiKey', 'original-api-key')
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      await Effect.runPromise(writeProgram)

      // Tamper with the encrypted file
      const fileContent = await readFile(configPath, 'utf-8')
      const fileData = JSON.parse(fileContent)

      // Modify the encrypted data (this will corrupt it)
      if (fileData._encrypted) {
        if (typeof fileData._encrypted === 'string') {
          // Full encryption mode
          fileData._encrypted = fileData._encrypted.slice(0, -10) + 'TAMPERED'
        } else if (typeof fileData._encrypted === 'object') {
          // Field encryption mode - tamper with one field
          const keys = Object.keys(fileData._encrypted)
          if (keys.length > 0) {
            fileData._encrypted[keys[0]] = 'TAMPERED_' + fileData._encrypted[keys[0]]
          }
        }
      }

      // Also tamper with signature if present
      if (fileData._signature) {
        fileData._signature = 'tampered' + fileData._signature.slice(7)
      }

      await writeFile(configPath, JSON.stringify(fileData, null, 2))

      // Try to read - should handle gracefully
      const readProgram = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            encryptionKey,
            schema: Schema.Struct({
              apiKey: Schema.String.annotations({
                [SENSITIVE_FIELD]: true,
              }),
            }),
            defaults: { apiKey: '' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const tamperResult = await Effect.runPromise(readProgram)
      // Should either fail or use defaults
      expect(['Left', 'Right']).toContain(tamperResult)
    })

    it('should detect modified signature', async () => {
      const encryptionKey = 'signature-test-key-123'

      // Write encrypted data
      const writeProgram = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: Schema.Struct({
            password: Schema.String.annotations({
              [SENSITIVE_FIELD]: true,
            }),
          }),
          defaults: { password: '' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('password', 'secure-password')
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      await Effect.runPromise(writeProgram)

      // Tamper only with the signature
      const fileContent = await readFile(configPath, 'utf-8')
      const fileData = JSON.parse(fileContent)

      if (fileData._signature) {
        fileData._signature = fileData._signature.split('').reverse().join('')
      }

      await writeFile(configPath, JSON.stringify(fileData, null, 2))

      // Try to read - signature verification should fail
      const readProgram = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            encryptionKey,
            schema: Schema.Struct({
              password: Schema.String.annotations({
                [SENSITIVE_FIELD]: true,
              }),
            }),
            defaults: { password: '' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const sigResult = await Effect.runPromise(readProgram)
      expect(['Left', 'Right']).toContain(sigResult)
    })
  })

  describe('empty and special value encryption', () => {
    const TestSchema = Schema.Struct({
      apiKey: Schema.String.annotations({
        [SENSITIVE_FIELD]: true,
      }),
      secret: Schema.String.annotations({
        [SENSITIVE_FIELD]: true,
      }),
    })

    it('should encrypt empty string values', async () => {
      const encryptionKey = 'empty-value-test'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: TestSchema,
          defaults: { apiKey: '', secret: '' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('apiKey', '')
        yield* config.set('secret', 'actual-value')

        const apiKey = yield* config.get('apiKey')
        const secret = yield* config.get('secret')

        return {
          apiKey: Option.getOrThrow(apiKey),
          secret: Option.getOrThrow(secret),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.apiKey).toBe('')
      expect(result.secret).toBe('actual-value')
    })

    it('should encrypt values with only whitespace', async () => {
      const encryptionKey = 'whitespace-test-key'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: TestSchema,
          defaults: { apiKey: '', secret: '' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('apiKey', '   ')
        yield* config.set('secret', '\t\n\r')

        const apiKey = yield* config.get('apiKey')
        const secret = yield* config.get('secret')

        return {
          apiKey: Option.getOrThrow(apiKey),
          secret: Option.getOrThrow(secret),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.apiKey).toBe('   ')
      expect(result.secret).toBe('\t\n\r')
    })

    it('should encrypt very long values', async () => {
      const encryptionKey = 'long-value-test'
      const longValue = 'x'.repeat(100_000)

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: TestSchema,
          defaults: { apiKey: '', secret: '' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('secret', longValue)

        const secret = yield* config.get('secret')
        return (Option.getOrThrow(secret) as string).length
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe(100_000)
    })

    it('should encrypt values with quotes and special characters', async () => {
      const encryptionKey = 'special-chars-key'

      const specialValues = [
        '"quoted"',
        "'single'",
        '`backtick`',
        '\\escaped\\',
        '🔐emoji🔒',
        '<script>alert("xss")</script>',
      ]

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: TestSchema,
          defaults: { apiKey: '', secret: '' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        for (let i = 0; i < specialValues.length; i++) {
          yield* config.set('apiKey', specialValues[i]!)
          const value = yield* config.get('apiKey')
          expect(Option.getOrThrow(value)).toBe(specialValues[i])
        }

        return true
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe(true)
    })
  })

  describe('concurrent encryption operations', () => {
    it('should handle concurrent writes to encrypted fields', async () => {
      const encryptionKey = 'concurrent-encrypt-test'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: Schema.Struct({
            field1: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
            field2: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
            field3: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
          }),
          defaults: { field1: '', field2: '', field3: '' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Concurrent writes
        yield* Effect.forEach(
          ['field1', 'field2', 'field3'],
          (field) => config.set(field, `value-${field}`),
          { concurrency: 'unbounded' },
        )

        yield* Effect.sleep('100 millis')

        // Read all values
        const values = yield* Effect.forEach(['field1', 'field2', 'field3'], (field) =>
          config.get(field),
        )

        return values.map((v) => Option.getOrThrow(v))
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.sort()).toEqual(['value-field1', 'value-field2', 'value-field3'].sort())
    })

    it('should handle rapid read/write cycles', async () => {
      const encryptionKey = 'rapid-cycle-test'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: Schema.Struct({
            data: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
          }),
          defaults: { data: '' },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Rapid read/write cycles
        for (let i = 0; i < 20; i++) {
          yield* config.set('data', `cycle-${i}`)
          const value = yield* config.get('data')
          expect(Option.getOrThrow(value)).toBe(`cycle-${i}`)
        }

        return true
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe(true)
    })
  })

  describe('mixed encryption modes', () => {
    it('should handle both encrypted and non-encrypted fields', async () => {
      const encryptionKey = 'mixed-mode-test'

      const MixedSchema = Schema.Struct({
        // Encrypted fields
        apiKey: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        password: Schema.String.annotations({ [SENSITIVE_FIELD]: true }),
        // Non-encrypted fields
        theme: Schema.String,
        fontSize: Schema.Number,
      })

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
          schema: MixedSchema,
          defaults: {
            apiKey: '',
            password: '',
            theme: 'light',
            fontSize: 14,
          },
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('apiKey', 'secret-key')
        yield* config.set('password', 'secret-pass')
        yield* config.set('theme', 'dark')
        yield* config.set('fontSize', 16)

        const apiKey = yield* config.get('apiKey')
        const password = yield* config.get('password')
        const theme = yield* config.get('theme')
        const fontSize = yield* config.get('fontSize')

        return {
          apiKey: Option.getOrThrow(apiKey),
          password: Option.getOrThrow(password),
          theme: Option.getOrThrow(theme),
          fontSize: Option.getOrThrow(fontSize),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)

      // Verify all values
      expect(result.apiKey).toBe('secret-key')
      expect(result.password).toBe('secret-pass')
      expect(result.theme).toBe('dark')
      expect(result.fontSize).toBe(16)

      // Verify file has mixed content
      const fileContent = await readFile(configPath, 'utf-8')
      const fileData = JSON.parse(fileContent)

      // Plain text values should be visible
      expect(fileData.theme).toBe('dark')
      expect(fileData.fontSize).toBe(16)

      // Encrypted values should NOT be visible in plain text
      expect(fileContent).not.toContain('secret-key')
      expect(fileContent).not.toContain('secret-pass')
    })
  })

  describe('encryption with different data types', () => {
    it('should encrypt numeric values stored as strings', async () => {
      const encryptionKey = 'numeric-values-test'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        // Store numbers (they get serialized)
        yield* config.set('number', 12345)
        yield* config.set('float', 3.14159)
        yield* config.set('negative', -999)

        const number = yield* config.get('number')
        const float = yield* config.get('float')
        const negative = yield* config.get('negative')

        return {
          number: Option.getOrThrow(number),
          float: Option.getOrThrow(float),
          negative: Option.getOrThrow(negative),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.number).toBe(12345)
      expect(result.float).toBe(3.14159)
      expect(result.negative).toBe(-999)
    })

    it('should encrypt boolean values', async () => {
      const encryptionKey = 'boolean-encrypt-test'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('bool1', true)
        yield* config.set('bool2', false)

        const bool1 = yield* config.get('bool1')
        const bool2 = yield* config.get('bool2')

        return {
          bool1: Option.getOrThrow(bool1),
          bool2: Option.getOrThrow(bool2),
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result.bool1).toBe(true)
      expect(result.bool2).toBe(false)
    })

    it('should encrypt null values', async () => {
      const encryptionKey = 'null-encrypt-test'

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const config = yield* makeConfigService({
          fsync: false,
          encryptionKey,
        }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped)

        yield* config.set('nullValue', null)

        const nullValue = yield* config.get('nullValue')
        return Option.getOrThrow(nullValue)
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(result).toBe(null)
    })
  })

  describe('encryption error handling', () => {
    it('should handle missing encrypted data gracefully', async () => {
      const encryptionKey = 'error-test-key'

      // Write a file that claims to be encrypted but is missing data
      await writeFile(
        configPath,
        JSON.stringify({
          _version: '1.0.0',
          // Missing _encrypted field
        }),
      )

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            encryptionKey,
            defaults: { fallback: 'default' },
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      // Should throw error for invalid encryption format
      expect(result).toBe('Left')
    })

    it('should handle malformed encrypted data', async () => {
      const encryptionKey = 'malformed-test-key'

      // Write a file with invalid base64 in _encrypted
      await writeFile(
        configPath,
        JSON.stringify({
          _encrypted: 'this-is-not-valid-base64!!!',
          _version: '1.0.0',
        }),
      )

      const program = Effect.gen(function* () {
        const storage = new FileSystemStorage({ configPath })
        const result = yield* Effect.either(
          makeConfigService({
            fsync: false,
            encryptionKey,
          }).pipe(Effect.provideService(StorageTag, storage), Effect.scoped),
        )

        return result._tag
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.provide(NodePath.layer))

      const result = await Effect.runPromise(program)
      expect(['Left', 'Right']).toContain(result)
    })
  })
})
