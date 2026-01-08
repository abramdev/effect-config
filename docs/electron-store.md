# electron-store Module Documentation

## Overview

electron-store is a module that provides simple data persistence for Electron applications. It allows developers to easily save and load user settings, application state, and cached data, all stored in a single JSON file.

Data is saved in the config.json file under the `app.getPath('userData')` directory.

## Core Features

### 1. Simple Data Storage
- Store data using key-value pairs
- Automatic serialization/deserialization to JSON format
- Automatic saving to file system

### 2. Dot Notation Support
- Support accessing nested properties using dot notation
- Can be controlled with `accessPropertiesByDotNotation` option

### 3. Schema Validation
- Use JSON Schema for data validation
- Support for type, range, format and other constraints
- Provide default value settings

### 4. Automatic Persistence
- Data automatically saved to disk
- No need to manually call save methods
- Automatic file read/write handling

## API Methods

### Constructor
```javascript
import Store from 'electron-store';

const store = new Store(options?);
```

### get(key)
Get value for specified key.

### set(key, value) or set(object)
Set key-value pair or multiple key-value pairs.

### delete(key)
Delete specified key.

### clear()
Clear all data.

### has(key)
Check if specified key exists.

### onDidChange(key, callback)
Listen for data change events.

## Configuration Options

### name
Name of the storage file (default: 'config')

### cwd
Directory path for storage file (default: `app.getPath('userData')`)

### encryptionKey
Key for encrypting stored data (optional)

### accessPropertiesByDotNotation
Whether to allow accessing properties using dot notation (default: true)

### defaults
Default value object

### schema
JSON Schema definition for validating data

### fileExtension
File extension (default: 'json')

### clearInvalidConfig
Whether to clear config when invalid (default: false)

### serialize/deserialize
Custom serialization/deserialization functions

## Usage Examples

### Basic Usage
```javascript
import Store from 'electron-store';

const store = new Store();

// Set data
store.set('unicorn', '🦄');
console.log(store.get('unicorn'));
//=> '🦄'

// Access nested properties using dot notation
store.set('foo.bar', true);
console.log(store.get('foo'));
//=> {bar: true}

// Delete data
store.delete('unicorn');
console.log(store.get('unicorn'));
//=> undefined
```

### Nested Property Access
```javascript
import Store from 'electron-store';

const store = new Store();

store.set({
    foo: {
        bar: {
            foobar: '🦄'
        }
    }
});

console.log(store.get('foo.bar.foobar'));
//=> '🦄'
```

### Schema Validation
```javascript
import Store from 'electron-store';

const schema = {
    foo: {
        type: 'number',
        maximum: 100,
        minimum: 1,
        default: 50
    },
    bar: {
        type: 'string',
        format: 'url'
    }
};

const store = new Store({schema});

console.log(store.get('foo'));
//=> 50

store.set('foo', '1');
// [Error: Config schema violation: `foo` should be number]
```

### Disable Dot Notation
```javascript
const store = new Store({accessPropertiesByDotNotation: false});

store.set({
    'foo.bar.foobar': '🦄'
});

console.log(store.get('foo.bar.foobar'));
//=> '🦄'
```

### Set Default Values
```javascript
const store = new Store({
    defaults: {
        settings: {
            theme: 'dark',
            language: 'zh-CN'
        }
    }
});
```

### Listen for Data Changes
```javascript
store.onDidChange('theme', (newValue, oldValue) => {
    console.log(`Theme changed from ${oldValue} to ${newValue}`);
});
```

## Main Features

### 1. Type Safety
Provides type validation through JSON Schema, ensuring data structure correctness.

### 2. Encryption Support
Supports using encryption keys to protect stored data.

### 3. Inter-Process Synchronization
Automatically syncs data changes in multi-window Electron applications.

### 4. Performance Optimization
Uses memory cache to reduce file I/O operations.

### 5. Cross-Platform
Maintains consistent behavior across Windows, macOS and Linux.

### 6. Extensibility
Supports custom serialization and deserialization functions.

### 7. TypeScript Support
Provides complete type definition files.

## Best Practices

1. **Define Schema**: Define complete Schema for all app configurations to ensure data integrity

2. **Set Default Values**: Set reasonable defaults for key configurations

3. **Encrypt Sensitive Data**: Use encryptionKey to protect sensitive information

4. **Listen for Changes**: Use onDidChange to listen for changes to key configurations

5. **Organize Data**: Use nested structures to organize related configurations

## Installation

```bash
npm install electron-store
```

## FAQ

### Where is data stored?
Data is by default stored in the directory returned by `app.getPath('userData')`, file name is `config.json`.

### How to use in Electron applications?
Recommended to initialize store in the main process and communicate with render processes via IPC.

### How to migrate data?
You can read old data and write new structure using set method, or use custom migration logic.

## License
MIT License

## More Information
- GitHub: https://github.com/sindresorhus/electron-store
- JSON Schema: https://json-schema.org/
