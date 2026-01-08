# electron-effect-config

A configuration management library based on Effect JS, providing type-safe configuration persistence for Node.js and Electron applications.

> **Note**: This project is currently under development and APIs may change.

## Features

- ✅ **Type Safety**: Full TypeScript type support
- ✅ **Effect Pattern**: Functional programming based on Effect system
- ✅ **Schema Validation**: Config validation using `@effect/schema`
- ✅ **Default Values**: Support for config default values
- ✅ **Auto Persistence**: Config modifications automatically saved to file
- ✅ **File Watching**: Support for watching file changes and auto-reloading
- ✅ **Cross-Platform**: Automatic handling of config directories across different OS
- ✅ **Zero Config**: Works out of the box, no additional configuration needed

## Installation

```bash
bun add electron-effect-config
```

## Quick Start

```typescript
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import { makeConfig } from 'electron-effect-config'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'

// Define config type
interface AppConfig {
  name: string
  count: number
  theme: 'light' | 'dark'
}

const program = Effect.gen(function* () {
  // Create config service
  const config = yield* makeConfig<AppConfig>({
    defaults: {
      name: 'default',
      count: 0,
      theme: 'light',
    },
  })

  // Read config
  const name = yield* config.get('name')
  console.log('Name:', name)

  // Modify config (auto-save to file)
  yield* config.set('name', 'electron-effect-config')
  yield* config.set('count', 10)

  // Check if key exists
  const hasName = yield* config.has('name')
  console.log('Has name:', hasName)

  // Delete key (auto-save to file)
  yield* config.delete('old-key')

  // Clear all config (restore to defaults, auto-save to file)
  yield* config.clear()
})

// Provide necessary dependencies
const liveLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

// Run program
Effect.runPromise(program.pipe(Effect.provide(liveLayer)))
```

## Using Effect Layer

For more complex applications, you can use the Effect Layer system to manage dependencies:

```typescript
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import { ConfigLayer, ConfigTag } from 'electron-effect-config'

interface AppConfig {
  windowWidth: number
  windowHeight: number
  theme: 'light' | 'dark'
}

// Create config Layer
const ConfigLive = ConfigLayer<AppConfig>({
  defaults: {
    windowWidth: 800,
    windowHeight: 600,
    theme: 'dark',
  },
  configName: 'app-settings',
})

const program = Effect.gen(function* () {
  const config = yield* ConfigTag

  const width = yield* config.get('windowWidth')
  console.log('Window width:', width)

  yield* config.set('theme', 'light')
})

// Run program with Layer
Effect.runPromise(program.pipe(Effect.provide(ConfigLive)))
```

## Configuration Options

```typescript
interface ConfigOptions<T> {
  /** Default config values */
  defaults?: Readonly<T>

  /** Schema for validating config */
  schema?: Schema.Schema<T>

  /** Config file name (default: "config") */
  configName?: string

  /** Project name */
  projectName?: string

  /** Project version */
  projectVersion?: string

  /** Config file directory (default: "~/.config/app") */
  cwd?: string

  /** File extension (default: "json") */
  fileExtension?: string

  /** Whether to watch file changes (default: false) */
  watch?: boolean

  /** Encryption key (not implemented yet) */
  encryptionKey?: string | Uint8Array

  /** Whether to clear invalid config files (not implemented yet) */
  clearInvalidConfig?: boolean
}
```

## API

### makeConfig

Create a config service instance.

```typescript
makeConfig<T>(options?: ConfigOptions<T>): Effect<Config<T>, PlatformError | ParseError, FileSystem | Path>
```

**Parameters**:

- `options`: Configuration options

**Returns**:

- Returns an Effect that succeeds with a `Config<T>` instance

**Example**:

```typescript
const config =
  yield *
  makeConfig<AppConfig>({
    defaults: { name: 'default' },
    configName: 'app-settings',
    watch: true,
  })
```

### Config

Configuration service interface.

#### get(key)

Get config value.

```typescript
config.get(key: string): Effect<Option<FlatConfigValue>>
```

**Parameters**:

- `key`: Config key, supports dot notation (e.g., "database.host")

**Returns**:

- Returns an `Option` containing the config value, or `None` if not exists

**Example**:

```typescript
const name = yield * config.get('name')
if (Option.isSome(name)) {
  console.log(name.value)
}
```

