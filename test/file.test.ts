import { describe, it, expect } from 'bun:test'
import { isFlatValue } from '../src/file'

describe('isFlatValue', () => {
  it('应该返回 true 对于基本类型', () => {
    expect(isFlatValue('string')).toBe(true)
    expect(isFlatValue(123)).toBe(true)
    expect(isFlatValue(true)).toBe(true)
    expect(isFlatValue(null)).toBe(true)
  })

  it('应该返回 true 对于扁平数组', () => {
    expect(isFlatValue([1, 2, 3])).toBe(true)
    expect(isFlatValue(['a', 'b', 'c'])).toBe(true)
    expect(isFlatValue([true, false, null])).toBe(true)
    expect(
      isFlatValue([
        [1, 2],
        [3, 4],
      ]),
    ).toBe(true)
  })

  it('应该返回 false 对于嵌套对象', () => {
    expect(isFlatValue({ a: 1 })).toBe(false)
    expect(isFlatValue({ nested: { a: 1 } })).toBe(false)
  })

  it('应该返回 false 对于混合类型数组（包含对象）', () => {
    expect(isFlatValue([1, { a: 2 }, 3])).toBe(false)
  })

  it('应该正确处理嵌套数组', () => {
    expect(isFlatValue([])).toBe(true)
    expect(isFlatValue([[[1]]])).toBe(true)
    expect(isFlatValue([1, [2], [[3]]])).toBe(true)
  })
})
