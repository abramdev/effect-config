# electron-effect-config

A configuration management library based on Effect JS, providing type-safe configuration persistence for Node.js and Electron applications.

## Features

- ✅ **Type Safety**: Full TypeScript type support
- ✅ **Effect Pattern**: Functional programming based on Effect system
- ✅ **Schema Validation**: Config validation using `@effect/schema`
- ✅ **Default Values**: Support for config default values
- ✅ **Auto Persistence**: Config modifications automatically saved to file
- ✅ **Atomic Writes**: Safe file writes to prevent corruption on process crashes
- ✅ **File Watching**: Support for watching file changes (Create/Update/Remove events)
- ✅ **Event System**: Comprehensive change notification for all config operations
- ✅ **Stream API**: Real-time change streams with proper Scope management
- ✅ **Cross-Platform**: Automatic handling of config directories across different OS
- ✅ **Zero Config**: Works out of the box, no additional configuration needed
- ✅ **Modular Architecture**: Storage backends, crypto, migrations as separate modules

## Installation

```bash
bun add electron-effect-config
```

## Development

```bash
bun run dev
```

## Usage

### Basic Usage

Create a config service using default config path (`~/.config/config.json`):

```typescript
import { makeConfig } from 'electron-effect-config'

const config = yield * makeConfig({})

yield * config.set('theme', 'dark')
```

### Custom Path

Use a custom config file path:

```typescript
import { makeConfig } from 'electron-effect-config'

const config =
  yield *
  makeConfig({
    path: '~/.config/myapp/config.json',
  })

yield * config.set('theme', 'dark')
```

### With Defaults

Provide default values for config:

```typescript
import { makeConfig } from 'electron-effect-config'

const config =
  yield *
  makeConfig({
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
import { makeConfig } from 'electron-effect-config'

const config =
  yield *
  makeConfig({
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
import { makeConfig } from 'electron-effect-config'

const config =
  yield *
  makeConfig({
    encryptionKey: 'my-secret-key-123456', // Or Uint8Array of 32 bytes
  })

yield * config.set('apiKey', 'secret-api-key')
```

### With Schema Validation

Validate config structure using Effect Schema:

```typescript
import { makeConfig } from 'electron-effect-config'
import { Schema } from '@effect/schema'

const AppSchema = Schema.Struct({
  name: Schema.String,
  count: Schema.Number,
  theme: Schema.Literal('light', 'dark'),
})

const config =
  yield *
  makeConfig({
    schema: AppSchema,
  })

yield * config.set('name', 'test')
// Will be validated against schema
```

### With File Watching

Enable automatic reloading when file changes externally (Create/Update/Remove events):

```typescript
import { makeConfig } from 'electron-effect-config'

const config =
  yield *
  makeConfig({
    watch: true,
  })

// When file is created/updated/removed externally, config is auto-reloaded
```

### Electron Integration

Use with Electron's app.getPath for config directory:

```typescript
import { app } from 'electron'
import { ConfigLayer } from 'electron-effect-config'

const configLayer = ConfigLayer({
  path: app.getPath('userData'),
})

const config = yield * ConfigTag
```

### Storage Interface

Use custom storage implementation (FileSystemStorage or MemoryStorage):

```typescript
import { makeConfig, FileSystemStorage, MemoryStorage } from 'electron-effect-config'

const fs = yield * FileSystem.FileSystem
const path = yield * Path.Path

const storage = new FileSystemStorage<AppConfig>({
  configPath: '/path/to/config.json',
  fs,
  path,
})

const config =
  yield *
  makeConfig({
    storage,
  })

// Or use in-memory storage
const memoryStorage = new MemoryStorage<AppConfig>()

const config2 =
  yield *
  makeConfig({
    storage: memoryStorage,
  })
```

## API

### makeConfig

Create a config service instance.

```typescript
makeConfig<T extends Record<string, unknown>>(
  options?: ConfigOptions<T>,
): Effect.Effect<Config<T>, ConfigError, FileSystem | Path | Scope>
```

**Parameters:**

- `options` (optional): Configuration options
  - `defaults`: Default config values
  - `path`: Config file path (default: `~/.config/config.json`)
  - `configName`: Config file name (default: `"config"`)
  - `fileExtension`: File extension (default: `"json"`)
  - `schema`: Schema for validation
  - `encryptionKey`: Encryption key
  - `watch`: Enable file watching (default: `false`)
  - `debounceMs`: Auto-save debounce in ms (default: `0`)
  - `autoSave`: Enable auto-save (default: `true`)
  - `migrations`: Config migration functions
  - `serialize`: Custom serialization function
  - `deserialize`: Custom deserialization function

**Returns:**

Effect that succeeds with a `Config<T>` instance

**Example:**

