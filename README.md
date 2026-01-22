# effect-config

[![npm version](https://badge.fury.io/js/effect-config.svg)](https://www.npmjs.com/package/effect-config) [![npm downloads](https://img.shields.io/npm/dm/effect-config)](https://www.npmjs.com/package/effect-config) [![License](https://img.shields.io/npm/l/effect-config)](LICENSE) [![Build Status](https://github.com/abramdev/effect-config/workflows/CI/badge.svg)](https://github.com/abramdev/effect-config/actions) [![Coverage](https://img.shields.io/badge/coverage-88.54%25-success)](https://github.com/abramdev/effect-config/actions) [![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue)](https://www.typescriptlang.org/) [![Effect](https://img.shields.io/badge/Effect-3.19-7B64ED)](https://github.com/Effect-TS/effect) [![node-current](https://img.shields.io/node/v/effect-config)](https://nodejs.org/)

🌐 [English](./README.md) | [中文](./README-zh-CN.md)

> **⚠️ Beta Warning: This project is currently in beta and is not recommended for production use.**

A configuration management library based on Effect JS, providing type-safe configuration persistence for Node.js, browsers, and edge environments.

## Platform Support

`effect-config` works seamlessly across multiple platforms with appropriate storage backends:

| Platform    | Storage Backends                            | Usage                                |
| ----------- | ------------------------------------------- | ------------------------------------ |
| **Node.js** | FileSystemStorage, MemoryStorage            | Default for server-side applications |
| **Browser** | LocalStorage, SessionStorage, MemoryStorage | For web applications                 |
| **Edge**    | MemoryStorage, Custom Storage               | For serverless/edge functions        |

The `makeConfigService` function automatically selects the appropriate storage based on your environment.

## Features

- 🛡️ **Type Safety**: Full TypeScript type support with generic constraints
- 🧩 **Effect Pattern**: Functional programming based on Effect system
- 🧪 **Schema Validation**: Config validation using `@effect/schema`
- 🧾 **Default Values**: Support for config default values
- 💾 **Auto Persistence**: Config modifications automatically saved to file
- 🧱 **Atomic Writes**: Safe file writes to prevent corruption on process crashes
- 👀 **File Watching**: Support for watching file changes (Create/Update/Remove events)
- 📣 **Event System**: Comprehensive change notification with PubSub-based event queue
- 🌊 **Stream API**: Real-time change streams with proper Scope management
- 📦 **Event Queue**: Configurable event queue capacity with bounded/sliding strategies
- ⏱️ **Debounced Save**: Debounced auto-save to reduce file I/O operations
- 🌍 **Cross-Platform**: Automatic handling of config directories across different OS
- 🚀 **Zero Config**: Works out of box, no additional configuration needed
- 🧱 **Modular Architecture**: Pluggable storage backends (FileSystem, Memory)
- 🔐 **Encryption**: Full-file and field-level encryption support with AES-256-GCM
- 🧭 **Config Migrations**: Version-based config migrations with validation
- 🧰 **Custom Serialization**: Support for custom serialize/deserialize functions
- 🧠 **State Management**: Ref-based state management for thread-safe operations

## Installation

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

## Usage

### Quick Start (Node.js)

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({})
  yield* config.set('theme', 'dark')
})

Effect.runPromise(program)
```

### Quick Start (Browser)

```typescript
import { makeConfigService, LocalStorageLive } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    configName: 'myapp',
  })
  yield* config.set('theme', 'dark')
})

Effect.runPromise(Effect.provide(program, LocalStorageLive()))
```

## Usage

### Configuration Options

Basic configuration options for `makeConfigService`:

**Path Configuration:**

- `path`: Config file path (default: `~/.config/config.json`). Supports `~` expansion for home directory
- `configName`: Config file name without extension (default: `"config"`). Used with `projectName` to generate default path
- `projectName`: Project name for config directory (default: derived from package.json). Creates `~/.config/<projectName>/` directory
- `cwd`: Current working directory for config path resolution. Used when `path` is relative
- `fileExtension`: File extension without dot (default: `"json"`). e.g., `json`, `yaml`, `toml`

**Basic Configuration:**

- `defaults`: Default config values (applied when config file doesn't exist)
- `autoSave`: Enable auto-save after config modifications (default: `true`). Set to `false` and manually call `save()` when needed
- `debounceMs`: Auto-save debounce in milliseconds (default: `0`). Higher values reduce file I/O for frequent changes
- `fsync`: Sync file changes to disk immediately (default: `true`). Safe atomic writes are enabled by default
- `enableMigration`: Enable/disable automatic migration execution (default: `true`)

**Watch & Events:**

- `watch`: Enable file watching for external changes (Create/Update/Remove events). Auto-reloads config when file changes (default: `false`)
- `eventQueueCapacity`: Event queue capacity (default: `1000`). Maximum number of pending change events in queue
- `useSlidingEvents`: Use sliding queue strategy (default: `false`). When `true`, drops oldest events on full queue; when `false`, rejects new events

### Basic Usage

**Use Case:** Quick setup for a simple CLI tool or small application that needs basic configuration persistence.

Create a config service using default config path (`~/.config/config.json`):

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({})
  yield* config.set('theme', 'dark')
})
```

