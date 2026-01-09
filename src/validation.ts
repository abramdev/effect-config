import * as Effect from 'effect/Effect'
import { ConfigValidationError } from './types'
import { isFlatValue } from './file'

/**
 * 验证配置对象是否为扁平结构
 *
 * 检查配置对象的所有值是否为扁平结构（基本类型、null 或数组）
 *
 * @param config - 配置对象
 * @returns 如果结构无效则返回失败 Effect，错误类型为 ConfigValidationError
 */
export const validateFlatStructure = (
  config: Record<string, unknown>,
): Effect.Effect<void, ConfigValidationError> => {
  const entries = Object.entries(config)
  for (const [key, value] of entries) {
    if (!isFlatValue(value)) {
      return Effect.fail(
        new ConfigValidationError({
          message: `配置项 "${key}" 的值必须是扁平结构（基本类型、null 或数组），不支持嵌套对象`,
          key,
          value,
        }),
      )
    }
  }
  return Effect.void
}
