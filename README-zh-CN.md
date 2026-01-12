# electron-effect-config

基于 Effect JS 的配置管理库,为 Node.js 和 Electron 应用提供类型安全的配置持久化功能。

## 特性

- ✅ **类型安全**: 完整的 TypeScript 类型支持和泛型约束
- ✅ **Effect 模式**: 基于 Effect 系统的函数式编程
- ✅ **Schema 验证**: 使用 `@effect/schema` 进行配置验证
- ✅ **默认值**: 支持配置默认值
- ✅ **自动持久化**: 配置修改自动保存到文件
- ✅ **原子写入**: 安全的文件写入,防止进程崩溃时文件损坏
- ✅ **文件监听**: 支持监听文件变更(创建/更新/删除事件)
- ✅ **事件系统**: 基于 PubSub 事件队列的全面变更通知
- ✅ **Stream API**: 具有正确 Scope 管理的实时变更流
- ✅ **事件队列**: 可配置的事件队列容量,支持有界/滑动策略
- ✅ **防抖保存**: 防抖自动保存,减少文件 I/O 操作
- ✅ **跨平台**: 自动处理不同操作系统的配置目录
- ✅ **零配置**: 开箱即用,无需额外配置
- ✅ **模块化架构**: 可插拔的存储后端(文件系统、内存)
- ✅ **加密**: 使用 AES-256-GCM 支持全文件和字段级加密
- ✅ **配置迁移**: 基于版本的配置迁移和验证
- ✅ **自定义序列化**: 支持自定义序列化/反序列化函数
- ✅ **状态管理**: 基于 Ref 的状态管理,确保线程安全操作

## 安装

```bash
bun add electron-effect-config
```

## 开发

```bash
bun run dev
```

## 使用方法

### 基本使用

使用默认配置路径(`~/.config/config.json`)创建配置服务:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config = yield * makeConfigService({})

yield * config.set('theme', 'dark')
```

`makeConfigService` 选项 (ConfigOptions):

- `defaults`: 默认配置值
- `path`: 配置文件路径(默认 `~/.config/config.json`)
- `configName`: 配置文件名(默认 `config`)
- `projectName`: 用于解析配置目录的项目名称
- `projectVersion`: 迁移用的项目版本
- `cwd`: 解析配置路径的工作目录
- `fileExtension`: 配置文件扩展名(默认 `json`)
- `schema`: 用于校验的 Effect Schema
- `encryptionKey`: 加密密钥(字符串或 32 字节 `Uint8Array`)
- `watch`: 启用文件监听
- `debounceMs`: 自动保存防抖时间
- `autoSave`: 启用自动保存
- `eventQueueCapacity`: 事件队列容量
- `useSlidingEvents`: 使用滑动队列策略
- `configVersion`: 当前配置版本
- `migrations`: 版本迁移映射
- `serialize`: 自定义序列化函数
- `deserialize`: 自定义反序列化函数

`makeConfigComposerService` 选项 (ConfigComposerOptions):

- `layers`: 按合并优先级排序的配置层
- `defaultWriteLayer`: 默认写入目标层

### 自定义路径

使用自定义配置文件路径:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    path: '~/.config/myapp/config.json',
  })

yield * config.set('theme', 'dark')
```

### 使用默认值

为配置提供默认值:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    defaults: {
      theme: 'light',
      language: 'zh-CN',
    },
  })

const theme = yield * config.get('theme')
// theme === 'light'
```

### 配合选项使用

启用文件监听(创建/更新/删除事件)和防抖自动保存:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    watch: true,
    debounceMs: 1000, // 1 秒防抖
    autoSave: true,
  })

yield * config.set('name', 'myapp')
// 文件将被监听所有事件,并使用 1 秒防抖自动保存
```

### 多层配置组合器(可选)

组合多个配置服务并指定合并优先级与写入目标。disabled 层在读取、写入、合并、事件、保存、重载中全部失效。变更事件只返回合并结果，且 `event.config` 仅包含变动键；需要层级值时请使用 `inspect(layerName, key)`:

