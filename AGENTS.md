# AGENTS.md

Agent Coding Guidelines for electron-effect-config

This document provides essential guidance for AI agents working on this repository.

---

## Essential Commands

### Development

```bash
bun run dev              # Watch mode
bun test                # Run all tests
bun test --coverage     # With coverage
```

### Single Test

```bash
bun test test/ConfigService.test.ts           # Specific file
bun test --test-name-pattern "should create"  # By pattern
bun test path/to/test-file.test.ts         # Direct path
```

### Code Quality

```bash
bun run lint           # Lint check
bun run lint:fix       # Auto-fix
bun run fmt            # Format
bun run fmt:check      # Check format
bun run typecheck      # Type check
bun run build:types    # Generate types
```

### Pre-Publish

```bash
bun run prepublishOnly
```

---

## Project Overview

TypeScript configuration management library built on **Effect.js** functional programming framework.

**Key Paradigms:**

- Functional programming with Effect.js
- Type-first development with strict TypeScript
- Immutable operations
- Effect-based error handling (no try/catch)

---

## Code Style Guidelines

### Import Order

Group imports by library type with blank lines. Use `import type` for type-only imports. Prefer namespace imports (`import * as Effect`). Sort alphabetically.

1. Third-party dependencies (Effect ecosystem first)
2. Effect platform types
3. Effect platform node implementations
4. Local imports

### Function Documentation

All public functions MUST have JSDoc with @template, @param, @returns tags.

### Effect.js Patterns

Use Effect.gen for async operations. Use Context.Tags for dependency injection. Use Layers for dependencies.

### Type Definitions

Use generic types with constraints (`<T extends Record<string, unknown>>`). Use Effect.Effect return types. Use readonly for immutable properties.

### Naming Conventions

Functions: `camelCase` (public), `_camelCase` (private), `is/has/should` prefix for booleans.
Variables: `camelCase`, `UPPER_CASE` for constants.
Types/Interfaces: `PascalCase` with `<T>` generic parameter.

### Error Handling

NEVER use try/catch. Use Effect error channel. Use Effect.dieMessage for validation failures.

### Code Formatting

100 char line length, 2-space indentation, no semicolons, single quotes, trailing commas, Unix line endings.

### Testing Guidelines

Use Effect.runPromise for async tests. Provide layers via Layer.mergeAll. Use bun test runner. Clean up in afterEach.

### Constants & Magic Values

Define constants in UPPER_CASE. Avoid magic strings and numbers.

### Comments

Comments MUST be in English. Use // TODO, // FIXME, // NOTE annotations.

---

## Toolchain Configuration

### TypeScript

- Strict mode enabled (`strict: true`)
- Target: ES2022
- Module: ESNext
- No `any` types without justification
- Use `unknown` instead of `any` for dynamic values

### Linting (oxlint)

- Run before committing: `bun run lint`
- Auto-fix available: `bun run lint:fix`
- No warnings allowed in production code

### Formatting (Prettier)

- Run before committing: `bun run fmt`
- Use @prettier/plugin-oxc for faster parsing
- Config in `prettier.config.mjs`

### Testing (Bun)

- Use `bun test` runner
- Test files must end with `.test.ts`

---

## When to Ask for Clarification

Before making significant changes, verify:

- The change aligns with Effect.js functional programming paradigm
- Error handling uses Effect's type system, not try/catch
- Types are properly defined and constrained
- Tests will be added for new functionality
- Documentation will be updated for API changes

---

## Pre-Commit Checklist

Before committing code, ensure:

- [ ] `bun run lint` passes (0 errors)
- [ ] `bun run typecheck` passes
- [ ] `bun run fmt` has been run
- [ ] Tests pass (`bun test`)
- [ ] JSDoc comments on public functions
- [ ] No console.log statements in production
- [ ] No unused imports
- [ ] No `any` types without justification
- [ ] Comments in English
- [ ] Code follows Effect.js patterns

---

## Resources

- [Effect.js Documentation](https://effect.website/)
- [Effect Schema](https://effect.website/docs/schema)
- [Bun Documentation](https://bun.sh/docs)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/)
- Project GitHub: [Repository URL]
