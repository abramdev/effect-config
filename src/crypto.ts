import * as Effect from 'effect/Effect'
import * as crypto from 'node:crypto'
import * as Redacted from 'effect/Redacted'

import { EncryptionKeyError, EncryptionFormatError, EncryptionOperationError } from './errors'

// ============================================================================
// Encryption Mode Detection
// ============================================================================

/**
 * Encryption mode type
 */
export type EncryptionMode = 'none' | 'full' | 'field'

/**
 * Detect encryption mode
 *
 * Determines encryption mode by checking the type of the `_encrypted` field.
 *
 * @param data - Object containing encrypted data
 * @returns Encryption mode: 'full' (full encryption), 'field' (field-level encryption), or 'none' (no encryption)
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
// Version and Encryption Container Helper Functions
// ============================================================================

/**
 * Add version field to data object
 *
 * @template T - Object type
 * @param data - Original data object
 * @param configVersion - Configuration version number
 * @param versionField - Version field name (default: '_version')
 * @returns Object with version field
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
 * Create full encryption container
 *
 * @param encrypted - Encrypted data
 * @param config - Original configuration object
 * @param options - Options
 * @returns Container object with encrypted data and version field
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
 * Create field-level encryption container
 *
 * @param encryptedData - Encrypted field data
 * @param config - Original configuration object
 * @param options - Options
 * @returns Container object with encrypted fields and version field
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
// Key Derivation and Encryption/Decryption
// ============================================================================

// Salt length (bytes)
const SALT_LENGTH = 16
// Key length (bytes)
const KEY_LENGTH = 32
// PBKDF2 iterations
const PBKDF2_ITERATIONS = 100000

/**
 * Derive encryption key
 *
 * Derives a key for AES-256-GCM encryption from a string or Uint8Array.
 *
 * @param key - Key input, can be a string or 32-byte Uint8Array
 * @param salt - Optional salt value, automatically generated if not provided
 * @returns Effect containing derived key and salt
 * @throws EncryptionKeyError Thrown when key derivation fails
 *
 * @example
 * ```ts
 * // Derive from string
 * const { key, salt } = yield* deriveKey("my-password")
 *
 * // Derive from Redacted (recommended)
 * const redactedKey = Redacted.make("my-password")
 * const { key, salt } = yield* deriveKeyFromRedacted(redactedKey)
 * ```
 */