```typescript
const config =
  yield *
  makeConfig({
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
    key: string,
    value: FlatConfigValue,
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
  readonly setMultiple: (
    items: Record<string, FlatConfigValue>,
  ) => Effect.Effect<void, ConfigError, FileSystem | Path | Scope>
  readonly deleteMultiple: (
    keys: string[],
  ) => Effect.Effect<void, ConfigError, FileSystem | Path | Scope>
  readonly onChangeStream: (key: string) => Stream.Stream<ConfigChangeEvent<T>, never, Scope>
  readonly onAnyChangeStream: () => Stream.Stream<ConfigChangeEvent<T>, never, Scope>
  readonly getGroup: (
    prefix: string,
  ) => Effect.Effect<Record<string, FlatConfigValue>, never, never>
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

Set config value by key.

```typescript
yield * config.set('theme', 'dark')
```

**Parameters:**

- `key`: Config key using flat naming convention
- `value`: Config value (must be basic type, `null`, or array)

**Returns:**

Effect that completes when the value is set and saved to file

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

### setMultiple

Set multiple config values at once.

```typescript
yield *
  config.setMultiple({
    'app.theme.color': 'blue',
    'database.port': 5432,
  })
```

**Parameters:**

- `items`: Record of key-value pairs

**Returns:**

Effect that completes when all values are set and saved

### deleteMultiple

Delete multiple config keys at once.

```typescript
yield * config.deleteMultiple(['app.theme.color', 'database.port'])
```

**Parameters:**

- `keys`: Array of config keys to delete

**Returns:**

Effect that completes when all keys are deleted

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

### getGroup

Get all config values with a given prefix.

```typescript
const appConfig = yield * config.getGroup('app')

// Returns: {
//   theme: 'dark',
//   color: 'blue',
//   version: '1.0.0',
// }
```

**Parameters:**

- `prefix`: Config key prefix (e.g., `"app"`, `"database"`)

**Returns:**

Effect containing a record of all config values with the prefix

## Architecture

### Module Structure

```
src/
├── crypto.ts           # 加密/解密功能 (AES-256-GCM)
├── file.ts             # 文件操作和原子写入
├── migration.ts        # 配置迁移功能
├── storage/            # 存储后端抽象
│   ├── index.ts        # 存储接口定义
│   ├── file.ts         # FileSystemStorage 实现
│   └── memory.ts       # MemoryStorage 实现
├── types.ts            # 类型定义
├── service.ts          # 配置服务核心逻辑
└── index.ts            # 公共 API 导出
```

### Storage Backends

**FileSystemStorage**

- 文件系统持久化存储
- 支持原子写入操作
- 自动处理目录创建
- 支持文件监听

**MemoryStorage**

- 内存存储实现
- 无 I/O 操作，高性能
- 适用于测试和临时场景

### Key Features

**Atomic File Writes**

- 使用临时文件 + 重命名模式确保写入原子性
- 进程崩溃时不会损坏配置文件
- 自动清理临时文件

**Comprehensive Event System**

- `reload()` 方法通知所有监听器配置已重新加载
- `clear()` 方法通知所有监听器配置已清除
- `onChange()` 和 `onAnyChange()` 支持所有配置变更事件

**Enhanced File Watching**

- 处理所有文件系统事件：Create（创建）、Update（更新）、Remove（删除）
- 防抖机制避免频繁触发
- 自动重新加载配置文件

**Stream Type Safety**

- `onChangeStream()` 返回包含 `Scope.Scope` 依赖的 Stream
- `onAnyChangeStream()` 返回包含 `Scope.Scope` 依赖的 Stream
- 确保资源正确清理

## Tech Stack

- **Effect**: Functional programming framework
- **@effect/platform-node**: Node.js platform services
- **@effect/schema**: Schema validation
- **TypeScript**: Type safety with strict mode
- **Bun**: High-performance runtime and package manager
- **oxlint**: Fast code linting
- **prettier**: Code formatting

## Notes

1. **Dependency Requirements**: When using `makeConfig`, you need to provide `FileSystem`, `Path`, and `Scope` layers from `@effect/platform-node` and `@effect/schema`
2. **Default Path**: Config is stored in `~/.config/config.json` by default
3. **File Watching**: Requires `watch: true` in options to enable. Handles Create/Update/Remove events with automatic config reloading
4. **Atomic Writes**: Config files use atomic writes (temp file + rename) to prevent corruption on process crashes
5. **Event System**: `reload()` and `clear()` methods notify all registered listeners of configuration changes
6. **Thread Safety**: All config operations use Effect's thread-safe mechanisms
7. **Error Handling**: File operations return `ConfigError`, handle appropriately
8. **Default Values**: Applied only when config file doesn't exist
9. **Flat Structure**: Config uses flat key naming, dot (`.`) is treated as a regular character
10. **Scope Management**: Stream operations (`onChangeStream`, `onAnyChangeStream`) require proper `Scope` management for resource cleanup

## License

MIT

## Contributing

Contributions are welcome! Please ensure:

- All tests pass
- Code follows the project's style guidelines
- Changes include appropriate type definitions
