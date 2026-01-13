# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2025-01-13

### Added

- Initial release of `effect-config`
- Type-safe configuration management using Effect.js
- File-based configuration persistence (FileSystemStorage)
- In-memory configuration for testing (MemoryStorage)
- Browser storage support (BrowserStorage, LocalStorage, SessionStorage)
- Schema validation with `@effect/schema`
- Support for default values
- Automatic file saving on configuration changes
- Debounced save to reduce I/O operations (configurable)
- Atomic file writes to prevent corruption
- Cross-platform config directory handling
- Support for watching file changes and auto-reloading
- File encryption (AES-256-GCM)
- Config migration support with versioning
- Event system for change notifications
- Stream API for real-time updates
- Pluggable storage backends architecture
- Comprehensive test coverage (210+ tests)
- Example files for common use cases

### Storage Backends

- FileSystemStorage - File-based persistence with atomic writes
- MemoryStorage - In-memory storage for testing
- BrowserStorage - Web storage API wrapper
- LocalStorage - localStorage wrapper for browsers
- SessionStorage - sessionStorage wrapper for browsers

### Features

- `makeConfigService` - Create config service instance
- `get`, `set`, `delete`, `clear`, `has` - Config CRUD operations
- `save`, `reload` - Manual file operations
- `onChange` - Subscribe to configuration changes
- `ConfigLayer` - Dependency injection via Effect Layers
- `ConfigTag` - Context Tag for accessing config service
- `FileSystemStorageLive` - Layer factory for file storage
- `MemoryStorageLive` - Layer factory for memory storage
- `makeBrowserStorage` - Factory for browser storage
- `LocalStorageLive` - Layer factory for localStorage
- `SessionStorageLive` - Layer factory for sessionStorage

### Documentation

- Comprehensive README with usage examples (English & Chinese)
- CHANGELOG.md for version history
- AGENTS.md coding guidelines for AI agents
- SECURITY.md security policy and vulnerability reporting
- Example files in /example directory covering:
  - Basic usage examples
  - Schema validation
  - Migrations
  - Encryption
  - Composer pattern
  - Custom serialization
  - Storage abstraction

### Development Tools

- Bun-based development environment
- TypeScript 5.6 with strict mode
- Prettier formatting with oxc parser
- oxlint for fast code linting
- Bun test runner with 210+ tests
- tsdown for building with rolldown
- GitHub Actions CI/CD workflows
- Automated releases via GitHub Actions

### Config Options

- `defaults` - Default configuration values
- `schema` - Config validation schema
- `path` - Config file path (supports ~ expansion)
- `configName` - Config file name without extension
- `projectName` - Project name for config directory
- `cwd` - Current working directory for relative paths
- `watch` - File watching support (auto-reload on changes)
- `autoSave` - Enable/disable auto-save (default: true)
- `debounceMs` - Debounce delay for auto-save (default: 0)
- `eventQueueCapacity` - Event queue capacity (default: 1000)
- `useSlidingEvents` - Use sliding vs dropping queue strategy
- `fileExtension` - File extension (default: json)

## [Unreleased]
