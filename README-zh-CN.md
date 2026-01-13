# effect-config

[![npm version](https://badge.fury.io/js/effect-config.svg)](https://www.npmjs.com/package/effect-config) [![npm downloads](https://img.shields.io/npm/dm/effect-config)](https://www.npmjs.com/package/effect-config) [![License](https://img.shields.io/npm/l/effect-config)](LICENSE) [![Build Status](https://github.com/abramdev/effect-config/workflows/CI/badge.svg)](https://github.com/abramdev/effect-config/actions) [![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue)](https://www.typescriptlang.org/) [![Effect](https://img.shields.io/badge/Effect-3.19-7B64ED)](https://github.com/Effect-TS/effect) [![node-current](https://img.shields.io/node/v/effect-config)](https://nodejs.org/)

🌐 [English](./README.md) | [中文](./README-zh-CN.md)

> **⚠️ Beta 警告:本项目目前处于 beta 阶段,不建议在生产环境中使用。**

基于 Effect JS 的配置管理库,为 Node.js、浏览器和边缘环境提供类型安全的配置持久化功能。

## 特性

- 🛡️ **类型安全**: 完整的 TypeScript 类型支持和泛型约束
- 🧩 **Effect 模式**: 基于 Effect 系统的函数式编程
- 🧪 **Schema 验证**: 使用 `@effect/schema` 进行配置验证
- 🧾 **默认值**: 支持配置默认值
- 💾 **自动持久化**: 配置修改自动保存到文件
- 🧱 **原子写入**: 安全的文件写入,防止进程崩溃时文件损坏
- 👀 **文件监听**: 支持监听文件变更(创建/更新/删除事件)
- 📣 **事件系统**: 基于 PubSub 事件队列的全面变更通知
- 🌊 **Stream API**: 具有正确 Scope 管理的实时变更流
- 📦 **事件队列**: 可配置的事件队列容量,支持有界/滑动策略
- ⏱️ **防抖保存**: 防抖自动保存,减少文件 I/O 操作
- 🌍 **跨平台**: 自动处理不同操作系统的配置目录
- 🚀 **零配置**: 开箱即用,无需额外配置
- 🧱 **模块化架构**: 可插拔的存储后端(文件系统、内存)
- 🔐 **加密**: 使用 AES-256-GCM 支持全文件和字段级加密
- 🧭 **配置迁移**: 基于版本的配置迁移和验证
- 🧰 **自定义序列化**: 支持自定义序列化/反序列化函数
- 🧠 **状态管理**: 基于 Ref 的状态管理,确保线程安全操作

## 安装

```bash
# npm
npm install effect-config

# yarn
yarn add effect-config

# pnpm
pnpm add effect-config

# bun
bun add effect-config
```

## 使用方法

### 配置选项

`makeConfigService` 的基本配置选项:

**路径配置:**

- `path`: 配置文件路径(默认: `~/.config/config.json`)。支持 `~` 展开为用户主目录
- `configName`: 不含扩展名的配置文件名(默认: `"config"`)。与 `projectName` 配合生成默认路径
- `projectName`: 配置目录的项目名称(默认: 从 package.json 推导)。创建 `~/.config/<projectName>/` 目录
- `cwd`: 配置路径解析的当前工作目录。当 `path` 为相对路径时使用
- `fileExtension`: 不含点的文件扩展名(默认: `"json"`)。例如 `json`、`yaml`、`toml`

**基础配置:**

- `defaults`: 默认配置值(当配置文件不存在时应用)
- `autoSave`: 配置修改后启用自动保存(默认: `true`)。设为 `false` 后需要手动调用 `save()`
- `debounceMs`: 自动保存防抖延迟(毫秒,默认: `0`)。较高的值可减少频繁更改时的文件 I/O

**监听与事件:**

- `watch`: 启用文件监听以检测外部变更(创建/更新/删除事件)。文件变更时自动重新加载配置(默认: `false`)
- `eventQueueCapacity`: 事件队列容量(默认: `1000`)。队列中待处理变更事件的最大数量
- `useSlidingEvents`: 使用滑动队列策略(默认: `false`)。为 `true` 时队列满时丢弃最旧的事件;为 `false` 时拒绝新事件

### 基本使用

**使用场景:** 适用于需要快速搭建配置持久化功能的简单 CLI 工具或小型应用。

使用默认配置路径(`~/.config/config.json`)创建配置服务:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({})
  yield* config.set('theme', 'dark')
})
```

这非常适合:

- 需要记住用户偏好的 CLI 工具
- 只需要少量配置的小型工具
- 原型开发和快速实验
- 测试和开发环境

### 配合选项使用

**使用场景:** 需要健壮配置管理的生产环境应用,包括合理的默认值、外部变更检测和优化的 I/O 操作。

启用文件监听(创建/更新/删除事件)和防抖自动保存:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    path: '~/.config/myapp/config.json',
    defaults: {
      theme: 'light',
      language: 'zh-CN',
    },
    watch: true,
    debounceMs: 1000, // 1 秒防抖
    autoSave: true,
  })
  yield* config.set('name', 'myapp')
})
```