#### set(key, value)

Set config value (auto-save to file).

```typescript
config.set(key: string, value: FlatConfigValue): Effect<void, PlatformError | ParseError>
```

**Parameters**:

- `key`: Config key, supports dot notation
- `value`: Config value, must be basic type, null, or array

**Returns**:

- Returns an Effect of the set operation

**Example**:

```typescript
yield * config.set('name', 'new-name')
yield * config.set('count', 10)
yield * config.set('tags', ['tag1', 'tag2'])
```

#### delete(key)

Delete config key (auto-save to file).

```typescript
config.delete(key: string): Effect<void, PlatformError | ParseError>
```

**Parameters**:

- `key`: Config key, supports dot notation

**Returns**:

- Returns an Effect of the delete operation

**Example**:

```typescript
yield * config.delete('old-key')
```

#### clear()

Clear all config (restore to defaults, auto-save to file).

```typescript
config.clear(): Effect<void, PlatformError | ParseError>
```

**Returns**:

- Returns an Effect of the clear operation

**Example**:

```typescript
yield * config.clear()
```

#### has(key)

Check if config key exists.

```typescript
config.has(key: string): Effect<boolean>
```

**Parameters**:

- `key`: Config key, supports dot notation

**Returns**:

- Returns a boolean indicating if key exists

**Example**:

```typescript
const exists = yield * config.has('name')
if (exists) {
  console.log('Key exists')
}
```

#### save()

Manually save config to file (usually not needed since it saves automatically on modification).

```typescript
config.save(): Effect<void, PlatformError | ParseError>
```

**Returns**:

- Returns an Effect of the save operation

**Example**:

```typescript
yield * config.save()
```

#### reload()

Reload config from file.

```typescript
config.reload(): Effect<void, PlatformError | ParseError>
```

**Returns**:

- Returns an Effect of the reload operation

**Example**:

```typescript
yield * config.reload()
```

## Advanced Features

### Schema Validation

Use `@effect/schema` to validate config:

```typescript
import { Schema } from '@effect/schema'

const AppSchema = Schema.Struct({
  name: Schema.String,
  count: Schema.Number,
  theme: Schema.Literal('light', 'dark'),
})

const config =
  yield *
  makeConfig<typeof AppSchema>({
    defaults: {
      name: 'default',
      count: 0,
      theme: 'light',
    },
    schema: AppSchema,
  })
```

### File Watching

Enable file watching to automatically reload when config file is modified externally:

```typescript
const config =
  yield *
  makeConfig<AppConfig>({
    defaults: { name: 'default' },
    watch: true, // Enable file watching
  })
```

### Electron Integration

Use `app.getPath('userData')` as config directory in Electron applications:

```typescript
import { app } from 'electron'

const config =
  yield *
  makeConfig<AppConfig>({
    defaults: {
      windowWidth: 800,
      windowHeight: 600,
      theme: 'dark',
    },
    cwd: app.getPath('userData'),
    configName: 'settings',
  })
```

## File Format

Config file uses JSON format with 2-space indentation:

```json
{
  "name": "my-app",
  "count": 42,
  "theme": "dark"
}
```

## Development

### Install Dependencies

```bash
bun install
```

### Run Tests

```bash
bun run test
```

### Lint

```bash
bun run lint
```

### Format Code

```bash
bun run fmt
```

### Type Check

```bash
bun run typecheck
```

### Generate Type Declarations

```bash
bun run build:types
```

## Tech Stack

- **Effect**: Functional programming framework
- **@effect/platform-node**: Node.js platform services
- **@effect/schema**: Schema validation
- **TypeScript**: Type safety
- **Bun**: High-performance runtime and package manager
- **oxlint**: Fast code linting
- **prettier**: Code formatting (using @prettier/plugin-oxc parser)

## Notes

1. **Dependency Requirements**: When using `makeConfig`, you need to provide FileSystem and Path layers
2. **Thread Safety**: Config operations are Effects, ensuring thread safety
3. **Error Handling**: File operations may return `PlatformError`, it's recommended to handle these errors
4. **Default Values**: If config file doesn't exist, values from defaults will be used to create a new file
5. **Directory Creation**: If config directory doesn't exist, it will be automatically created (including parent directories)
6. **Flat Structure**: Config values only support basic types, null, or arrays, nested objects are not supported

## License

MIT License
