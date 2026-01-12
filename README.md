# electron-effect-config

A configuration management library based on Effect JS, providing type-safe configuration persistence for Node.js and Electron applications.

## Features

- ✅ **Type Safety**: Full TypeScript type support with generic constraints
- ✅ **Effect Pattern**: Functional programming based on Effect system
- ✅ **Schema Validation**: Config validation using `@effect/schema`
- ✅ **Default Values**: Support for config default values
- ✅ **Auto Persistence**: Config modifications automatically saved to file
- ✅ **Atomic Writes**: Safe file writes to prevent corruption on process crashes
- ✅ **File Watching**: Support for watching file changes (Create/Update/Remove events)
- ✅ **Event System**: Comprehensive change notification with PubSub-based event queue
- ✅ **Stream API**: Real-time change streams with proper Scope management
- ✅ **Event Queue**: Configurable event queue capacity with bounded/sliding strategies
- ✅ **Debounced Save**: Debounced auto-save to reduce file I/O operations
- ✅ **Cross-Platform**: Automatic handling of config directories across different OS
- ✅ **Zero Config**: Works out of box, no additional configuration needed
- ✅ **Modular Architecture**: Pluggable storage backends (FileSystem, Memory)
- ✅ **Encryption**: Full-file and field-level encryption support with AES-256-GCM
- ✅ **Config Migrations**: Version-based config migrations with validation
- ✅ **Custom Serialization**: Support for custom serialize/deserialize functions
- ✅ **State Management**: Ref-based state management for thread-safe operations

## Installation

```bash
bun add electron-effect-config
```

## Exported Functions

```typescript
export {
  // Core functions
  makeConfigService,
  ConfigTag,
  ConfigLive,
  ConfigLayer,

  // Storage backends
  FileSystemStorage,
  FileSystemStorageLive,
  MemoryStorage,
  MemoryStorageLive,
  StorageTag,

  // File operations
  getConfigPath,
  loadConfigFromFile,
  saveConfigToFile,
  writeFileAtomic,
  writeFileAtomicWithDedup,
  type WriteFileAtomicOptions,

  // Encryption (full-file)
  deriveKey,
  encrypt,
  decrypt,

  // Field-level encryption
  SENSITIVE_FIELD,
  getSensitiveFieldPaths,
  encryptFields,
  decryptFields,
  type EncryptedField,
  type EncryptedDataContainer,

  // Schema operations
  runMigrations,
  runMigrationsTyped,
  validateMigrationChain,
  validateVersion,
  DEFAULT_VERSION_FIELD,
  type MigrationMap,
  type VersionMigration,

  // Validation
  validateFlatStructure,
  validateType,
  validateTypes,
  validateRequiredFields,

  // Schema helpers
  addVersionField,
  createVersionConstraintSchema,
  mergeVersionField,
  extractBaseSchema,
  createVersionSchemas,

  // Types
  Config,
  ConfigOptions,
  FlatConfigValue,
  ConfigChangeEvent,
  OnDidChangeCallback,
  OnDidAnyChangeCallback,
  Unsubscribe,
  Storage,
  MigrationFunction,

  // Error types
  ConfigError,
  FileError,
  FileNotFoundError,
  PermissionDeniedError,
  FileReadError,
  FileWriteError,
  FileWatchError,
  ValidationError,
  DataValidationError,
  TypeValidationError,
  RequiredFieldError,
  ConfigValidationErrors,
  ConfigValidationError,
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

## Development

```bash
bun run dev
```

## Usage

### Basic Usage

Create a config service using default config path (`~/.config/config.json`):

```typescript
import { makeConfigService } from 'electron-effect-config'

const config = yield * makeConfigService({})

yield * config.set('theme', 'dark')
```

### Custom Path

Use a custom config file path:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    path: '~/.config/myapp/config.json',
  })

yield * config.set('theme', 'dark')
```

### With Defaults

Provide default values for config:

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

### With Options

Enable file watching (Create/Update/Remove events) and auto-save with debounce:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    watch: true,
    debounceMs: 1000, // 1 second debounce
    autoSave: true,
  })

yield * config.set('name', 'myapp')
// File will be watched for all events and changes auto-saved with 1s debounce
```

### With Encryption

Encrypt config file using AES-256-GCM:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    encryptionKey: 'my-secret-key-123456', // Or Uint8Array of 32 bytes
  })

yield * config.set('apiKey', 'secret-api-key')
```