这非常适合:

- 需要与外部配置变更同步的桌面应用
- 用户可能手动编辑配置文件的应用
- 需要减少文件 I/O 以提升性能的场景
- 需要配置同步的生产环境

你也可以使用 `cwd` 选项指定相对路径的工作目录:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'
import * as Path from 'effect/Path'

const program = Effect.gen(function* () {
  const cwd = yield* Path.resolve('./config')
  const config = yield* makeConfigService({
    path: 'app/config.json',
    cwd,
  })
  yield* config.set('theme', 'dark')
})
```

这种方法适用于:

- 具有特定挂载点的 Docker/容器化环境
- 需要隔离配置目录的测试场景
- 需要相对路径支持的应用
- 使用独立配置文件夹的多实例部署

### 多层配置组合器

**使用场景:** 需要分层配置管理的复杂应用,如默认设置 vs 用户偏好,或系统级 vs 用户级配置。

组合多个配置服务并指定合并优先级与写入目标。disabled 层在读取、写入、合并、事件、保存、重载中全部失效。变更事件只返回合并结果，且 `event.config` 仅包含变动键；需要层级值时请使用 `inspect(layerName, key)`:

```typescript
import { makeConfigService, makeConfigComposerService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const defaultConfig = yield* makeConfigService({
    defaults: {
      theme: 'light',
    },
  })

  const userConfig = yield* makeConfigService({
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
  const theme = yield* composer.get('theme')

  // 指定写入层
  yield* composer.set('theme', 'dim', { targetLayerName: 'user' })
})
```

这种模式非常适合:

- 具有系统默认值和用户覆盖的应用
- 共享配置和每用户配置的多租户系统
- 扩展基础配置的插件或扩展
- 特定环境的配置(dev/staging/production)
- 分层权限系统(只读默认设置 + 可写用户设置)

**组合器选项:**

- `layers`: 按合并优先级排序的配置层(后面的层覆盖前面的层)。每层包含 `name`、可选的 `policy`(如 `{ readOnly: true }`)和 `service`。禁用的层在所有操作中都会被忽略
- `defaultWriteLayer`: 默认写入目标层。未指定时,写入操作必须包含 `targetLayerName` 选项。层名称必须匹配 `layers` 数组中的某个层

### 加密

**使用场景:** 存储敏感数据(如 API 密钥、令牌、密码或凭证)且必须在静态存储中保护的应用。

使用 AES-256-GCM 加密配置文件或特定字段。

**全文件加密:**

使用 AES-256-GCM 加密整个配置文件:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    encryptionKey: 'my-secret-key-123456', // 或 32 字节的 Uint8Array
  })
  yield* config.set('apiKey', 'secret-api-key')
})
```

最适合:

- 所有配置数据都必须加密的应用
- 存储高度敏感信息(如 OAuth 令牌)
- 需要最大安全性但牺牲可读性的环境
- 所有数据必须保护的备份或导出场景

**字段级加密:**

使用 Schema 注释仅加密特定字段:

这种混合方式非常适合:

- 具有混合敏感级别的应用(公共配置 + 私有密钥)
- 需要可读非敏感字段的调试场景
- 部分数据需要保护的共享配置文件
- 在保护凭证的同时保持配置文件可读性

```typescript
import { makeConfigService, SENSITIVE_FIELD } from 'effect-config'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'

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

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    schema: AppSchema,
    encryptionKey: 'my-secret-key-123456',
  })

  // 非敏感字段保持明文
  yield* config.set('theme', 'dark')

  // 敏感字段在保存时自动加密
  yield* config.set('apiKey', 'secret-api-key')
})
```

**加密选项:**

- `encryptionKey`: 加密密钥(字符串或 32 字节的 `Uint8Array`)。用于配置文件或敏感字段的 AES-256-GCM 加密
- `schema`: 用于验证的 Effect Schema。使用 `SENSITIVE_FIELD` 注释时需要,用于字段级加密

**文件格式**(使用字段级加密):

```json
{
  "theme": "dark",
  "language": "zh-CN",
  "database": {
    "host": "localhost",
    "port": 5432
  },
  "_encrypted": {
    "apiKey": "eyJpIjoi...In0...",
    "database.password": "eyJpIjoi...In0..."
  },
  "_signature": "abc123...",
  "_signatureSalt": "def456...",
  "_version": "1.0.0"
}
```

每个加密字段是一个 Base64 编码的 JSON 字符串，包含：

- `i`: IV（初始化向量）的 hex 字符串
- `a`: authTag（认证标签）的 hex 字符串
- `d`: 加密数据的 hex 字符串
- `t`: 数据类型（string/number/boolean/null）
- `s`: 盐值的 hex 字符串（可选）

`_signature` 和 `_signatureSalt` 字段提供基于 HMAC 的完整性验证。

**主要特性:**

- 基于 Schema 注释的自动字段级加密
- 非敏感字段保持明文可读
- 与全文件加密向后兼容(如果没有字段标记为敏感)
- 支持嵌套的敏感字段(如 `database.password`)
- 每个加密字段使用自己的 salt 以增强安全性

### Schema 验证

**使用场景:** 需要严格类型安全和运行时验证的应用,特别是在生产环境中需要尽早捕获配置错误时。

使用 Effect Schema 验证配置结构:

```typescript
import { makeConfigService } from 'effect-config'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'

const AppSchema = Schema.Struct({
  name: Schema.String,
  count: Schema.Number,
  theme: Schema.Literal('light', 'dark'),
})

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    schema: AppSchema,
  })
  yield* config.set('name', 'test')
  // 将根据 schema 进行验证
})
```

这对于:

- 具有严格类型要求的生产应用
- 防止运行时配置错误
- 强制执行数据合约和约束
- 向外部用户公开配置的 API
- 具有嵌套配置结构的复杂应用

**Schema 选项:**

- `schema`: 用于验证的 Effect Schema。在加载配置和修改后进行验证

### 配置迁移

**使用场景:** 随时间演进且需要配置结构更新的长期运行应用,同时保留现有用户数据。

使用类型安全的配置迁移和 Schema 验证:

```typescript
import { makeConfigService } from 'effect-config'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'
import { runMigrationsTyped, type MigrationMap } from 'effect-config'

// 定义版本特定的 schema 和迁移函数
const migrations: MigrationMap = {
  '1.0.0': {
    schema: Schema.Struct({
      name: Schema.String,
      age: Schema.Number,
      _version: Schema.Literal('1.0.0'),
    }),
    // 第一个版本不需要 migrateFrom
  },
  '2.0.0': {
    schema: Schema.Struct({
      username: Schema.String,
      userAge: Schema.Number,
      theme: Schema.Literal('light', 'dark'),
      _version: Schema.Literal('2.0.0'),
    }),
    migrateFrom: (prevData) =>
      Effect.gen(function* () {
        // 根据前一版本 schema 验证输入数据
        const v1 = yield* Schema.decode(
          Schema.Struct({
            name: Schema.String,
            age: Schema.Number,
            _version: Schema.Literal('1.0.0'),
          }),
        )(prevData)

        // 转换为新版本格式
        return {
          username: v1.name,
          userAge: v1.age,
          theme: 'light',
          _version: '2.0.0',
        }
      }),
  },
  '3.0.0': {
    schema: Schema.Struct({
      username: Schema.String,
      userAge: Schema.Number,
      theme: Schema.Literal('light', 'dark'),
      language: Schema.String,
      _version: Schema.Literal('3.0.0'),
    }),
    migrateFrom: (prevData) =>
      Effect.gen(function* () {
        const v2 = yield* Schema.decode(
          Schema.Struct({
            username: Schema.String,
            userAge: Schema.Number,
            theme: Schema.Literal('light', 'dark'),
            _version: Schema.Literal('2.0.0'),
          }),
        )(prevData)

        return {
          ...v2,
          language: 'en-US',
          _version: '3.0.0',
        }
      }),
  },
}

// 在使用前验证迁移链
const validation = await Effect.runPromise(validateMigrationChain(migrations))
if (validation._tag === 'Left') {
  console.error('无效的迁移链:', validation.left.message)
}

// 运行迁移(TypeScript 推断正确的返回类型)
const oldConfig = { name: 'alice', age: 30, _version: '1.0.0' }
const newConfig = await Effect.runPromise(runMigrationsTyped(oldConfig, '3.0.0', migrations))

// 类型安全地访问新字段
console.log(newConfig.username) // ✅ 可行
console.log(newConfig.theme) // ✅ 可行
console.log(newConfig.language) // ✅ 可行
// console.log(newConfig.name)   // ❌ TypeScript 错误: v3 中不存在 name
```

这对于:

- 具有多个发布版本和演进 schema 的应用
- 与现有用户配置保持向后兼容
- 防止升级期间的数据丢失
- 确保不同配置版本之间的类型安全
- 生产回滚和版本管理

**迁移选项:**

- `configVersion`: 迁移用的当前配置版本。用于加载旧版配置文件时应用迁移
- `migrations`: 版本迁移映射,包含 schema 和迁移函数。将版本字符串映射到迁移对象

**迁移规则:**

- 版本必须按顺序定义(如 '1.0.0', '2.0.0', '3.0.0')
- 迁移链自动执行所有中间版本
- 初始版本不需要 `migrateFrom` 函数
- 所有后续版本必须包含 `migrateFrom` 函数
- 每个迁移步骤根据前一版本 schema 验证输入数据
- 最终结果根据目标版本 schema 验证

### 文件监听

**使用场景:** 配置可能被外部工具、脚本或手动编辑更改的环境中运行的应用。

启用在外部文件更改时自动重新加载(创建/更新/删除事件):

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    watch: true,
  })
  // 当文件在外部被创建/更新/删除时,配置会自动重新加载
})
```

最适合:

- 配置被手动编辑的开发环境
- 注入配置的 CI/CD 管道
- 具有外部配置管理工具的系统
- 与其他进程共享配置的应用
- 无需重启应用的热重载场景

### 事件系统

**使用场景:** 需要高效事件处理配置变更的高性能应用,尤其是变更频繁的情况。

为高频配置更改配置事件队列容量和策略:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    eventQueueCapacity: 2000, // 增加容量以应对高频更改
    useSlidingEvents: true, // 使用滑动策略,队列满时丢弃旧事件
    debounceMs: 500, // 防抖保存以减少 I/O
  })
})
```

