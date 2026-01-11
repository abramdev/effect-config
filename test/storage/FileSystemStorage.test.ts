import * as Effect from 'effect/Effect'
import { describe, it, expect, afterEach } from 'bun:test'

import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'

import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FileSystemStorage } from '../../src/storage/FileSystemStorage'

// Tracks temporary directories for cleanup.
const tempDirs: string[] = []

// Creates a temporary config path for file-based tests.
const createTempConfigPath = async (): Promise<{ dir: string; configPath: string }> => {
  const dir = await mkdtemp(join(tmpdir(), 'effect-config-'))
  const configPath = join(dir, 'config.json')
  return { dir, configPath }
}

// Writes config data to the target path.
const writeConfigFile = async (
  configPath: string,
  data: Record<string, unknown>,
): Promise<void> => {
  await writeFile(configPath, JSON.stringify(data, null, 2))
}

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })))
  tempDirs.length = 0
})

describe('FileSystemStorage', () => {
  it('should skip migrations when disabled', async () => {
    const { dir, configPath } = await createTempConfigPath()
    tempDirs.push(dir)

    await writeConfigFile(configPath, { _version: '1.0.0', name: 'old' })

    const storage = new FileSystemStorage<{
      name: string
      _version: string
    }>({ configPath })
    const migrations = {
      '2.0.0': (data: unknown) =>
        Effect.sync(() => ({
          ...(data as Record<string, unknown>),
          name: 'new',
        })),
    }

    const result = await Effect.runPromise(
      Effect.scoped(
        storage
          .load({} as any, undefined, {
            configVersion: '2.0.0',
            migrations,
            enableMigration: false,
          })
          .pipe(Effect.provide(NodeFileSystem.layer)),
      ),
    )

    expect(result).toEqual({ _version: '1.0.0', name: 'old' })
  })

  it('should run migrations when enabled', async () => {
    const { dir, configPath } = await createTempConfigPath()
    tempDirs.push(dir)

    await writeConfigFile(configPath, { _version: '1.0.0', name: 'old' })

    const storage = new FileSystemStorage<{
      name: string
      _version: string
    }>({ configPath })
    const migrations = {
      '2.0.0': (data: unknown) =>
        Effect.sync(() => ({
          ...(data as Record<string, unknown>),
          name: 'new',
        })),
    }

    const result = await Effect.runPromise(
      Effect.scoped(
        storage
          .load({} as any, undefined, {
            configVersion: '2.0.0',
            migrations,
            enableMigration: true,
          })
          .pipe(Effect.provide(NodeFileSystem.layer)),
      ),
    )

    expect(result).toEqual({ _version: '2.0.0', name: 'new' })
  })
})