This is perfect for:

- CLI tools that need to remember user preferences
- Small utilities that require minimal configuration
- Prototypes and quick experiments
- Testing and development environments

### With Options

**Use Case:** A production application that needs robust configuration management with sensible defaults, external change detection, and optimized I/O operations.

Enable file watching (Create/Update/Remove events) and auto-save with debounce:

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
    debounceMs: 1000, // 1 second debounce
    autoSave: true,
  })
  yield* config.set('name', 'myapp')
})
```

This is ideal for:

- Desktop applications that need to sync with external config changes
- Applications where users might manually edit config files
- Scenarios requiring reduced file I/O for better performance
- Production environments with configuration synchronization needs

You can also use `cwd` option to specify working directory for relative paths:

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

This approach is useful for:

- Docker/containerized environments with specific mount points
- Testing scenarios with isolated config directories
- Applications that need relative path support
- Multi-instance deployments with separate config folders

### Config Composer

**Use Case:** Complex applications requiring layered configuration management, such as default settings vs user preferences, or system-wide vs per-user configurations.

Compose multiple config services with merge priority and write routing. Disabled layers are ignored for reads, writes, merges, events, save, and reload. Change events emit merged values only, and `event.config` includes only the changed key. Use `inspect(layerName, key)` when you need layer-level values.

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

  // Merged read (later layers override earlier layers)
  const theme = yield* composer.get('theme')

  // Explicit write to target layer
  yield* composer.set('theme', 'dim', { targetLayerName: 'user' })
})
```

This pattern is perfect for:

- Applications with system defaults and user overrides
- Multi-tenant systems with shared and per-user configurations
- Plugins or extensions that extend base configuration
- Environment-specific configs (dev/staging/production)
- Hierarchical permission systems (read-only defaults + writable user settings)

**Composer Options:**

- `layers`: Config layers ordered by merge priority (later layers override earlier layers). Each layer has a `name`, optional `policy` (e.g., `{ readOnly: true }`), and `service`. Disabled layers are ignored for all operations
- `defaultWriteLayer`: Default target layer for writes. If not specified, writes must include `targetLayerName` option. Layer names must match a layer in `layers` array

### Encryption

**Use Case:** Applications storing sensitive data like API keys, tokens, passwords, or credentials that must be protected at rest.

Encrypt config file or specific fields using AES-256-GCM.

**Full-File Encryption:**

Encrypt entire config file:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    encryptionKey: 'my-secret-key-123456', // Or Uint8Array of 32 bytes
  })
  yield* config.set('apiKey', 'secret-api-key')
})
```

Best for:

- Applications where all configuration data must be encrypted
- Storing highly sensitive information like OAuth tokens
- Environments requiring maximum security at the cost of readability
- Backup or export scenarios where all data must be protected

**Field-Level Encryption:**

Encrypt only specific fields using Schema annotations:

This hybrid approach is ideal for:

- Applications with mixed sensitivity levels (public config + private keys)
- Debugging scenarios where non-sensitive fields should be readable
- Shared configuration files where some data needs protection
- Maintaining config file readability while securing credentials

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
    description: 'API access key',
  }), // This field will be encrypted
  database: Schema.Struct({
    host: Schema.String,
    port: Schema.Number,
    password: Schema.String.annotations({
      [SENSITIVE_FIELD]: true,
    }), // Nested sensitive field
  }),
})

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    schema: AppSchema,
    encryptionKey: 'my-secret-key-123456',
  })

  // Non-sensitive fields remain in plaintext
  yield* config.set('theme', 'dark')

  // Sensitive fields are automatically encrypted on save
  yield* config.set('apiKey', 'secret-api-key')
})
```

**Encryption Options:**

- `encryptionKey`: Encryption key wrapped with `Redacted.Redacted` type to prevent accidental leakage to logs. Use `Redacted.make()` to create from a string, or read from `Config.redacted()`
- `schema`: Effect Schema for validation. Required for field-level encryption when using `SENSITIVE_FIELD` annotations

