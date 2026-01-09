# Effect.js 最佳实践改进计划

## 概述

本文档描述了 electron-effect-config 项目中 Effect.js 最佳实践的改进计划。

## 改进优先级

### 高优先级（P0）

1. 修复 MemoryStorage.save 类型问题
2. 添加核心功能测试（makeConfig）
3. 添加 FileSystemStorage 完整测试
4. 添加 MemoryStorage 测试

### 中优先级（P1）

5. 添加加密/解密测试
6. 添加迁移功能测试
7. 消除 validateFlatStructure 重复逻辑
8. 减少 service.ts 类型断言

### 低优先级（P2）

9. 优化 Effect.try 错误上下文

---

## P0-1: 修复 MemoryStorage.save 类型问题

### 问题描述

`src/storage/MemoryStorage.ts:68-71` 中，`save` 方法声明返回 `Effect.Effect<void, ConfigError>`，但实际返回 `Effect.void`（永远不会失败）。这导致类型系统无法正确表示该操作的无错误特性。

### 当前代码

```typescript
readonly save = (config: T, _options?: ConfigOptions<T>): Effect.Effect<void, ConfigError> =>
  Effect.sync(() => {
    this.internalConfig = { ...config }
  })
```

### 目标代码

```typescript
readonly save = (config: T, _options?: ConfigOptions<T>): Effect.Effect<void, never> =>
  Effect.sync(() => {
    this.internalConfig = { ...config }
  })
```

### 验证步骤

1. 运行类型检查：`bun run typecheck`（应该通过）
2. 运行所有测试：`bun test`（应该通过）
3. 检查 `Storage` 接口定义，确保类型一致性

### 影响范围

- `src/storage/MemoryStorage.ts:68-71`
- `src/types.ts` 中的 `Storage` 接口可能需要更新

---

## P0-2: 添加 makeConfig 核心功能测试

### 测试文件

`test/service.test.ts`

### 测试范围

1. **基础 CRUD 操作**
   - get/set/delete/clear/has
   - getGroup

2. **批量操作**
   - setMultiple
   - deleteMultiple

3. **变更监听**
   - onChange
   - onAnyChange
   - onChangeStream
   - onAnyChangeStream

4. **文件持久化**
   - save
   - reload
   - 自动保存

### 测试模式（基于 AGENTS.md）

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'bun:test'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import { ConfigLayer, makeConfig } from '../src/service'

