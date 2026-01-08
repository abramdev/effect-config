# File Persistence Usage Guide

## Basic Usage

Configuration now supports automatic persistence to JSON files. All modifications (set, delete, clear) are automatically saved to file.

```typescript
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { makeConfig } from "electron-effect-config";
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem";
import * as NodePath from "@effect/platform-node/NodePath";

// Define config type
interface AppConfig {
  name: string;
  count: number;
  theme: string;
}

const program = Effect.gen(function* () {
  // Create config (automatically loads or creates config file)
  const config = yield* makeConfig<AppConfig>({
    defaults: {
      name: "default",
      count: 0,
      theme: "light",
    },
    // Optional: specify config file path
    // cwd: "/path/to/config/dir",
    // configName: "myapp",
  });

  // Read config
  const name = yield* config.get("name");
  console.log("Name:", name);

  // Modify config (auto-save to file)
  yield* config.set("name", "electron-app");
  yield* config.set("count", 42);

  // Check if key exists
  const hasName = yield* config.has("name");
  console.log("Has name:", hasName);

  // Delete key (auto-save to file)
  yield* config.delete("theme");

  // Clear all config (restore to defaults, auto-save to file)
  yield* config.clear();

  // Manual save (usually not needed since modifications auto-save)
  yield* config.save();

  // Reload config from file
  yield* config.reload();
});

// Provide necessary dependencies
const liveLayer = Layer.merge(
  NodeFileSystem.layer,
  NodePath.layer,
);

// Run program
Effect.runPromise(program.pipe(Effect.provide(liveLayer)));
```

## Configuration Options

```typescript
interface ConfigOptions<T> {
  // Default values (used if config file doesn't exist)
  defaults?: Readonly<T>;

  // Schema validation (optional)
  schema?: Schema.Schema<T>;

  // Config file name (default: "config")
  configName?: string;

  // Project name (for metadata)
  projectName?: string;

  // Project version (for metadata)
  projectVersion?: string;

  // Config file directory (default: "~/.config/app")
  cwd?: string;

  // Encryption key (optional, for encrypting config)
  encryptionKey?: string | Uint8Array;

  // File extension (default: "json")
  fileExtension?: string;

  // Clear invalid config (default: false)
  clearInvalidConfig?: boolean;

  // Support dot notation (e.g., "user.name") (default: false)
  accessPropertiesByDotNotation?: boolean;

  // Watch file changes (default: false)
  watch?: boolean;
}
```

## Electron Application Integration

In Electron applications, you can use `app.getPath('userData')` as the config file directory:

```typescript
import { app } from 'electron';
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { makeConfig } from "electron-effect-config";
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem";
import * as NodePath from "@effect/platform-node/NodePath";

interface AppConfig {
  windowWidth: number;
  windowHeight: number;
  theme: string;
}

const program = Effect.gen(function* () {
  const config = yield* makeConfig<AppConfig>({
    defaults: {
      windowWidth: 800,
      windowHeight: 600,
      theme: "dark",
    },
    // Use Electron's user data directory
    cwd: app.getPath('userData'),
    configName: "settings",
  });

  const width = yield* config.get("windowWidth");
  console.log("Window width:", width);
});

const liveLayer = Layer.merge(
  NodeFileSystem.layer,
  NodePath.layer,
);

Effect.runPromise(program.pipe(Effect.provide(liveLayer)));
```

## File Format

Config files use JSON format with 2-space indentation:

```json
{
  "name": "my-app",
  "count": 42,
  "theme": "dark"
}
```

## Auto Save

Config is automatically saved to file on each call to:
- `set()` - Set key-value
- `delete()` - Delete key
- `clear()` - Clear all config

## Manual Operations

If you need to manually save or reload config:

```typescript
// Manually save current config to file
yield* config.save();

// Reload config from file (overwrites in-memory config)
yield* config.reload();
```

## Notes

1. **Dependency Requirements**: When using makeConfig, you need to provide FileSystem and Path layers
2. **Thread Safety**: Config operations are Effects, ensuring thread safety
3. **Error Handling**: File operations may return PlatformError, it's recommended to handle these errors
4. **Default Values**: If config file doesn't exist, values from defaults will be used to create a new file
5. **Directory Creation**: If config directory doesn't exist, it will be automatically created (including parent directories)
