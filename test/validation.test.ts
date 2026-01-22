import { describe, it, expect } from 'vitest'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import {
  validateFlatStructure,
  validateType,
  validateTypes,
  validateRequiredFields,
  validateConfigForSave,
  decodeConfigAfterLoad,
} from '../src/validation'
import {
  ConfigValidationError,
  ConfigValidationErrors,
  TypeValidationError,
  RequiredFieldError,
} from '../src/errors'

describe('validation', () => {
  describe('validateFlatStructure', () => {
    it('should pass for flat config with primitive values', async () => {
      const config = {
        string: 'value',
        number: 42,
        boolean: true,
        null: null,
      }

      const result = await Effect.runPromise(Effect.either(validateFlatStructure(config)))

      expect(result._tag).toBe('Right')
    })

    it('should pass for flat config with arrays of primitives', async () => {
      const config = {
        strings: ['a', 'b', 'c'],
        numbers: [1, 2, 3],
        mixed: ['text', 123, true, null],
      }

      const result = await Effect.runPromise(Effect.either(validateFlatStructure(config)))

      expect(result._tag).toBe('Right')
    })

    it('should fail for nested object', async () => {
      const config = {
        nested: { key: 'value' },
      }

      const result = await Effect.runPromise(Effect.either(validateFlatStructure(config)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(ConfigValidationError)
        if (result.left._tag === 'ConfigValidationError') {
          expect(result.left.key).toBe('nested')
          expect(result.left.message).toContain('must be flat')
        }
      }
    })

    it('should fail for array with nested objects', async () => {
      const config = {
        array: [{ nested: 'object' }],
      }

      const result = await Effect.runPromise(Effect.either(validateFlatStructure(config)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(ConfigValidationError)
        if (result.left._tag === 'ConfigValidationError') {
          expect(result.left.key).toBe('array')
        }
      }
    })

    it('should collect multiple validation errors', async () => {
      const config = {
        flat: 'value',
        nested1: { a: 1 },
        nested2: { b: 2 },
      }

      const result = await Effect.runPromise(Effect.either(validateFlatStructure(config)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(ConfigValidationErrors)
        if (result.left._tag === 'ConfigValidationErrors') {
          expect(result.left.errors).toHaveLength(2)
          expect(result.left.errors.map((e) => e.key)).toEqual(
            expect.arrayContaining(['nested1', 'nested2']),
          )
        }
      }
    })

    it('should handle empty config', async () => {
      const config = {}

      const result = await Effect.runPromise(Effect.either(validateFlatStructure(config)))

      expect(result._tag).toBe('Right')
    })
  })

  describe('validateType', () => {
    const stringSchema = Schema.String
    const numberSchema = Schema.Number
    const booleanSchema = Schema.Boolean

    it('should pass for correct type', async () => {
      const result = await Effect.runPromise(
        Effect.either(validateType('key', 'value', stringSchema)),
      )

      expect(result._tag).toBe('Right')
    })

    it('should pass for number', async () => {
      const result = await Effect.runPromise(Effect.either(validateType('age', 25, numberSchema)))

      expect(result._tag).toBe('Right')
    })

    it('should pass for boolean', async () => {
      const result = await Effect.runPromise(
        Effect.either(validateType('enabled', true, booleanSchema)),
      )

      expect(result._tag).toBe('Right')
    })

    it('should fail for wrong type', async () => {
      const result = await Effect.runPromise(
        Effect.either(validateType('key', 123, stringSchema, 'string')),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(TypeValidationError)
        expect(result.left.key).toBe('key')
        expect(result.left.message).toContain('expected type')
        expect(result.left.actualValue).toBe(123)
      }
    })

    it('should include expected type in error message', async () => {
      const result = await Effect.runPromise(
        Effect.either(validateType('count', 'not-a-number', numberSchema, 'number')),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left.message).toContain('number')
        expect(result.left.expectedType).toBe('number')
      }
    })

    it('should handle null values', async () => {
      const result = await Effect.runPromise(Effect.either(validateType('key', null, stringSchema)))

      expect(result._tag).toBe('Left')
    })

    it('should handle undefined values', async () => {
      const result = await Effect.runPromise(
        Effect.either(validateType('key', undefined, stringSchema)),
      )

      expect(result._tag).toBe('Left')
    })
  })

  describe('validateTypes', () => {
    it('should pass for all valid types', async () => {
      const validations: Array<{
        key: string
        value: unknown
        schema: Schema.Schema<unknown>
        expectedType?: string
      }> = [
        { key: 'name', value: 'John', schema: Schema.String as Schema.Schema<unknown> },
        { key: 'age', value: 30, schema: Schema.Number as Schema.Schema<unknown> },
        { key: 'active', value: true, schema: Schema.Boolean as Schema.Schema<unknown> },
      ]

      const result = await Effect.runPromise(Effect.either(validateTypes(validations)))

      expect(result._tag).toBe('Right')
    })

    it('should collect multiple type errors', async () => {
      const validations: Array<{
        key: string
        value: unknown
        schema: Schema.Schema<unknown>
        expectedType?: string
      }> = [
        {
          key: 'name',
          value: 123,
          schema: Schema.String as Schema.Schema<unknown>,
          expectedType: 'string',
        },
        {
          key: 'age',
          value: '30',
          schema: Schema.Number as Schema.Schema<unknown>,
          expectedType: 'number',
        },
        { key: 'valid', value: true, schema: Schema.Boolean as Schema.Schema<unknown> },
      ]

      const result = await Effect.runPromise(Effect.either(validateTypes(validations)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(ConfigValidationErrors)
        if (result.left._tag === 'ConfigValidationErrors') {
          expect(result.left.errors).toHaveLength(2)
          expect(result.left.errors.map((e) => e.key)).toEqual(['name', 'age'])
        }
      }
    })

    it('should handle empty validations array', async () => {
      const result = await Effect.runPromise(Effect.either(validateTypes([])))

      expect(result._tag).toBe('Right')
    })

    it('should fail when all validations fail', async () => {
      const validations: Array<{
        key: string
        value: unknown
        schema: Schema.Schema<unknown>
        expectedType?: string
      }> = [
        { key: 'a', value: 1, schema: Schema.String as Schema.Schema<unknown> },
        { key: 'b', value: 2, schema: Schema.String as Schema.Schema<unknown> },
        { key: 'c', value: 3, schema: Schema.String as Schema.Schema<unknown> },
      ]

      const result = await Effect.runPromise(Effect.either(validateTypes(validations)))

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        if (result.left._tag === 'ConfigValidationErrors') {
          expect(result.left.errors).toHaveLength(3)
        }
      }
    })
  })

  describe('validateRequiredFields', () => {
    it('should pass when all required fields exist', async () => {
      const config = { name: 'John', age: 30 }
      const requiredKeys = ['name', 'age']

      const result = await Effect.runPromise(
        Effect.either(validateRequiredFields(config, requiredKeys)),
      )

      expect(result._tag).toBe('Right')
    })

    it('should pass when config has extra fields', async () => {
      const config = { name: 'John', age: 30, city: 'NYC' }
      const requiredKeys = ['name']

      const result = await Effect.runPromise(
        Effect.either(validateRequiredFields(config, requiredKeys)),
      )

      expect(result._tag).toBe('Right')
    })

    it('should fail for single missing field', async () => {
      const config = { name: 'John' }
      const requiredKeys = ['name', 'age']

      const result = await Effect.runPromise(
        Effect.either(validateRequiredFields(config, requiredKeys)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(RequiredFieldError)
        if (result.left._tag === 'RequiredFieldError') {
          expect(result.left.key).toBe('age')
          expect(result.left.message).toContain('Required field')
        }
      }
    })

    it('should fail for field with undefined value', async () => {
      const config = { name: 'John', age: undefined }
      const requiredKeys = ['name', 'age']

      const result = await Effect.runPromise(
        Effect.either(validateRequiredFields(config, requiredKeys)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(RequiredFieldError)
        if (result.left._tag === 'RequiredFieldError') {
          expect(result.left.key).toBe('age')
        }
      }
    })

    it('should allow null values', async () => {
      const config = { name: 'John', age: null }
      const requiredKeys = ['name', 'age']

      const result = await Effect.runPromise(
        Effect.either(validateRequiredFields(config, requiredKeys)),
      )

      expect(result._tag).toBe('Right')
    })

    it('should collect multiple missing fields', async () => {
      const config = { name: 'John' }
      const requiredKeys = ['name', 'age', 'email']

      const result = await Effect.runPromise(
        Effect.either(validateRequiredFields(config, requiredKeys)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(ConfigValidationErrors)
        if (result.left._tag === 'ConfigValidationErrors') {
          expect(result.left.errors).toHaveLength(2)
          expect(result.left.errors.map((e) => e.key)).toEqual(
            expect.arrayContaining(['age', 'email']),
          )
        }
      }
    })

    it('should handle empty required keys array', async () => {
      const config = { name: 'John' }
      const requiredKeys: string[] = []

      const result = await Effect.runPromise(
        Effect.either(validateRequiredFields(config, requiredKeys)),
      )

      expect(result._tag).toBe('Right')
    })

    it('should handle empty config', async () => {
      const config = {}
      const requiredKeys = ['name']

      const result = await Effect.runPromise(
        Effect.either(validateRequiredFields(config, requiredKeys)),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left).toBeInstanceOf(RequiredFieldError)
        if (result.left._tag === 'RequiredFieldError') {
          expect(result.left.key).toBe('name')
        }
      }
    })
  })

  describe('validateConfigForSave', () => {
    it('should pass config without schema', async () => {
      const config = { name: 'John', age: 30 }

      const result = await Effect.runPromise(Effect.either(validateConfigForSave(config)))

      expect(result._tag).toBe('Right')
      if (result._tag === 'Right') {
        expect(result.right).toEqual(config)
      }
    })

    it('should validate with schema', async () => {
      const config = { name: 'John', age: 30 }
      const schema = Schema.Struct({
        name: Schema.String,
        age: Schema.Number,
      })

      const result = await Effect.runPromise(Effect.either(validateConfigForSave(config, schema)))

      expect(result._tag).toBe('Right')
      if (result._tag === 'Right') {
        expect(result.right).toEqual(config)
      }
    })

    it('should fail validation with schema for invalid data', async () => {
      const config = { name: 'John', age: '30' } as never
      const schema = Schema.Struct({
        name: Schema.String,
        age: Schema.Number,
      })

      const result = await Effect.runPromise(
        Effect.either(validateConfigForSave(config, schema, '/path/to/config')),
      )

      expect(result._tag).toBe('Left')
    })

    it('should include config path in error message', async () => {
      const config = { name: 'John' } as never
      const schema = Schema.Struct({
        name: Schema.String,
        age: Schema.Number,
      })

      const result = await Effect.runPromise(
        Effect.either(validateConfigForSave(config, schema, '/path/to/config.json')),
      )

      expect(result._tag).toBe('Left')
      if (result._tag === 'Left') {
        expect(result.left.message).toContain('/path/to/config.json')
      }
    })

    it('should handle complex nested schema', async () => {
      const config = {
        user: {
          name: 'John',
          preferences: {
            theme: 'dark',
          },
        },
      }
      const schema = Schema.Struct({
        user: Schema.Struct({
          name: Schema.String,
          preferences: Schema.Struct({
            theme: Schema.String,
          }),
        }),
      })

      const result = await Effect.runPromise(Effect.either(validateConfigForSave(config, schema)))

      expect(result._tag).toBe('Right')
    })
  })

  describe('decodeConfigAfterLoad', () => {
    it('should pass config without schema', async () => {
      const config = { name: 'John', age: 30 }

      const result = await Effect.runPromise(Effect.either(decodeConfigAfterLoad(config)))

      expect(result._tag).toBe('Right')
      if (result._tag === 'Right') {
        expect(result.right).toEqual(config)
      }
    })

    it('should decode with schema', async () => {
      const config = { name: 'John', age: 30 }
      const schema = Schema.Struct({
        name: Schema.String,
        age: Schema.Number,
      })

      const result = await Effect.runPromise(Effect.either(decodeConfigAfterLoad(config, schema)))

      expect(result._tag).toBe('Right')
      if (result._tag === 'Right') {
        expect(result.right).toEqual(config)
      }
    })

    it('should transform data with schema', async () => {
      const config = { value: '42' }
      const schema = Schema.Struct({
        value: Schema.NumberFromString,
      })

      const result = await Effect.runPromise(
        Effect.either(decodeConfigAfterLoad(config, schema as any)),
      )

      expect(result._tag).toBe('Right')
      if (result._tag === 'Right') {
        expect(typeof result.right.value).toBe('number')
        expect(result.right.value).toBe(42)
      }
    })

    it('should fail for invalid data', async () => {
      const config = { name: 'John', age: 'not-a-number' } as never
      const schema = Schema.Struct({
        name: Schema.String,
        age: Schema.Number,
      })

      const result = await Effect.runPromise(Effect.either(decodeConfigAfterLoad(config, schema)))

      expect(result._tag).toBe('Left')
    })

    it('should handle nullable fields', async () => {
      const config = { name: 'John', age: null }
      const schema = Schema.Struct({
        name: Schema.String,
        age: Schema.NullOr(Schema.Number),
      })

      const result = await Effect.runPromise(Effect.either(decodeConfigAfterLoad(config, schema)))

      expect(result._tag).toBe('Right')
      if (result._tag === 'Right') {
        expect(result.right.age).toBeNull()
      }
    })

    it('should handle optional fields', async () => {
      const config = { name: 'John' } as { name: string; age?: number }
      const schema = Schema.Struct({
        name: Schema.String,
        age: Schema.optionalWith(Schema.Number, { default: () => 0 }),
      })

      const result = await Effect.runPromise(
        Effect.either(decodeConfigAfterLoad(config, schema as any)),
      )

      expect(result._tag).toBe('Right')
      if (result._tag === 'Right') {
        expect(result.right.age).toBe(0)
      }
    })
  })
})