describe('makeConfig', () => {
  let tmpDir: string

  beforeEach(() => {
    // 创建临时目录
  })

  afterEach(() => {
    // 清理临时目录
  })

  it('should get and set config values', async () => {
    const result = await Effect.runPromise(
      makeConfig({
        cwd: tmpDir,
      }).pipe(
        Effect.flatMap((config) => config.set('key', 'value')),
        Effect.zipRight(
          makeConfig({ cwd: tmpDir }).pipe(Effect.flatMap((config) => config.get('key'))),
        ),
      ),
    )

    expect(result).toEqual(Option.some('value'))
  })

  // ... 更多测试
})
```

### 测试依赖

- 需要使用 `Effect.runPromise` 运行测试
- 需要 `Layer.mergeAll` 合并依赖
- 需要在 `afterEach` 中清理资源

---

## P0-3: 添加 FileSystemStorage 完整测试

### 测试文件

`test/FileSystemStorage.test.ts`

### 测试范围

1. **加载配置**
   - 文件不存在时返回默认值
   - 正常加载 JSON 文件
   - 解析失败时返回默认值
   - 支持自定义反序列化

2. **保存配置**
   - 创建新文件
   - 覆盖已存在文件
   - 自动创建目录
   - 支持自定义序列化

3. **加密功能**
   - 加密保存
   - 解密加载
   - 密钥派生

4. **文件监听**
   - watch 方法返回 Stream

### 测试示例

```typescript
describe('FileSystemStorage', () => {
  it('should load default config when file does not exist', async () => {
    const storage = new FileSystemStorage({ ... })
    const result = await Effect.runPromise(storage.load({ key: 'default' }))
    expect(result).toEqual({ key: 'default' })
  })

  it('should save and load config', async () => {
    const storage = new FileSystemStorage({ ... })
    await Effect.runPromise(storage.save({ key: 'value' }))
    const result = await Effect.runPromise(storage.load({}))
    expect(result).toEqual({ key: 'value' })
  })
})
```

---

## P0-4: 添加 MemoryStorage 测试

### 测试文件

`test/MemoryStorage.test.ts`

### 测试范围

1. **基础 CRUD**
   - load/save
   - 默认值合并
   - Schema 验证

2. **类型安全**
   - 验证 save 方法返回 `Effect.Effect<void, never>`

### 测试示例

```typescript
describe('MemoryStorage', () => {
  it('should load with defaults', async () => {
    const storage = new MemoryStorage({ existing: 'value' })
    const result = await Effect.runPromise(storage.load({ default: 'value' }))
    expect(result).toEqual({ existing: 'value', default: 'value' })
  })

  it('should save config', async () => {
    const storage = new MemoryStorage()
    await Effect.runPromise(storage.save({ key: 'value' }))
    const result = await Effect.runPromise(storage.load({}))
    expect(result).toEqual({ key: 'value' })
  })
})
```

---

## P1-5: 添加加密/解密测试

### 测试文件

`test/crypto.test.ts`

### 测试范围

1. **密钥派生**
   - deriveKey 从字符串派生
   - deriveKey 从 Uint8Array 派生
   - 锆派生失败处理

2. **加密/解密**
   - encrypt/decrypt 完整流程
   - 加密数据结构完整性（data、iv、authTag）
   - 解密失败处理

### 测试示例

```typescript
describe('crypto', () => {
  it('should encrypt and decrypt data', async () => {
    const text = 'secret message'
    const { key, salt } = await Effect.runPromise(deriveKey('password'))

    const encrypted = await Effect.runPromise(encrypt(text, key))
    expect(encrypted.data).toBeDefined()
    expect(encrypted.iv).toBeDefined()
    expect(encrypted.authTag).toBeDefined()

    const decrypted = await Effect.runPromise(decrypt(encrypted, key))
    expect(decrypted).toBe(text)
  })
})
```

---

## P1-6: 添加迁移功能测试

### 测试文件

`test/migration.test.ts`

### 测试范围

1. **版本比较**
   - compareVersions 正确性

2. **迁移执行**
   - 单版本迁移
   - 多版本迁移
   - 跳过已迁移的版本
   - 迁移失败处理

### 测试示例

```typescript
describe('migration', () => {
  it('should run single migration', async () => {
    const migrations = {
      '1.0.0': (data) => Effect.sync(() => ({ ...data, newField: 'value' })),
    }
    const result = await Effect.runPromise(runMigrations({ old: 'value' }, '1.0.0', migrations))
    expect(result).toEqual({ old: 'value', newField: 'value' })
  })

  it('should skip already migrated version', async () => {
    const migrations = {
      '1.0.0': (data) => Effect.sync(() => ({ ...data, field: 'new' })),
    }
    const result = await Effect.runPromise(
      runMigrations({ _configVersion: '1.0.0' }, '1.0.0', migrations),
    )
    expect(result).toEqual({ _configVersion: '1.0.0' })
  })
})
```

---

## P1-7: 消除 validateFlatStructure 重复逻辑

### 问题

`src/file.ts:225-241` 和 `src/storage/FileSystemStorage.ts:67-83` 存在相同的 `validateFlatStructure` 方法。

### 解决方案

将 `validateFlatStructure` 提取到独立模块 `src/validation.ts`，并从两个文件中引用。

### 新文件：src/validation.ts

```typescript
import * as Effect from 'effect/Effect'
import { ConfigValidationError } from './types'
import { isFlatValue } from './file'