**File Format** (with field-level encryption):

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

Each encrypted field is a Base64-encoded JSON string containing:

- `i`: IV (initialization vector) as hex string
- `a`: authTag (authentication tag) as hex string
- `d`: encrypted data as hex string
- `t`: data type (string/number/boolean/null)
- `s`: salt as hex string (optional)

The `_signature` and `_signatureSalt` fields provide HMAC-based integrity verification.

**Key Features:**

- Automatic field-level encryption based on Schema annotations
- Non-sensitive fields remain readable in plaintext
- Backward compatible with full-file encryption (if no fields marked as sensitive)
- Supports nested sensitive fields (e.g., `database.password`)
- Each encrypted field uses its own salt for enhanced security

### Schema Validation

**Use Case:** Applications requiring strict type safety and runtime validation, especially in production environments where configuration errors must be caught early.

Validate config structure using Effect Schema:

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
  // Will be validated against schema
})
```

This is essential for:

- Production applications with strict type requirements
- Preventing configuration errors at runtime
- Enforcing data contracts and constraints
- APIs that expose configuration to external users
- Complex applications with nested config structures

**Schema Option:**

- `schema`: Effect Schema for validation. Validates config on load and after modifications

### Config Migrations

**Use Case:** Long-lived applications that evolve over time, requiring configuration structure updates while preserving existing user data.

Use type-safe config migrations with Schema validation:

```typescript
import { makeConfigService } from 'effect-config'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'
import { runMigrationsTyped, type MigrationMap } from 'effect-config'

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

This is critical for:

- Applications with multiple releases and evolving schemas
- Maintaining backward compatibility with existing user configs
- Preventing data loss during upgrades
- Ensuring type safety across different config versions
- Production rollbacks and version management

**Migration Options:**

- `configVersion`: Current config version for migrations. Used to apply migrations when loading older config files
- `migrations`: Versioned migration map with schemas and migration functions. Maps version strings to migration objects

**Migration Rules:**

- Versions must be defined in order (e.g., '1.0.0', '2.0.0', '3.0.0')
- Migration chain automatically executes all intermediate versions
- Initial version doesn't need `migrateFrom` function
- All subsequent versions must have `migrateFrom` function
- Each migration step validates input data against previous version schema
- Final result is validated against target version schema

### With File Watching

**Use Case:** Applications running in environments where configuration might be changed by external tools, scripts, or manual editing.

Enable automatic reloading when file changes externally (Create/Update/Remove events):

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    watch: true,
  })
  // When file is created/updated/removed externally, config is auto-reloaded
})
```

Perfect for:

- Development environments where configs are edited manually
- CI/CD pipelines that inject configuration
- Systems with external config management tools
- Applications sharing configs with other processes
- Hot-reload scenarios without restarting the app

### Event System

**Use Case:** High-performance applications requiring efficient event handling for configuration changes, especially when changes occur frequently.

Configure event queue capacity and strategy for high-frequency config changes:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    eventQueueCapacity: 2000, // Increased capacity for high-frequency changes
    useSlidingEvents: true, // Use sliding strategy to drop old events when full
    debounceMs: 500, // Debounce save to reduce I/O
  })
})
```

This is ideal for:

- Real-time applications with frequent config updates
- Dashboard or monitoring tools
- Multi-user collaborative environments
- Preventing event queue overflow in busy systems
- Optimizing memory usage for long-running applications

**Event Queue Strategies:**

- `bounded` (default): Queue rejects events when full
- `sliding`: Drops oldest event when new event arrives on full queue

### With Custom Serialization

**Use Case:** Applications requiring non-standard config formats like YAML, TOML, or custom DSLs, or when pretty-printing is needed for readability.

Provide custom serialize/deserialize functions for non-JSON formats:

```typescript
import { makeConfigService } from 'effect-config'
import * as Effect from 'effect/Effect'

const program = Effect.gen(function* () {
  const config = yield* makeConfigService({
    serialize: (data) => Effect.succeed(JSON.stringify(data, null, 2)), // Pretty-print JSON
    deserialize: (data) =>
      Effect.try({
        try: () => JSON.parse(data),
        catch: (error) => new Error(`Failed to parse config: ${String(error)}`),
      }),
  })
})
```

Suitable for:

- Supporting multiple config formats (YAML, TOML, INI)
- Custom serialization requirements (compression, encoding)
- Pretty-printing for human-readable configs
- Integration with legacy config systems
- Special formats for edge cases or domain-specific needs

**Serialization Options:**