这对于:

- 配置频繁更新的实时应用
- 仪表板或监控工具
- 多用户协作环境
- 防止繁忙系统中的事件队列溢出
- 优化长期运行应用的内存使用

**事件队列策略:**

- `bounded`(默认): 队列满时拒绝新事件
- `sliding`: 队列满时丢弃最旧的事件

### 自定义序列化

**使用场景:** 需要 YAML、TOML 或自定义 DSL 等非标准配置格式的应用,或者需要美化打印以提高可读性。

为非 JSON 格式提供自定义序列化/反序列化函数:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    serialize: (data) => Effect.succeed(JSON.stringify(data, null, 2)), // 美化 JSON
    deserialize: (data) =>
      Effect.try({
        try: () => JSON.parse(data),
        catch: (error) => new Error(`Failed to parse config: ${String(error)}`),
      }),
  })
})
```

适合:

- 支持多种配置格式(YAML、TOML、INI)
- 自定义序列化要求(压缩、编码)
- 美化打印以获得可读的配置
- 与遗留配置系统集成
- 特殊格式用于边缘情况或特定领域需求

**序列化选项:**

- `serialize`: 自定义序列化函数,将配置对象转换为字符串(默认 `JSON.stringify`)。用于美化输出或非 JSON 格式
- `deserialize`: 自定义反序列化函数,将字符串解析为配置对象(默认 `JSON.parse`)。必须返回 Effect

### 高级用法

**使用场景:** 需要灵活存储后端、依赖注入或自定义持久化策略的复杂架构。

**使用存储抽象层:**

使用可插拔的存储后端进行灵活的配置持久化:

```typescript
import { StorageTag, FileSystemStorageLive, MemoryStorageLive } from 'effect-config'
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