### With Field-Level Encryption

Encrypt only specific fields using Schema annotations:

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
  }), // This field will be encrypted
  database: Schema.Struct({
    host: Schema.String,
    port: Schema.Number,
    password: Schema.String.annotations({
      [SENSITIVE_FIELD]: true,
    }), // Nested sensitive field
  }),
})

const config =
  yield *
  makeConfigService({
    schema: AppSchema,
    encryptionKey: 'my-secret-key-123456',
  })

// Non-sensitive fields remain in plaintext
yield * config.set('theme', 'dark')

// Sensitive fields are automatically encrypted on save
yield * config.set('apiKey', 'secret-api-key')
```

**File Format** (with field-level encryption):

```json
{
  "theme": "dark", // Plaintext
  "language": "zh-CN", // Plaintext
  "database": {
    // Plaintext
    "host": "localhost",
    "port": 5432
  },
  "_encrypted": {
    // Encrypted fields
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

**Key Features:**

- Automatic field-level encryption based on Schema annotations
- Non-sensitive fields remain readable in plaintext
- Backward compatible with full-file encryption (if no fields marked as sensitive)
- Supports nested sensitive fields (e.g., `database.password`)
- Each encrypted field uses its own salt for enhanced security

### With Type-Safe Migrations

Use type-safe config migrations with Schema validation:

```typescript
import { makeConfigService } from 'electron-effect-config'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'
import { runMigrationsTyped, type MigrationMap } from 'electron-effect-config'

// Define version-specific schemas and migrations
const migrations: MigrationMap = {
  '1.0.0': {
    schema: Schema.Struct({
      name: Schema.String,
      age: Schema.Number,
      _version: Schema.Literal('1.0.0'),
    }),
    // First version doesn't need migrateFrom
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
        // Validate input data against previous version schema
        const v1 = yield* Schema.decode(
          Schema.Struct({
            name: Schema.String,
            age: Schema.Number,
            _version: Schema.Literal('1.0.0'),
          }),
        )(prevData)

        // Transform to new version format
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

// Validate migration chain before using
const validation = await Effect.runPromise(validateMigrationChain(migrations))
if (validation._tag === 'Left') {
  console.error('Invalid migration chain:', validation.left.message)
}

// Run migrations (TypeScript infers correct return type)
const oldConfig = { name: 'alice', age: 30, _version: '1.0.0' }
const newConfig = await Effect.runPromise(runMigrationsTyped(oldConfig, '3.0.0', migrations))

// Type-safe access to new fields
console.log(newConfig.username) // ✅ Works
console.log(newConfig.theme) // ✅ Works
console.log(newConfig.language) // ✅ Works
// console.log(newConfig.name)   // ❌ TypeScript error: name doesn't exist in v3
```

**Migration Rules:**

- Versions must be defined in order (e.g., '1.0.0', '2.0.0', '3.0.0')
- Migration chain automatically executes all intermediate versions
- Initial version doesn't need `migrateFrom` function
- All subsequent versions must have `migrateFrom` function
- Each migration step validates input data against previous version schema
- Final result is validated against target version schema

### With Schema Validation

Validate config structure using Effect Schema:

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
// Will be validated against schema
```

### With File Watching

Enable automatic reloading when file changes externally (Create/Update/Remove events):

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    watch: true,
  })

// When file is created/updated/removed externally, config is auto-reloaded
```

### With Event Queue Configuration

Configure event queue capacity and strategy for high-frequency config changes:

```typescript
import { makeConfigService } from 'electron-effect-config'

const config =
  yield *
  makeConfigService({
    eventQueueCapacity: 2000, // Increased capacity for high-frequency changes
    useSlidingEvents: true, // Use sliding strategy to drop old events when full
    debounceMs: 500, // Debounce save to reduce I/O
  })
```

**Event Queue Strategies:**

- `bounded` (default): Queue rejects events when full
- `sliding`: Drops oldest event when new event arrives on full queue

### With Custom Serialization

Provide custom serialize/deserialize functions for non-JSON formats:

```typescript
import { makeConfigService } from 'electron-effect-config'
import * as Effect from 'effect/Effect'

const config =
  yield *
  makeConfigService({
    serialize: (data) => Effect.succeed(JSON.stringify(data, null, 2)), // Pretty-print JSON
    deserialize: (data) =>
      Effect.try({
        try: () => JSON.parse(data),
        catch: (error) => new Error(`Failed to parse config: ${String(error)}`),
      }),
  })
```

### Using Storage Abstraction Layer

Use pluggable storage backends for flexible configuration persistence:

```typescript
import { StorageTag, FileSystemStorageLive, MemoryStorageLive } from 'electron-effect-config'
import * as Layer from 'effect/Layer'
import * as Effect from 'effect/Effect'

// Use file system storage
const fileStorageLayer = FileSystemStorageLive({
  configName: 'app',
  projectName: 'myapp',
})

// Use in-memory storage (for testing)
const memoryStorageLayer = MemoryStorageLive({
  initialConfig: { theme: 'light', language: 'en' },
})

// Provide and use storage
const program = Effect.gen(function* () {
  const storage = yield* StorageTag
  const config = yield* storage.load({}, undefined, {})
  // ... use config
})

Effect.runPromise(program.pipe(Effect.provide(fileStorageLayer)))
```

### Electron Integration

Use with Electron's app.getPath for config directory:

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

### Storage Interface

Use custom storage implementation (FileSystemStorage or MemoryStorage):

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

// Or use in-memory storage
const memoryStorageLayer = Layer.succeed(StorageTag, new MemoryStorage<AppConfig>())

Effect.runPromise(program.pipe(Effect.provide(memoryStorageLayer)))
```

## API

### makeConfigService

Create a config service instance.

```typescript
makeConfigService<T extends Record<string, unknown>>(
  options?: ConfigOptions<T>,
): Effect.Effect<Config<T>, ConfigError, StorageTag | Scope>
```

**Parameters:**

- `options` (optional): Configuration options
  - `defaults`: Default config values
  - `path`: Config file path (default: `~/.config/config.json`)
  - `configName`: Config file name (default: `"config"`)
  - `projectName`: Project name for config directory (default: derived from package.json)
  - `projectVersion`: Project version for config tracking
  - `cwd`: Current working directory for config path resolution
  - `fileExtension`: File extension (default: `"json"`)
  - `schema`: Schema for validation
  - `encryptionKey`: Encryption key (string or 32-byte Uint8Array)
  - `watch`: Enable file watching (default: `false`)
  - `debounceMs`: Auto-save debounce in ms (default: `0`)
  - `autoSave`: Enable auto-save (default: `true`)
  - `eventQueueCapacity`: Event queue capacity (default: `1000`)
  - `useSlidingEvents`: Use sliding queue strategy (default: `false`)
  - `configVersion`: Current config version for migrations
  - `migrations`: Config migration functions keyed by version
  - `serialize`: Custom serialization function
  - `deserialize`: Custom deserialization function

**Returns:**

Effect that succeeds with a `Config<T>` instance

**Example:**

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

### Config Interface

Configuration service interface.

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

Get config value by key.

```typescript
config.get('theme')
// Returns: Effect<Option<FlatConfigValue>>

const value = yield * config.get('theme')
if (Option.isSome(value)) {
  console.log(value.value)
}
```

**Parameters:**

- `key`: Config key using flat naming convention (e.g., `"app.theme.color"`, `"database.host"`)

**Returns:**

Effect containing the config value wrapped in an `Option`

- `Some(value)`: Key exists with value
- `None`: Key does not exist

### set

Set config value(s). Supports both single key-value and batch setting.

```typescript
// Single key-value
yield * config.set('theme', 'dark')

// Batch setting
yield *
  config.set({
    'app.theme.color': 'blue',
    'database.port': 5432,
  })
```

**Parameters:**

- `keyOrItems`: Config key or record of key-value pairs
- `value`: Config value (required when first param is a string, must be basic type, `null`, or array)

**Returns:**

Effect that completes when the value(s) are set and saved to file

### delete

Delete config key.

```typescript
yield * config.delete('theme')
```

**Parameters:**

- `key`: Config key to delete

**Returns:**

Effect that completes when the key is deleted

### clear

Clear all config and restore to defaults. Notifies all registered listeners.

```typescript
yield * config.clear()
```

**Returns:**

Effect that completes when all config is cleared and all listeners are notified

### has

Check if a config key exists.

```typescript
const exists = yield * config.has('theme')
// exists === true
```

**Parameters:**

- `key`: Config key to check

**Returns:**

Effect containing a boolean indicating if the key exists

### save

Manually save config to file (usually not needed as auto-save is enabled).

```typescript
yield * config.save()
```

**Returns:**

Effect that completes when config is saved to file

### reload

Reload config from file and notify all registered listeners.

```typescript
yield * config.reload()
```

**Returns:**

Effect that completes when config is reloaded from file and all listeners are notified

### onChange

Listen to changes for a specific key.

```typescript
const unsubscribe =
  yield *
  config.onChange('theme', (newValue, oldValue) => {
    console.log(`Theme changed from ${oldValue} to ${newValue}`)
  })

// Call unsubscribe when done
unsubscribe()
```

**Parameters:**

- `key`: Config key to watch
- `callback`: Callback function `(newValue, oldValue) => void`

**Returns:**

Effect that returns an `Unsubscribe` function to stop listening

### onAnyChange

Listen to all config changes.

```typescript
const unsubscribeEffect =
  yield *
  config.onAnyChange((event) => {
    console.log(`Key ${event.key} changed from ${event.oldValue} to ${event.newValue}`)
  })

// Run the unsubscribe effect when done
yield * unsubscribeEffect
```

**Parameters:**

- `callback`: Callback function `(event: ConfigChangeEvent<T>) => void`

**Returns:**

Effect that returns an `Effect.Effect<void>` to unsubscribe from listening

### onChangeStream

Get a stream of change events for a specific key using Effect Streams.

```typescript
const stream = config.onChangeStream('theme')

yield *
  Stream.runForEach(stream, (event) => {
    console.log('Theme changed:', event)
  })
```

### onAnyChangeStream

Get a stream of all config change events using Effect Streams.

```typescript
const stream = config.onAnyChangeStream()

yield *
  Stream.runForEach(stream, (event) => {
    console.log('Config changed:', event)
  })
```

### runMigrationsTyped

Run type-safe config migrations with Schema validation.

```typescript
runMigrationsTyped<const T extends MigrationMap>(
  oldData: unknown,
  targetVersion: keyof T,
  migrations: T,
): Effect.Effect<Schema.Schema.Type<T[keyof T]['schema']>, MigrationParseError | MigrationStepError>
```

**Parameters:**

- `oldData`: Old version config data
- `targetVersion`: Target version to migrate to
- `migrations`: Version migration map with schemas and migration functions

**Returns:**

Effect that succeeds with migrated data (type inferred as target version type)

**Example:**

```typescript
const result = await Effect.runPromise(runMigrationsTyped(oldData, '3.0.0', migrations))
// TypeScript infers result as v3.0.0 schema type
```

### validateMigrationChain

Validate migration chain completeness.

```typescript
validateMigrationChain<T extends MigrationMap>(
  migrations: T,
): Effect.Effect<void, MigrationStepError>
```

**Parameters:**

- `migrations`: Version migration map to validate

**Returns:**

Effect that succeeds if migration chain is valid, fails with MigrationStepError otherwise

**Validation Rules:**

1. First version must NOT have `migrateFrom` function
2. All subsequent versions must have `migrateFrom` function

**Example:**

```typescript
const result = await Effect.runPromise(Effect.either(validateMigrationChain(migrations)))
if (result._tag === 'Left') {
  console.error('Invalid migration chain:', result.left.message)
}
```

## Architecture

### Module Structure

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

### Storage Backends

**FileSystemStorage**

- 文件系统持久化存储
- 支持原子写入操作
- 自动处理目录创建
- 支持文件监听
- 跨平台路径处理

**MemoryStorage**

- 内存存储实现
- 无 I/O 操作，高性能
- 适用于测试和临时场景
- 支持初始配置注入

### Core Design Patterns

**Ref-Based State Management**

- 使用 Effect 的 `Ref` 进行线程安全的状态管理
- 单一数据源原则确保配置一致性
- 原子更新操作避免竞态条件

**PubSub Event System**

- 基于 Effect `PubSub` 的事件发布/订阅模型
- 支持 `bounded` 和 `sliding` 两种队列策略
- 高效的事件分发机制
- 自动清理过期事件

**Debounced Auto-Save**

- 防抖机制减少频繁文件 I/O
- 可配置的防抖延迟
- 使用 `Fiber` 管理定时器生命周期
- 取消机制避免保存过时数据

### Key Features

**Atomic File Writes**

- 使用临时文件 + 重命名模式确保写入原子性
- 进程崩溃时不会损坏配置文件
- 自动清理临时文件

**Comprehensive Event System**

- `reload()` 方法通知所有监听器配置已重新加载
- `clear()` 方法通知所有监听器配置已清除
- `onChange()` 和 `onAnyChange()` 支持所有配置变更事件
- `onChangeStream()` 和 `onAnyChangeStream()` 提供流式 API
- 可配置的事件队列容量和策略

**Enhanced File Watching**

- 处理所有文件系统事件：Create（创建）、Update（更新）、Remove（删除）
- 防抖机制避免频繁触发
- 自动重新加载配置文件
- 文件删除时保持内存状态

**Stream Type Safety**

- `onChangeStream()` 返回包含 `Scope.Scope` 依赖的 Stream
- `onAnyChangeStream()` 返回包含 `Scope.Scope` 依赖的 Stream
- 确保资源正确清理
- 支持 Effect 的 Stream 组合操作

**Pluggable Storage Layer**

- 通过 `StorageTag` 支持自定义存储后端
- 统一的存储接口抽象
- 轻松扩展到云存储、数据库等

### Error Handling

**Tagged Error Types**

所有错误使用 `Data.TaggedError` 创建,支持类型安全的错误处理:

- **File Errors**: `FileNotFoundError`, `PermissionDeniedError`, `FileReadError`, `FileWriteError`, `FileWatchError`
- **Validation Errors**: `DataValidationError`, `TypeValidationError`, `RequiredFieldError`, `ConfigValidationErrors`
- **Serialization Errors**: `JsonParseError`, `JsonSerializeError`, `DeserializeError`, `SerializeError`
- **Encryption Errors**: `EncryptionKeyError`, `EncryptionFormatError`, `EncryptionOperationError`
- **Migration Errors**: `MigrationParseError`, `MigrationStepError`

## Tech Stack

- **Effect**: Functional programming framework
- **@effect/platform-node**: Node.js platform services
- **@effect/schema**: Schema validation
- **TypeScript**: Type safety with strict mode
- **Bun**: High-performance runtime and package manager
- **oxlint**: Fast code linting
- **prettier**: Code formatting

## Notes

1. **Dependency Requirements**: When using `makeConfigService`, provide `StorageTag` and `Scope`; if you use `FileSystemStorageLive`, also provide `FileSystem` and `Path`
2. **Default Path**: Config is stored in `~/.config/config.json` by default
3. **File Watching**: Requires `watch: true` in options to enable. Handles Create/Update/Remove events with automatic config reloading
4. **Atomic Writes**: Config files use atomic writes (temp file + rename) to prevent corruption on process crashes
5. **Event System**: `reload()` and `clear()` methods notify all registered listeners of configuration changes
6. **Thread Safety**: All config operations use Effect's Ref-based state management for thread safety
7. **Error Handling**: File operations return typed `ConfigError`, use `Effect.catchTag` for specific error handling
8. **Default Values**: Applied only when config file doesn't exist
9. **Flat Structure**: Config uses flat key naming, dot (`.`) is treated as a regular character
10. **Scope Management**: Stream operations (`onChangeStream`, `onAnyChangeStream`) require proper `Scope` management for resource cleanup
11. **Event Queue**: Configure `eventQueueCapacity` and `useSlidingEvents` based on your application's change frequency
12. **Debouncing**: Use `debounceMs` to reduce file I/O operations for high-frequency config changes
13. **Storage Backends**: Choose between `FileSystemStorage` for persistence or `MemoryStorage` for testing
14. **Custom Serialization**: Provide custom `serialize`/`deserialize` for non-JSON formats or pretty-printing
15. **Encryption**: Field-level encryption uses Schema annotations, full-file encryption uses `encryptionKey` option
16. **Migrations**:
    - Use `migrations` object with `MigrationFunction` for basic migrations (legacy)
    - Use `runMigrationsTyped` with `MigrationMap` for type-safe migrations with Schema validation
    - Type-safe migrations provide compile-time type checking and automatic Schema validation

## License

MIT

## Contributing

Contributions are welcome! Please ensure:

- All tests pass
- Code follows the project's style guidelines
- Changes include appropriate type definitions