```typescript
import { makeConfigService, makeConfigComposerService } from 'electron-effect-config'

const defaultConfig =
  yield *
  makeConfigService({
    defaults: {
      theme: 'light',
    },
  })

const userConfig =
  yield *
  makeConfigService({
    defaults: {
      theme: 'dark',
    },
  })

const composer = makeConfigComposerService({
  layers: [
    {
      name: 'defaults',
      policy: { readOnly: true },
      service: defaultConfig,
    },
    {
      name: 'user',
      service: userConfig,
    },
  ],
  defaultWriteLayer: 'user',
})

// 合并读取(后面的层覆盖前面的层)
const theme = yield * composer.get('theme')

// 指定写入层
yield * composer.set('theme', 'dim', { targetLayerName: 'user' })
```

### 使用加密

使用 AES-256-GCM 加密配置文件:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    encryptionKey: 'my-secret-key-123456', // 或 32 字节的 Uint8Array
  })

yield * config.set('apiKey', 'secret-api-key')
```

### 使用字段级加密

使用 Schema 注释仅加密特定字段:

```typescript
import { makeConfigService, SENSITIVE_FIELD } from 'electron-effect-config'
import { Schema } from '@effect/schema'

const AppSchema = Schema.Struct({
  theme: Schema.String,
  language: Schema.String,
  apiKey: Schema.String.annotations({
    [SENSITIVE_FIELD]: true,
    title: 'API Key',
    description: '用于访问 API 的密钥',
  }), // 此字段将被加密
  database: Schema.Struct({
    host: Schema.String,
    port: Schema.Number,
    password: Schema.String.annotations({
      [SENSITIVE_FIELD]: true,
    }), // 嵌套的敏感字段
  }),
})

const config =
  yield *
  makeConfigService({
    schema: AppSchema,
    encryptionKey: 'my-secret-key-123456',
  })

// 非敏感字段保持明文
yield * config.set('theme', 'dark')

// 敏感字段在保存时自动加密
yield * config.set('apiKey', 'secret-api-key')
```

**文件格式**(使用字段级加密):

```json
{
  "theme": "dark", // 明文
  "language": "zh-CN", // 明文
  "database": {
    // 明文
    "host": "localhost",
    "port": 5432
  },
  "_encrypted": {
    // 加密字段
    "apiKey": {
      "data": "...",
      "iv": "...",
      "authTag": "...",
      "salt": "..."
    },
    "database.password": {
      "data": "...",
      "iv": "...",
      "authTag": "...",
      "salt": "..."
    }
  },
  "_version": "1.0.0"
}
```

**主要特性:**

- 基于 Schema 注释的自动字段级加密
- 非敏感字段保持明文可读
- 与全文件加密向后兼容(如果没有字段标记为敏感)
- 支持嵌套的敏感字段(如 `database.password`)
- 每个加密字段使用自己的 salt 以增强安全性

### 使用 Schema 验证

使用 Effect Schema 验证配置结构:

```typescript
import { makeConfigService } from 'electron-effect-config'
import { Schema } from '@effect/schema'

const AppSchema = Schema.Struct({
  name: Schema.String,
  count: Schema.Number,
  theme: Schema.Literal('light', 'dark'),
})

const config =
  yield *
  makeConfigService({
    schema: AppSchema,
  })

yield * config.set('name', 'test')
// 将根据 schema 进行验证
```

### 使用文件监听

启用在外部文件更改时自动重新加载(创建/更新/删除事件):

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    watch: true,
  })

// 当文件在外部被创建/更新/删除时,配置会自动重新加载
```

### 配置事件队列

为高频配置更改配置事件队列容量和策略:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    eventQueueCapacity: 2000, // 增加容量以应对高频更改
    useSlidingEvents: true, // 使用滑动策略,队列满时丢弃旧事件
    debounceMs: 500, // 防抖保存以减少 I/O
  })