- `serialize`: Custom serialization function converting config object to string (default: `JSON.stringify`). Use for pretty-printing or non-JSON formats
- `deserialize`: Custom deserialization function parsing string to config object (default: `JSON.parse`). Must return an Effect

### Advanced Usage

**Use Case:** Complex architectures requiring flexible storage backends, dependency injection, or custom persistence strategies.

**Using Storage Abstraction Layer:**

Use pluggable storage backends for flexible configuration persistence:

```typescript
import { StorageTag, FileSystemStorageLive, MemoryStorageLive } from 'effect-config'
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

**Custom Storage Interface:**

Use pluggable storage backends via Layer factories:

```typescript
import {
  makeConfigService,
  FileSystemStorageLive,
  MemoryStorageLive,
  LocalStorageLive,
  SessionStorageLive,
} from 'effect-config'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

// Use file system storage with custom path
const fileStorageLayer = FileSystemStorageLive<AppConfig>({
  cwd: '/path/to/config',
  configName: 'app',
  fileExtension: 'json',
})

const program = Effect.gen(function* () {
  const config = yield* makeConfigService<AppConfig>({})
  return config
})

Effect.runPromise(program.pipe(Effect.provide(fileStorageLayer)))

// Or use in-memory storage (for testing)
const memoryStorageLayer = MemoryStorageLive<AppConfig>({
  theme: 'light',
  language: 'en',
})

Effect.runPromise(program.pipe(Effect.provide(memoryStorageLayer)))

// Or use browser localStorage
const localStorageLayer = LocalStorageLive<AppConfig>({
  configName: 'myapp',
})

Effect.runPromise(program.pipe(Effect.provide(localStorageLayer)))

// Or use browser sessionStorage
const sessionStorageLayer = SessionStorageLive<AppConfig>({
  configName: 'myapp',
})

Effect.runPromise(program.pipe(Effect.provide(sessionStorageLayer)))
```

## API

### makeConfigService

Create a config service instance.

```typescript
makeConfigService<T extends Record<string, unknown>>(
  options?: ConfigOptions<T>,
): Effect.Effect<Config<T>, ConfigError, StorageTag | Scope>
```

See [Configuration Options](#configuration-options) for available options.

**Example:**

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

const program = Effect.gen(function* () {
  const value = yield* config.get('theme')
  if (Option.isSome(value)) {
    console.log(value.value)
  }
})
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
const program1 = Effect.gen(function* () {
  yield* config.set('theme', 'dark')
})

// Batch setting
const program2 = Effect.gen(function* () {
  yield* config.set({
    'app.theme.color': 'blue',
    'database.port': 5432,
  })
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
const program = Effect.gen(function* () {
  yield* config.delete('theme')
})
```

**Parameters:**

- `key`: Config key to delete

**Returns:**

Effect that completes when the key is deleted

### clear

Clear all config and restore to defaults. Notifies all registered listeners.

```typescript
const program = Effect.gen(function* () {
  yield* config.clear()
})
```

**Returns:**

Effect that completes when all config is cleared and all listeners are notified

### has

Check if a config key exists.

```typescript
const program = Effect.gen(function* () {
  const exists = yield* config.has('theme')
  // exists === true
})
```

**Parameters:**

- `key`: Config key to check

**Returns:**

Effect containing a boolean indicating if the key exists

### save

Manually save config to file (usually not needed as auto-save is enabled).

```typescript
const program = Effect.gen(function* () {
  yield* config.save()
})
```

**Returns:**

Effect that completes when config is saved to file

### reload

Reload config from file and notify all registered listeners.

```typescript
const program = Effect.gen(function* () {
  yield* config.reload()
})
```

**Returns:**

Effect that completes when config is reloaded from file and all listeners are notified

### onChange

Listen to changes for a specific key.

```typescript
const program = Effect.gen(function* () {
  const unsubscribe = yield* config.onChange('theme', (newValue, oldValue) => {
    console.log(`Theme changed from ${oldValue} to ${newValue}`)
  })
  // Call unsubscribe when done
  unsubscribe()
})
```

**Parameters:**

- `key`: Config key to watch
- `callback`: Callback function `(newValue, oldValue) => void`

**Returns:**

Effect that returns an `Unsubscribe` function to stop listening

### onAnyChange

Listen to all config changes.

```typescript
const program = Effect.gen(function* () {
  const unsubscribeEffect = yield* config.onAnyChange((event) => {
    console.log(`Key ${event.key} changed from ${event.oldValue} to ${event.newValue}`)
  })
  // Run the unsubscribe effect when done
  yield* unsubscribeEffect
})
```