/**
 * 验证配置对象是否为扁平结构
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
```

### 修改：src/index.ts

```typescript
export { validateFlatStructure } from './validation'
```

### 修改：src/file.ts

```typescript
import { validateFlatStructure } from './validation'
// 删除本地的 validateFlatStructure 函数
```

### 修改：src/storage/FileSystemStorage.ts

```typescript
import { validateFlatStructure } from '../validation'
// 删除本地的 validateFlatStructure 方法
```

### 验证步骤

1. 运行类型检查：`bun run typecheck`
2. 运行所有测试：`bun test`
3. 确保两个原位置都正确导入新函数

---

## P1-8: 减少 service.ts 类型断言

### 问题位置

1. **src/service.ts:276** - `const { [key]: _, ...rest } = store as any`
2. **src/service.ts:353** - `return rest as T`
3. **src/service.ts:547** - `return newStore as T`

### 解决方案

使用 Effect 的类型安全函数替代类型断言。

### 修改 1: remove 方法（第 269-285 行）

**当前代码：**

```typescript
yield *
  Ref.update(storeRef, (store) => {
    const { [key]: _, ...rest } = store as any
    return rest as T
  })
```

**目标代码：**

```typescript
yield* Ref.modify(storeRef, (store) => {
  const { [key]: _, ...rest } = store
  return [void as void, rest as T]
})
```

或使用更安全的 Object.entries 过滤：

```typescript
yield *
  Ref.update(storeRef, (store) => {
    const newStore: Record<string, unknown> = { ...store }
    delete newStore[key]
    return newStore as T
  })
```

### 修改 2: deleteMultiple 方法（第 542-548 行）

**当前代码：**

```typescript
yield *
  Ref.update(storeRef, (store) => {
    const newStore: Record<string, unknown> = { ...store }
    for (const key of keys) {
      delete newStore[key]
    }
    return newStore as T
  })
```

这个已经相对安全，保留或优化：

```typescript
yield* Ref.modify(storeRef, (store) => {
  const newStore = { ...store }
  for (const key of keys) {
    delete (newStore as Record<string, unknown>)[key]
  }
  return [void as void, newStore as T]
})
```

### 验证步骤

1. 运行类型检查：`bun run typecheck`
2. 运行所有测试：`bun test`
3. 确保功能不变

---

## P2-9: 优化 Effect.try 错误上下文

### 问题位置

部分 `Effect.try` 调用缺少足够的调试上下文。

### 示例改进

**位置：src/storage/FileSystemStorage.ts:203-210**

**当前代码：**

```typescript
content =
  yield *
  Effect.try({
    try: () => JSON.stringify(config, null, 2),
    catch: (error) =>
      new ConfigParseError({
        message: `序列化配置失败: ${error}`,
      }),
  })
```

**改进后：**

```typescript
content =
  yield *
  Effect.try({
    try: () => JSON.stringify(config, null, 2),
    catch: (error) =>
      new ConfigParseError({
        message: `序列化配置失败: ${error}`,
        content: JSON.stringify(config),
        key: storage.config.configPath,
      }),
  })
```

### 其他需要改进的位置

1. `src/file.ts:333-339` - JSON.parse
2. `src/file.ts:384-390` - JSON.stringify
3. `src/storage/FileSystemStorage.ts:149-156` - JSON.stringify
4. `src/storage/FileSystemStorage.ts:224-230` - JSON.stringify

### 验证步骤

1. 运行类型检查：`bun run typecheck`
2. 运行所有测试：`bun test`
3. 触发错误场景，验证错误信息包含足够上下文

---

## 实施顺序

### Phase 1: 类型修复

1. P0-1: 修复 MemoryStorage.save 类型

### Phase 2: 基础测试

2. P0-4: 添加 MemoryStorage 测试（依赖 P0-1）
3. P0-3: 添加 FileSystemStorage 测试
4. P1-5: 添加加密/解密测试
5. P1-6: 添加迁移功能测试

### Phase 3: 核心功能测试

6. P0-2: 添加 makeConfig 核心功能测试（依赖上述所有测试）

### Phase 4: 代码质量

7. P1-7: 消除 validateFlatStructure 重复逻辑
8. P1-8: 减少 service.ts 类型断言

### Phase 5: 错误处理

9. P2-9: 优化 Effect.try 错误上下文

---

## 验收标准

每个改进完成后，必须：

1. **类型检查通过**：`bun run typecheck` 无错误
2. **Lint 通过**：`bun run lint` 无错误
3. **测试通过**：`bun test` 全部通过
4. **代码格式化**：`bun run fmt` 已运行
5. **功能验证**：手动验证相关功能正常

---

## 参考资料

- [Effect.js 文档](https://effect.website/)
- [Effect Schema](https://effect.website/docs/schema)
- [项目 AGENTS.md](../../AGENTS.md)
- [测试指南](../../AGENTS.md#testing-guidelines)