```

**事件队列策略:**

- `bounded`(默认): 队列满时拒绝新事件
- `sliding`: 队列满时丢弃最旧的事件

### 使用自定义序列化

为非 JSON 格式提供自定义序列化/反序列化函数:

```typescript
import { makeConfigService } from 'electron-effect-config'
import * as Effect from 'effect/Effect'

const config =
  yield *
  makeConfigService({
    serialize: (data) => Effect.succeed(JSON.stringify(data, null, 2)), // 美化 JSON
    deserialize: (data) =>
      Effect.try({
        try: () => JSON.parse(data),
        catch: (error) => new Error(`Failed to parse config: ${String(error)}`),
      }),
  })
```

### 使用存储抽象层

使用可插拔的存储后端进行灵活的配置持久化:

```typescript
import { StorageTag, FileSystemStorageLive, MemoryStorageLive } from 'electron-effect-config'
import * as Layer from 'effect/Layer'
import * as Effect from 'effect/Effect'

// 使用文件系统存储
const fileStorageLayer = FileSystemStorageLive({
  configName: 'app',
  projectName: 'myapp',
})

// 使用内存存储(用于测试)
const memoryStorageLayer = MemoryStorageLive({
  initialConfig: { theme: 'light', language: 'en' },
})

// 提供并使用存储
const program = Effect.gen(function* () {
  const storage = yield* StorageTag
  const config = yield* storage.load({}, undefined, {})
  // ... 使用配置
})

Effect.runPromise(program.pipe(Effect.provide(fileStorageLayer)))
```

### Electron 集成

与 Electron 的 app.getPath 配合使用以获取配置目录:

```typescript
import { app } from 'electron'
import * as Effect from 'effect/Effect'
import { ConfigLayer, ConfigTag, FileSystemStorageLive } from 'electron-effect-config'

const storageLayer = FileSystemStorageLive({
  cwd: app.getPath('userData'),
})

const configLayer = ConfigLayer({}, storageLayer)

const program = Effect.gen(function* () {
  const config = yield* ConfigTag
  return config
})

Effect.runPromise(program.pipe(Effect.provide(configLayer)))
```

### 存储接口

使用自定义存储实现(FileSystemStorage 或 MemoryStorage):

```typescript
import {
  makeConfigService,
  FileSystemStorage,
  MemoryStorage,
  StorageTag,
} from 'electron-effect-config'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

const storageLayer = Layer.succeed(
  StorageTag,
  new FileSystemStorage<AppConfig>({
    configPath: '/path/to/config.json',
  }),
)

const program = Effect.gen(function* () {
  const config = yield* makeConfigService<AppConfig>({})
  return config
})

Effect.runPromise(program.pipe(Effect.provide(storageLayer)))

// 或使用内存存储
const memoryStorageLayer = Layer.succeed(StorageTag, new MemoryStorage<AppConfig>())