export const deriveKey = (
  key: string | Uint8Array,
  salt?: Buffer,
): Effect.Effect<{ key: Buffer; salt: Buffer }, EncryptionKeyError> =>
  Effect.gen(function* () {
    // Check if key is string
    const isStringKey = typeof key === 'string'
    // Validate Uint8Array key length
    const isValidUint8Key = !isStringKey && key.length === KEY_LENGTH

    if (isStringKey) {
      // Generate or use provided salt
      const saltValue = salt ?? crypto.randomBytes(SALT_LENGTH)
      // Derive key using PBKDF2
      const derivedKey = yield* Effect.try({
        try: () => crypto.pbkdf2Sync(key, saltValue, PBKDF2_ITERATIONS, KEY_LENGTH, 'sha256'),
        catch: (error) =>
          new EncryptionKeyError({
            message: `Key derivation failed: ${error}`,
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
        message: `Key length must be ${KEY_LENGTH} bytes`,
        operation: 'deriveKey',
        cause: undefined,
      }),
    )
  })

/**
 * Derive encryption key from Redacted key
 *
 * This is the recommended API that prevents accidental key leakage to logs.
 *
 * @param redactedKey - Redacted-wrapped key
 * @param salt - Optional salt value, automatically generated if not provided
 * @returns Effect containing derived key and salt
 * @throws EncryptionKeyError Thrown when key derivation fails
 *
 * @example
 * ```ts
 * import { Redacted } from 'effect/Redacted'
 *
 * // Create Redacted key from environment variable (recommended)
 * const redactedKey = Redacted.make("my-secret-password")
 * const { key, salt } = yield* deriveKeyFromRedacted(redactedKey)
 * ```
 */
export const deriveKeyFromRedacted = (
  redactedKey: Redacted.Redacted,
  salt?: Buffer,
): Effect.Effect<{ key: Buffer; salt: Buffer }, EncryptionKeyError> =>
  Effect.gen(function* () {
    const keyValue = Redacted.value(redactedKey)

    if (typeof keyValue === 'string') {
      return yield* deriveKey(keyValue, salt)
    }

    const keyAsUnknown = keyValue as unknown
    if (
      ArrayBuffer.isView(keyAsUnknown) &&
      (keyAsUnknown as ArrayBufferView).constructor === Uint8Array
    ) {
      return yield* deriveKey(keyAsUnknown as Uint8Array, salt)
    }

    return yield* Effect.fail(
      new EncryptionKeyError({
        message: `Redacted key must be string or Uint8Array, got ${typeof keyValue}`,
        operation: 'deriveKeyFromRedacted',
        cause: undefined,
      }),
    )
  })

/**
 * Key type supports multiple formats for convenience in testing and usage
 */
export type EncryptionKey = Redacted.Redacted | string | Uint8Array

/**
 * Derive encryption key from multiple key types (universal version)
 *
 * This is a convenience function that handles Redacted, string, or Uint8Array key types.
 *
 * @param key - Encryption key, supports Redacted, string, or Uint8Array
 * @param salt - Optional salt value
 * @returns Object containing key and salt
 */
export const deriveEncryptionKey = (
  key: EncryptionKey,
  salt?: Buffer,
): Effect.Effect<{ key: Buffer; salt: Buffer }, EncryptionKeyError> =>
  Effect.gen(function* () {
    // If Redacted type, use deriveKeyFromRedacted
    // Use Redacted.isRedacted to check type since Redacted objects don't have _tag property
    if (typeof key === 'object' && key !== null && Redacted.isRedacted(key)) {
      return yield* deriveKeyFromRedacted(key, salt)
    }

    // For string or Uint8Array, use deriveKey directly
    if (typeof key === 'string' || ArrayBuffer.isView(key)) {
      return yield* deriveKey(key as string | Uint8Array, salt)
    }

    return yield* Effect.fail(
      new EncryptionKeyError({
        message: `Unsupported key type: ${typeof key}`,
        operation: 'deriveKey',
        cause: undefined,
      }),
    )
  })

/**
 * Encrypt data
 *
 * Encrypts data using AES-256-GCM algorithm.
 *
 * @param data - String data to encrypt
 * @param key - 32-byte encryption key
 * @param salt - Salt value
 * @param type - Data type identifier, used to restore original type during decryption
 * @returns Base64-encoded encrypted data
 * @throws EncryptionOperationError Thrown when encryption fails
 */
export const encrypt = (
  data: string,
  key: Buffer,
  salt: Buffer,
  type: 'string' | 'number' | 'boolean' | 'null' = 'string',
): Effect.Effect<string, EncryptionOperationError> =>
  Effect.try({
    try: () => {
      // Generate 12-byte initialization vector
      const iv = crypto.randomBytes(12)
      // Create AES-256-GCM cipher
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
      let encrypted = cipher.update(data, 'utf8', 'hex')
      encrypted += cipher.final('hex')
      // Get authentication tag
      const authTag = cipher.getAuthTag()

      // Build JSON payload for encrypted data
      const jsonPayload: Record<string, string> = {
        i: iv.toString('hex'),
        a: authTag.toString('hex'),
        d: encrypted,
        t: type,
      }

      // If salt exists, add to payload
      if (salt.length > 0) {
        jsonPayload.s = salt.toString('hex')
      }

      const json = JSON.stringify(jsonPayload)

      return Buffer.from(json).toString('base64')
    },
    catch: (error) =>
      new EncryptionOperationError({
        message: `Encryption failed: ${error}`,
        operation: 'encrypt',
        cause: error,
      }),
  })

/**
 * Decrypt data
 *
 * Decrypts data encrypted by the encrypt function using AES-256-GCM algorithm.
 *
 * @param encryptedData - Base64-encoded encrypted data
 * @param key - 32-byte decryption key
 * @returns Effect containing decrypted data, salt, and type
 * @throws EncryptionFormatError Thrown when encrypted data format is invalid
 * @throws EncryptionOperationError Thrown when decryption operation fails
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
    // Base64 decode
    const json = yield* Effect.try({
      try: () => Buffer.from(encryptedData, 'base64').toString('utf8'),
      catch: (error) =>
        new EncryptionFormatError({
          message: `Base64 decode failed: ${error}`,
          operation: 'decrypt',
          cause: error,
        }),
    })

    // JSON parse
    const parsed = yield* Effect.try({
      try: () => JSON.parse(json) as { s?: string; i: string; a: string; d: string; t?: string },
      catch: (error) =>
        new EncryptionFormatError({
          message: `JSON parse failed: ${error}`,
          operation: 'decrypt',
          cause: error,
        }),
    })

    const { s, i, a, d, t } = parsed

    // Validate required fields exist
    if (i === undefined || a === undefined || d === undefined) {
      return yield* Effect.fail(
        new EncryptionFormatError({
          message: 'Invalid encrypted data format: missing required fields (i, a, d)',
          operation: 'decrypt',
          cause: undefined,
        }),
      )
    }

    // Validate type field is valid
    if (!t || !['string', 'number', 'boolean', 'null'].includes(t)) {
      return yield* Effect.fail(
        new EncryptionFormatError({
          message: 'Invalid encrypted data format: missing or invalid type field (t)',
          operation: 'decrypt',
          cause: undefined,
        }),
      )
    }

    // Decrypt data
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
          message: `Decryption failed: ${error}`,
          operation: 'decrypt',
          cause: error,
        }),
    })

    // Convert data based on type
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