**自定义存储接口:**

通过 Layer 工厂使用可插拔的存储后端：

```typescript
import {
  makeConfigService,
  FileSystemStorageLive,
  MemoryStorageLive,
  StorageTag,
} from 'effect-config'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

// 使用文件系统存储并指定自定义路径
const storageLayer = FileSystemStorageLive<AppConfig>({
  configName: 'app',
  path: '/path/to/config.json',
})

const program = Effect.gen(function* () {
  const config = yield* makeConfigService<AppConfig>({})
  return config
})

Effect.runPromise(program.pipe(Effect.provide(storageLayer)))

// 或使用内存存储（用于测试）
const memoryStorageLayer = MemoryStorageLive<AppConfig>({
  initialConfig: { theme: 'light' },
})

Effect.runPromise(program.pipe(Effect.provide(memoryStorageLayer)))
```

## API

### makeConfigService

创建配置服务实例。

```typescript
makeConfigService<T extends Record<string, unknown>>(
  options?: ConfigOptions<T>,
): Effect.Effect<Config<T>, ConfigError, StorageTag | Scope>
```

可用的选项见[配置选项](#配置选项)。

**示例:**

```typescript
const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    defaults: {
      name: 'default',
      count: 0,
    },
  })
  return config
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

const program = Effect.gen(function* () {
  const value = yield* config.get('theme')
  if (Option.isSome(value)) {
    console.log(value.value)
  }
})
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
const program1 = Effect.gen(function* () {
  yield* config.set('theme', 'dark')
})

// 批量设置
const program2 = Effect.gen(function* () {
  yield* config.set({
    'app.theme.color': 'blue',
    'database.port': 5432,
  })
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
const program = Effect.gen(function* () {
  yield* config.delete('theme')
})
```

**参数:**

- `key`: 要删除的配置键

**返回:**

键删除后完成的 Effect

### clear

清除所有配置并恢复为默认值。通知所有已注册的监听器。

```typescript
const program = Effect.gen(function* () {
  yield* config.clear()
})
```

**返回:**

所有配置清除并所有监听器被通知后完成的 Effect

### has

检查配置键是否存在。

```typescript
const program = Effect.gen(function* () {
  const exists = yield* config.has('theme')
  // exists === true
})
```

**参数:**

- `key`: 要检查的配置键

**返回:**

包含指示键是否存在的布尔值的 Effect

### save

手动保存配置到文件(通常不需要,因为启用了自动保存)。

```typescript
const program = Effect.gen(function* () {
  yield* config.save()
})
```

**返回:**

配置保存到文件后完成的 Effect

### reload

从文件重新加载配置并通知所有已注册的监听器。

```typescript
const program = Effect.gen(function* () {
  yield* config.reload()
})
```

**返回:**

从文件重新加载配置并所有监听器被通知后完成的 Effect

### onChange

监听特定键的变更。

```typescript
const program = Effect.gen(function* () {
  const unsubscribe = yield* config.onChange('theme', (newValue, oldValue) => {
    console.log(`Theme changed from ${oldValue} to ${newValue}`)
  })
  // 完成时调用 unsubscribe
  unsubscribe()
})
```

**参数:**

- `key`: 要监听的配置键
- `callback`: 回调函数 `(newValue, oldValue) => void`

**返回:**

返回 `Unsubscribe` 函数以停止监听的 Effect

### onAnyChange

监听所有配置变更。

```typescript
const program = Effect.gen(function* () {
  const unsubscribeEffect = yield* config.onAnyChange((event) => {
    console.log(`Key ${event.key} changed from ${event.oldValue} to ${event.newValue}`)
  })
  // 完成时运行 unsubscribe effect
  yield* unsubscribeEffect
})
```

**参数:**

- `callback`: 回调函数 `(event: ConfigChangeEvent<T>) => void`

**返回:**

返回用于取消订阅的 `Effect.Effect<void>` 的 Effect

### onChangeStream

使用 Effect Streams 获取特定键的变更事件流。

```typescript
const stream = config.onChangeStream('theme')

const program = Effect.gen(function* () {
  yield* Stream.runForEach(stream, (event) => {
    console.log('Theme changed:', event)
  })
})
```

### onAnyChangeStream

使用 Effect Streams 获取所有配置变更事件流。

```typescript
const stream = config.onAnyChangeStream()

const program = Effect.gen(function* () {
  yield* Stream.runForEach(stream, (event) => {
    console.log('Config changed:', event)
  })
})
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

  // 存储后端 (Layer 工厂)
  FileSystemStorageLive,
  MemoryStorageLive,
  makeBrowserStorage,
  LocalStorageLive,
  SessionStorageLive,
  StorageTag,

  // 存储类型
  type FileSystemStorageConfig,
  type BrowserStorageConfig,
  type BrowserStorageType,
  type WebStorage,
  type LocalStorageConfig,
  type SessionStorageConfig,
  Storage,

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
  runMigrationsTyped,
  validateMigrationChain,
  validateVersion,
  DEFAULT_VERSION_FIELD,
  type MigrationMap,
  type VersionMigration,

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
  BrowserStorageError,
  BrowserStorageUnavailableError,
  BrowserStorageQuotaExceededError,
  BrowserStorageAccessDeniedError,
  BrowserStorageWatchError,
}
```

## 💰 赞助

[![GitHub Sponsors](https://img.shields.io/github/sponsors/abramdev)](https://github.com/sponsors/abramdev)

如果你觉得这个项目有帮助，请考虑[赞助开发](https://github.com/sponsors/abramdev)。

你的支持将帮助项目持续维护和更新。谢谢！🙏

## 许可证

MIT

## 贡献

欢迎贡献!请确保:

- 所有测试通过
- 代码遵循项目的风格指南
- 变更包含适当的类型定义