Effect.runPromise(program.pipe(Effect.provide(memoryStorageLayer)))
```

## 导出函数

```typescript
export {
  // 核心函数
  makeConfigService,
  ConfigTag,
  ConfigLive,
  ConfigLayer,
  makeConfigComposerService,
  ConfigComposerTag,
  ConfigComposerLive,
  ConfigComposerLayer,

  // 存储后端
  FileSystemStorage,
  FileSystemStorageLive,
  MemoryStorage,
  MemoryStorageLive,
  StorageTag,

  // 文件操作
  getConfigPath,
  loadConfigFromFile,
  saveConfigToFile,
  writeFileAtomic,
  writeFileAtomicWithDedup,
  type WriteFileAtomicOptions,

  // 加密(全文件)
  deriveKey,
  encrypt,
  decrypt,

  // 字段级加密
  SENSITIVE_FIELD,
  getSensitiveFieldPaths,
  encryptFields,
  decryptFields,
  type EncryptedField,
  type EncryptedDataContainer,

  // Schema 操作
  runMigrations,
  validateVersion,
  DEFAULT_VERSION_FIELD,

  // 验证
  validateFlatStructure,
  validateType,
  validateTypes,
  validateRequiredFields,

  // Schema 辅助函数
  addVersionField,
  createVersionConstraintSchema,
  mergeVersionField,
  extractBaseSchema,
  createVersionSchemas,

  // 类型
  Config,
  ConfigOptions,
  ConfigLayerEntry,
  ConfigLayerPolicy,
  ConfigComposerChangeEvent,
  ConfigComposerInspectResult,
  ConfigComposerOptions,
  ConfigComposerService,
  ConfigComposerWriteOptions,
  FlatConfigValue,
  ConfigChangeEvent,
  OnDidChangeCallback,
  OnDidAnyChangeCallback,
  OnDidComposerChangeCallback,
  Unsubscribe,
  Storage,
  MigrationFunction,

  // 错误类型
  ConfigError,
  FileError,
  FileNotFoundError,
  PermissionDeniedError,
  FileReadError,
  FileWriteError,
  FileWatchError,
  ValidationError,
  ComposerError,
  DataValidationError,
  TypeValidationError,
  RequiredFieldError,
  ConfigValidationErrors,
  ConfigValidationError,
  LayerWriteDeniedError,
  SerializationError,
  JsonParseError,
  JsonSerializeError,
  DeserializeError,
  SerializeError,
  EncryptionError,
  EncryptionKeyError,
  EncryptionFormatError,
  EncryptionOperationError,
  MigrationError,
  MigrationParseError,
  MigrationStepError,
}
```

## API

### makeConfigService

创建配置服务实例。

```typescript
makeConfigService<T extends Record<string, unknown>>(
  options?: ConfigOptions<T>,
): Effect.Effect<Config<T>, ConfigError, StorageTag | Scope>
```

**参数:**

- `options` (可选): 配置选项
  - `defaults`: 默认配置值
  - `path`: 配置文件路径(默认: `~/.config/config.json`)
  - `configName`: 配置文件名(默认: `"config"`)
  - `projectName`: 配置目录的项目名称(默认: 从 package.json 推导)
  - `projectVersion`: 配置跟踪的项目版本
  - `cwd`: 配置路径解析的当前工作目录
  - `fileExtension`: 文件扩展名(默认: `"json"`)
  - `schema`: 验证用 Schema
  - `encryptionKey`: 加密密钥(字符串或 32 字节的 Uint8Array)
  - `watch`: 启用文件监听(默认: `false`)
  - `debounceMs`: 自动保存防抖延迟(毫秒,默认: `0`)
  - `autoSave`: 启用自动保存(默认: `true`)
  - `eventQueueCapacity`: 事件队列容量(默认: `1000`)
  - `useSlidingEvents`: 使用滑动队列策略(默认: `false`)
  - `configVersion`: 迁移用的当前配置版本
  - `migrations`: 按版本索引的配置迁移函数
  - `serialize`: 自定义序列化函数
  - `deserialize`: 自定义反序列化函数

**返回:**

成功返回 `Config<T>` 实例的 Effect

**示例:**

```typescript
const config =
  yield *
  makeConfigService({
    defaults: {
      name: 'default',
      count: 0,
    },
  })
