import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as AST from 'effect/SchemaAST'
import * as Redacted from 'effect/Redacted'
import * as crypto from 'node:crypto'
import { encrypt, decrypt, deriveEncryptionKey, type EncryptionKey } from './crypto'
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
 * Get value from object by dot-separated path
 *
 * @param obj - Object to query
 * @param path - Dot-separated path (e.g., "user.name")
 * @returns Value at path, undefined if path doesn't exist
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
 * Set value in object by dot-separated path
 *
 * @param obj - Object to modify
 * @param path - Dot-separated path (e.g., "user.name")
 * @param value - Value to set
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
 * Delete property from object by dot-separated path
 *
 * @param obj - Object to modify
 * @param path - Dot-separated path (e.g., "user.name")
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
 * Extract all sensitive field paths from Schema
 *
 * Traverses the AST to find all fields marked with the `sensitive` annotation.
 *
 * @param schema - Schema to analyze
 * @returns Array of sensitive field paths (dot-separated format)
 */
export const getSensitiveFieldPaths = (
  schema: Schema.Schema.All,
): Effect.Effect<readonly string[], never> =>
  Effect.try({
    try: () => {
      const paths: string[] = []

      // Recursively traverse AST
      const traverse = (ast: AST.AST, currentPath: string = ''): void => {
        if (!ast) return

        // Handle TypeLiteral nodes
        if (ast._tag === 'TypeLiteral') {
          const typeLiteral = ast as AST.TypeLiteral

          for (const property of typeLiteral.propertySignatures) {
            const propertyName = property.name

            // Only handle string property names
            if (typeof propertyName !== 'string') {
              continue
            }

            const childPath = currentPath ? `${currentPath}.${propertyName}` : propertyName

            // Check if property has sensitive annotation
            const annotations = property.type.annotations
            if (annotations && annotations[SENSITIVE_FIELD] === true) {
              paths.push(childPath)
            } else {
              // Recursively traverse child type
              traverse(property.type, childPath)
            }
          }
        }
        // Handle Union nodes (may contain optional fields)
        else if (ast._tag === 'Union') {
          const union = ast as AST.Union
          for (const type of union.types) {
            traverse(type, currentPath)
          }
        }
        // Handle Refinement nodes (may contain refined types)
        else if (ast._tag === 'Refinement') {
          const refinement = ast as AST.Refinement
          traverse(refinement.from, currentPath)
        }
        // Handle Transformation nodes (e.g., withDefault)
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
        message: 'getSensitiveFieldPaths: AST traversal failed',
        field: 'schema',
        cause: error,
      }),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning('getSensitiveFieldPaths: AST traversal partially failed', error).pipe(
        Effect.as([] as const),
      ),
    ),
  )

/**
 * Encrypt specified sensitive fields
 *
 * Encrypts sensitive field values in the object and stores the encrypted results in the `_encrypted` field.
 * Also generates HMAC signature to verify data integrity.
 *
 * @param data - Object containing sensitive fields
 * @param sensitivePaths - Array of sensitive field paths (dot-separated format)
 * @param encryptionKey - Redacted-wrapped encryption key (prevents accidental leakage)
 * @returns Encrypted data object, sensitive fields removed and stored in `_encrypted` field
 */
export const encryptFields = (
  data: Record<string, unknown>,
  sensitivePaths: readonly string[],
  encryptionKey: EncryptionKey,
): Effect.Effect<
  Record<string, unknown>,
  EncryptionKeyError | EncryptionOperationError | DataValidationError
> =>
  Effect.gen(function* () {
    // Input validation
    if (!data || typeof data !== 'object') {
      return yield* Effect.fail(
        new DataValidationError({
          message: 'encryptFields: data must be a valid object',
          field: 'data',
        }),
      )
    }

    if (!Array.isArray(sensitivePaths) || sensitivePaths.length === 0) {
      // No sensitive fields to encrypt, return original data
      return { ...data }
    }

    // Generate a single salt for this encryption operation (fixes salt reuse issue)
    const { key: keyBuffer, salt: saltValue } = yield* deriveEncryptionKey(encryptionKey)

    const encryptedData: Record<string, EncryptedField> = {}
    const result: Record<string, unknown> = { ...data }

    for (const path of sensitivePaths) {
      const value = getValueByPath(data, path)

      if (value !== undefined && value !== null) {
        // Determine data type
        const type: 'string' | 'number' | 'boolean' | 'null' =
          typeof value === 'string'
            ? 'string'
            : typeof value === 'number'
              ? 'number'
              : typeof value === 'boolean'
                ? 'boolean'
                : 'null'

        // Encrypt value (using the same salt)
        const encrypted = yield* encrypt(String(value), keyBuffer, saltValue, type)

        encryptedData[path] = encrypted

        // Delete sensitive field from original data
        yield* deleteByPath(result, path)
      }
    }

    // If there is encrypted data, add to result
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
      // Save salt for HMAC signature to use same key during decryption
      result['_signatureSalt'] = saltValue.toString('hex')
    }

    return result
  })

/**
 * Decrypt specified sensitive fields
 *
 * Decrypts encrypted data stored in the `_encrypted` field and restores it to original locations.
 * Verifies HMAC signature to ensure data integrity.
 *
 * @param data - Object containing encrypted data
 * @param encryptionKey - Redacted-wrapped encryption key (prevents accidental leakage)
 * @returns Decrypted data object, `_encrypted` field removed
 */
export const decryptFields = (
  data: Record<string, unknown>,
  encryptionKey: EncryptionKey,
): Effect.Effect<
  Record<string, unknown>,
  EncryptionKeyError | EncryptionFormatError | EncryptionOperationError | DataValidationError
> =>
  Effect.gen(function* () {
    // Input validation
    if (!data || typeof data !== 'object') {
      return yield* Effect.fail(
        new DataValidationError({
          message: 'decryptFields: data must be a valid object',
          field: 'data',
        }),
      )
    }

    const encryptedData = data['_encrypted'] as Record<string, EncryptedField> | undefined
    const signature = data['_signature'] as string | undefined

    if (!encryptedData) {
      // No encrypted data, return original data
      return { ...data }
    }

    if (typeof encryptedData !== 'object' || Array.isArray(encryptedData)) {
      return yield* Effect.fail(
        new DataValidationError({
          message: 'decryptFields: _encrypted field must be an object',
          field: '_encrypted',
        }),
      )
    }

    // Derive key for signature verification using the saved salt
    const signatureSalt = data['_signatureSalt'] as string | undefined
    const saltBuffer = signatureSalt ? Buffer.from(signatureSalt, 'hex') : undefined
    const { key: keyBuffer } = yield* deriveEncryptionKey(encryptionKey, saltBuffer)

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
            message: `Field [${path}] Base64 decoding failed: ${error}`,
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
            message: `Field [${path}] JSON parsing failed: ${error}`,
            operation: 'decrypt',
            cause: error,
          }),
      })

      const salt = parsed.s ? Buffer.from(parsed.s, 'hex') : Buffer.alloc(0)

      // Derive key (safely extract key value using Redacted)
      const { key: fieldKeyBuffer } = yield* deriveEncryptionKey(encryptionKey, salt)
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