**Parameters:**

- `callback`: Callback function `(event: ConfigChangeEvent<T>) => void`

**Returns:**

Effect that returns an `Effect.Effect<void>` to unsubscribe from listening

### onChangeStream

Get a stream of change events for a specific key using Effect Streams.

```typescript
const stream = config.onChangeStream('theme')

const program = Effect.gen(function* () {
  yield* Stream.runForEach(stream, (event) => {
    console.log('Theme changed:', event)
  })
})
```

### onAnyChangeStream

Get a stream of all config change events using Effect Streams.

```typescript
const stream = config.onAnyChangeStream()

const program = Effect.gen(function* () {
  yield* Stream.runForEach(stream, (event) => {
    console.log('Config changed:', event)
  })
})
```

## Exported Functions

```typescript
export {
  // Core functions
  makeConfigService,
  ConfigTag,
  ConfigLive,
  ConfigLayer,
  makeConfigComposerService,
  ConfigComposerTag,
  ConfigComposerLive,
  ConfigComposerLayer,

  // Storage backends (Layer factories)
  FileSystemStorageLive,
  MemoryStorageLive,
  makeBrowserStorage,
  LocalStorageLive,
  SessionStorageLive,
  StorageTag,

  // Storage type
  Storage,

  // File operations
  getConfigPath,
  loadConfigFromFile,
  saveConfigToFile,
  writeFileAtomic,
  writeFileAtomicWithDedup,
  isFlatValue,
  type WriteFileAtomicOptions,

  // Encryption (full-file)
  deriveKey,
  deriveKeyFromRedacted,
  encrypt,
  decrypt,

  // Encryption mode detection
  detectEncryptionMode,
  addVersionToData,
  createFullEncryptionContainer,
  createFieldEncryptionContainer,
  type EncryptionMode,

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
  type VersionMigration,
  type MigrationMap,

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

  // JSON utilities
  jsonParse,
  jsonSerialize,
  parseJsonString,
  parseJsonObject,

  // Config validation
  validateConfigForSave,
  decodeConfigAfterLoad,

  // Migration pipeline
  configMigrationPipeline,

  // Types
  Config,
  ConfigService,
  ConfigOptions,
  ConfigLayerEntry,
  ConfigLayerPolicy,
  ConfigComposerChangeEvent,
  ConfigComposerInspectResult,
  ConfigComposerOptions,
  ConfigComposerService,
  ConfigComposerWriteOptions,
  FlatConfigValue,
  OnDidChangeCallback,
  OnDidAnyChangeCallback,
  OnDidComposerChangeCallback,
  Unsubscribe,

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
  ComposerError,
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

## 💰 Sponsor

[![GitHub Sponsors](https://img.shields.io/github/sponsors/abramdev)](https://github.com/sponsors/abramdev)

If you find this project useful, consider [sponsoring its development](https://github.com/sponsors/abramdev).

Your support helps keep this project maintained and updated. Thank you! 🙏

## License

MIT

## Examples

Check out the [`example`](./example/) directory for comprehensive usage examples:

- [Basic Usage](./example/basic/01-simple-usage.ts) - Simple config setup
- [With Options](./example/basic/02-with-options.ts) - Advanced configuration
- [Events](./example/basic/03-events.ts) - Change notifications
- [Streams](./example/basic/04-streams.ts) - Real-time streams
- [Batch Operations](./example/basic/05-batch-operations.ts) - Batch updates
- [Schema Validation](./example/advanced/01-schema-validation.ts) - Type-safe validation
- [Migrations](./example/advanced/02-migrations.ts) - Version management
- [Encryption](./example/advanced/03-encryption.ts) - Data security
- [Composer](./example/advanced/04-composer.ts) - Layered config
- [Custom Serialization](./example/advanced/05-custom-serialization.ts) - Custom formats
- [Storage Abstraction](./example/advanced/06-storage-abstraction.ts) - Storage backends

**Run examples:**

```bash
cd example
bun install
bun run
```

## Contributing

Contributions are welcome! Please ensure:

- All tests pass (`bun test`)
- Code passes linting (`bun run lint`)
- Code passes type checking (`bun run typecheck`)
- Code follows the project's style guidelines (see [AGENTS.md](./AGENTS.md))
- Changes include appropriate type definitions
- New features include tests
- Documentation is updated for API changes

**Development commands:**

```bash
bun run dev              # Watch mode
bun test                 # Run all tests
bun test --coverage      # With coverage
bun run lint             # Lint check
bun run lint:fix         # Auto-fix
bun run fmt              # Format code
bun run typecheck        # Type check
```