```

### Config 接口

配置服务接口。

```typescript
interface Config<T> {
  readonly get: (key: string) => Effect.Effect<Option<FlatConfigValue>, never, never>
  readonly set: (
    keyOrItems: string | Record<string, FlatConfigValue>,
    value?: FlatConfigValue,
  ) => Effect.Effect<void, ConfigError, FileSystem | Path | Scope>
  readonly delete: (key: string) => Effect.Effect<void, ConfigError, FileSystem | Path | Scope>
  readonly clear: () => Effect.Effect<void, ConfigError, FileSystem | Path | Scope>
  readonly has: (key: string) => Effect.Effect<boolean, never, never>
  readonly save: () => Effect.Effect<void, ConfigError, FileSystem | Path | Scope>
  readonly reload: () => Effect.Effect<void, ConfigError, FileSystem>
  readonly onChange: (
    key: string,
    callback: OnDidChangeCallback<FlatConfigValue>,
  ) => Effect.Effect<Effect.Effect<void>, never, never>
  readonly onAnyChange: (
    callback: OnDidAnyChangeCallback<T>,
  ) => Effect.Effect<Effect.Effect<void>, never, never>
  readonly onChangeStream: (key: string) => Stream.Stream<ConfigChangeEvent<T>, never, Scope>
  readonly onAnyChangeStream: () => Stream.Stream<ConfigChangeEvent<T>, never, Scope>
}
```

### get

按键获取配置值。

```typescript
config.get('theme')
// 返回: Effect<Option<FlatConfigValue>>

const value = yield * config.get('theme')
if (Option.isSome(value)) {
  console.log(value.value)
}
```

**参数:**

- `key`: 使用扁平命名约定的配置键(例如: `"app.theme.color"`, `"database.host"`)

**返回:**

包含包装在 `Option` 中的配置值的 Effect

- `Some(value)`: 键存在且有值
- `None`: 键不存在

### set

设置配置值。支持单个键值和批量设置。

```typescript
// 单个键值
yield * config.set('theme', 'dark')

// 批量设置
yield *
  config.set({
    'app.theme.color': 'blue',
    'database.port': 5432,
  })
```

**参数:**

- `keyOrItems`: 配置键或键值对记录
- `value`: 配置值（第一个参数为字符串时必须提供，必须是基本类型、`null` 或数组）

**返回:**

值设置并保存到文件后完成的 Effect

### delete

删除配置键。

```typescript
yield * config.delete('theme')
```

**参数:**

- `key`: 要删除的配置键

**返回:**

键删除后完成的 Effect

### clear

清除所有配置并恢复为默认值。通知所有已注册的监听器。

```typescript
yield * config.clear()
```

**返回:**

所有配置清除并所有监听器被通知后完成的 Effect

### has

检查配置键是否存在。

```typescript
const exists = yield * config.has('theme')
// exists === true
```

**参数:**

- `key`: 要检查的配置键

**返回:**

包含指示键是否存在的布尔值的 Effect

### save

手动保存配置到文件(通常不需要,因为启用了自动保存)。

```typescript
yield * config.save()
```

**返回:**

配置保存到文件后完成的 Effect

### reload

从文件重新加载配置并通知所有已注册的监听器。

```typescript
yield * config.reload()
```

**返回:**

从文件重新加载配置并所有监听器被通知后完成的 Effect

### onChange

监听特定键的变更。

```typescript
const unsubscribe =
  yield *
  config.onChange('theme', (newValue, oldValue) => {
    console.log(`Theme changed from ${oldValue} to ${newValue}`)
  })

// 完成时调用 unsubscribe
unsubscribe()
```

**参数:**

- `key`: 要监听的配置键
- `callback`: 回调函数 `(newValue, oldValue) => void`

**返回:**

返回 `Unsubscribe` 函数以停止监听的 Effect

### onAnyChange

监听所有配置变更。

```typescript
const unsubscribeEffect =
  yield *
  config.onAnyChange((event) => {
    console.log(`Key ${event.key} changed from ${event.oldValue} to ${event.newValue}`)
  })

// 完成时运行 unsubscribe effect
yield * unsubscribeEffect
```

**参数:**

- `callback`: 回调函数 `(event: ConfigChangeEvent<T>) => void`

**返回:**

返回用于取消订阅的 `Effect.Effect<void>` 的 Effect

### onChangeStream

使用 Effect Streams 获取特定键的变更事件流。

```typescript
const stream = config.onChangeStream('theme')

yield *
  Stream.runForEach(stream, (event) => {
    console.log('Theme changed:', event)
  })
```

### onAnyChangeStream

使用 Effect Streams 获取所有配置变更事件流。

```typescript
const stream = config.onAnyChangeStream()

