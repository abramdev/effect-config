# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Initial release of `electron-effect-config`
- Type-safe configuration management using Effect.js
- File-based configuration persistence
- Schema validation with `@effect/schema`
- Support for default values
- Automatic file saving on configuration changes
- Cross-platform config directory handling
- Support for watching file changes and auto-reloading
- Compatible with Node.js and Electron applications

### Features

- `makeConfigService` - Create config service instance
- `get`, `set`, `delete`, `clear`, `has` - Config CRUD operations
- `save`, `reload` - Manual file operations
- `ConfigLayer` - Dependency injection via Effect Layers
- `ConfigTag` - Context Tag for accessing config service

### Documentation

- Comprehensive README with usage examples
- AGENTS.md coding guidelines for AI agents
- PERSISTENCE.md file persistence guide
- Technical documentation for VSCode and electron-store

### Development Tools

- Bun-based development environment
- TypeScript with strict mode
- Prettier formatting with oxc parser
- oxlint for code linting
- Bun test runner

### Config Options

- `defaults` - Default configuration values
- `schema` - Config validation schema
- `configName` - Config file name
- `cwd` - Config file directory
- `watch` - File watching support
- `fileExtension` - File extension (default: json)

### Notes

- Project currently under development
- APIs may change in future releases
- MIT licensed
