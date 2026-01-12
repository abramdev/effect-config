# electron-effect-config

A configuration management library based on Effect JS, providing type-safe configuration persistence for Node.js and Electron applications.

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
import { makeConfigService } from 'electron-effect-config'

const config = yield * makeConfigService({})

yield * config.set('theme', 'dark')
```

`makeConfigService` options (ConfigOptions):

- `defaults`: Default configuration values
- `path`: Config file path (defaults to `~/.config/config.json`)
- `configName`: Config file name (default `config`)
- `projectName`: Project name for config directory resolution
- `projectVersion`: Project version for migrations
- `cwd`: Working directory for resolving config path
- `fileExtension`: Config file extension (default `json`)
- `schema`: Effect Schema for validation
- `encryptionKey`: Encryption key (string or 32-byte `Uint8Array`)
- `watch`: Enable file watching
- `debounceMs`: Debounce interval for auto-save
- `autoSave`: Enable auto-save
- `eventQueueCapacity`: Event queue size
- `useSlidingEvents`: Use sliding queue strategy
- `configVersion`: Current config version
- `migrations`: Versioned migration map
- `serialize`: Custom serialize function
- `deserialize`: Custom deserialize function

`makeConfigComposerService` options (ConfigComposerOptions):

- `layers`: Config layers ordered by merge priority
- `defaultWriteLayer`: Default target layer for writes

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

### Config Composer (Optional Multi-Layer)

Compose multiple config services with merge priority and write routing. Disabled layers are ignored for reads, writes, merges, events, save, and reload. Change events emit merged values only, and `event.config` includes only the changed key. Use `inspect(layerName, key)` when you need layer-level values.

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

// Merged read (later layers override earlier layers)
const theme = yield * composer.get('theme')

// Explicit write to target layer
yield * composer.set('theme', 'dim', { targetLayerName: 'user' })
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

  // Error types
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

## Architecture

### Module Structure

```
src/
├── crypto.ts           # Encryption/decryption (AES-256-GCM)
├── file.ts             # File operations and atomic writes
├── migration.ts        # Config migrations
├── sensitive.ts        # Field-level encryption and sensitive fields
├── validation.ts       # Config validation logic
├── schema.ts           # Schema helpers
├── errors.ts           # Typed error definitions
├── types.ts            # Types and interfaces
├── storage/            # Storage backends
│   ├── index.ts        # Storage interface exports
│   ├── FileSystemStorage.ts  # FileSystemStorage implementation
│   └── MemoryStorage.ts     # MemoryStorage implementation
├── service.ts          # Config service core logic
└── index.ts            # Public API exports
```

### Storage Backends

**FileSystemStorage**

- File system persistence
- Supports atomic writes
- Automatically creates directories
- Supports file watching
- Cross-platform path handling

**MemoryStorage**

- In-memory storage implementation
- No I/O, high performance
- Suitable for tests and temporary scenarios
- Supports initial config injection

### Core Design Patterns

**Ref-Based State Management**

- Thread-safe state management with Effect `Ref`
- Single source of truth for consistency
- Atomic updates to avoid race conditions

**PubSub Event System**

- Effect `PubSub` based event publish/subscribe model
- Supports `bounded` and `sliding` queue strategies
- Efficient event distribution
- Automatic cleanup of stale events

**Debounced Auto-Save**

- Debouncing reduces frequent file I/O
- Configurable debounce delay
- Uses `Fiber` to manage timer lifecycle
- Cancellation avoids stale writes

### Key Features

**Atomic File Writes**

- Uses temp file + rename for atomic writes
- Prevents corruption on process crash
- Cleans up temp files automatically

**Comprehensive Event System**

- `reload()` notifies listeners of config reload
- `clear()` notifies listeners of config reset
- `onChange()` and `onAnyChange()` cover all config changes
- `onChangeStream()` and `onAnyChangeStream()` provide streaming APIs
- Configurable event queue capacity and strategy

**Enhanced File Watching**

- Handles file system events: Create, Update, Remove
- Debounced to avoid frequent triggers
- Automatically reloads config files
- Preserves in-memory state on file removal

**Stream Type Safety**

- `onChangeStream()` returns a Stream with `Scope.Scope` dependency
- `onAnyChangeStream()` returns a Stream with `Scope.Scope` dependency
- Ensures proper resource cleanup
- Supports Effect Stream composition

**Pluggable Storage Layer**

- Supports custom storage backends via `StorageTag`
- Unified storage interface abstraction
- Easy to extend to cloud storage or databases

### Error Handling

**Tagged Error Types**

All errors are created with `Data.TaggedError` for type-safe handling:

- **File Errors**: `FileNotFoundError`, `PermissionDeniedError`, `FileReadError`, `FileWriteError`, `FileWatchError`
- **Validation Errors**: `DataValidationError`, `TypeValidationError`, `RequiredFieldError`, `ConfigValidationErrors`
- **Serialization Errors**: `JsonParseError`, `JsonSerializeError`, `DeserializeError`, `SerializeError`
- **Encryption Errors**: `EncryptionKeyError`, `EncryptionFormatError`, `EncryptionOperationError`
- **Migration Errors**: `MigrationParseError`, `MigrationStepError`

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