yield *
  Stream.runForEach(stream, (event) => {
    console.log('Config changed:', event)
  })
```

## 架构

### 模块结构

```
src/
├── crypto.ts           # 加密/解密功能 (AES-256-GCM)
├── file.ts             # 文件操作和原子写入
├── migration.ts        # 配置迁移功能
├── sensitive.ts        # 字段级加密和敏感字段处理
├── validation.ts       # 配置验证逻辑
├── schema.ts           # Schema 辅助函数
├── errors.ts           # 类型化错误定义
├── types.ts            # 类型定义和接口
├── storage/            # 存储后端抽象
│   ├── index.ts        # 存储接口定义和导出
│   ├── FileSystemStorage.ts  # FileSystemStorage 实现
│   └── MemoryStorage.ts     # MemoryStorage 实现
├── service.ts          # 配置服务核心逻辑
└── index.ts            # 公共 API 导出
```

### 存储后端

**FileSystemStorage**

- 文件系统持久化存储
- 支持原子写入操作
- 自动处理目录创建
- 支持文件监听
- 跨平台路径处理

**MemoryStorage**

- 内存存储实现
- 无 I/O 操作,高性能
- 适用于测试和临时场景
- 支持初始配置注入

### 核心设计模式

**基于 Ref 的状态管理**

- 使用 Effect 的 `Ref` 进行线程安全的状态管理
- 单一数据源原则确保配置一致性
- 原子更新操作避免竞态条件

**PubSub 事件系统**

- 基于 Effect `PubSub` 的事件发布/订阅模型
- 支持 `bounded` 和 `sliding` 两种队列策略
- 高效的事件分发机制
- 自动清理过期事件

**防抖自动保存**

- 防抖机制减少频繁文件 I/O
- 可配置的防抖延迟
- 使用 `Fiber` 管理定时器生命周期
- 取消机制避免保存过时数据

### 主要特性

**原子文件写入**

- 使用临时文件 + 重命名模式确保写入原子性
- 进程崩溃时不会损坏配置文件
- 自动清理临时文件

**全面的事件系统**

- `reload()` 方法通知所有监听器配置已重新加载
- `clear()` 方法通知所有监听器配置已清除
- `onChange()` 和 `onAnyChange()` 支持所有配置变更事件
- `onChangeStream()` 和 `onAnyChangeStream()` 提供流式 API
- 可配置的事件队列容量和策略

**增强的文件监听**

- 处理所有文件系统事件:Create(创建)、Update(更新)、Remove(删除)
- 防抖机制避免频繁触发
- 自动重新加载配置文件
- 文件删除时保持内存状态

**Stream 类型安全**

- `onChangeStream()` 返回包含 `Scope.Scope` 依赖的 Stream
- `onAnyChangeStream()` 返回包含 `Scope.Scope` 依赖的 Stream
- 确保资源正确清理
- 支持 Effect 的 Stream 组合操作

**可插拔存储层**

- 通过 `StorageTag` 支持自定义存储后端
- 统一的存储接口抽象
- 轻松扩展到云存储、数据库等

### 错误处理

**标签化错误类型**

所有错误使用 `Data.TaggedError` 创建,支持类型安全的错误处理:

- **File Errors**: `FileNotFoundError`, `PermissionDeniedError`, `FileReadError`, `FileWriteError`, `FileWatchError`
- **Validation Errors**: `DataValidationError`, `TypeValidationError`, `RequiredFieldError`, `ConfigValidationErrors`
- **Serialization Errors**: `JsonParseError`, `JsonSerializeError`, `DeserializeError`, `SerializeError`
- **Encryption Errors**: `EncryptionKeyError`, `EncryptionFormatError`, `EncryptionOperationError`
- **Migration Errors**: `MigrationParseError`, `MigrationStepError`

## 许可证

MIT

## 贡献

欢迎贡献!请确保:

- 所有测试通过
- 代码遵循项目的风格指南
- 变更包含适当的类型定义
