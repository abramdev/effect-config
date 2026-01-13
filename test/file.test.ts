import { describe, it, expect, afterEach } from 'bun:test'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'

import { isFlatValue, writeFileAtomic, writeFileAtomicWithDedup, getConfigPath } from '../src/file'
import { FileReadError, FileWriteError } from '../src/errors'

import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as crypto from 'node:crypto'
import { deriveKey, encrypt, decrypt } from '../src/crypto'

// Tracks temporary directories for cleanup.
const tempDirs: string[] = []

// Creates a temporary directory for tests
const createTempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'effect-config-file-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  const { rm } = await import('node:fs/promises')
  await Promise.all(
    tempDirs.map((dir) => rm(dir, { recursive: true, force: true }).catch(() => {})),
  )
  tempDirs.length = 0
})

describe('isFlatValue', () => {
  it('应该返回 true 对于基本类型', () => {
    expect(isFlatValue('string')).toBe(true)
    expect(isFlatValue(123)).toBe(true)
    expect(isFlatValue(true)).toBe(true)
    expect(isFlatValue(null)).toBe(true)
  })

  it('应该返回 true 对于扁平数组', () => {
    expect(isFlatValue([1, 2, 3])).toBe(true)
    expect(isFlatValue(['a', 'b', 'c'])).toBe(true)
    expect(isFlatValue([true, false, null])).toBe(true)
    expect(
      isFlatValue([
        [1, 2],
        [3, 4],
      ]),
    ).toBe(true)
  })

  it('应该返回 false 对于嵌套对象', () => {
    expect(isFlatValue({ a: 1 })).toBe(false)
    expect(isFlatValue({ nested: { a: 1 } })).toBe(false)
  })

  it('应该返回 false 对于混合类型数组（包含对象）', () => {
    expect(isFlatValue([1, { a: 2 }, 3])).toBe(false)
  })

  it('应该正确处理嵌套数组', () => {
    expect(isFlatValue([])).toBe(true)
    expect(isFlatValue([[[1]]])).toBe(true)
    expect(isFlatValue([1, [2], [[3]]])).toBe(true)
  })
})

describe('writeFileAtomic', () => {
  it('should write file atomically', async () => {
    const tempDir = await createTempDir()
    const filePath = join(tempDir, 'config.json')
    const data = JSON.stringify({ key: 'value' }, null, 2)

    const result = await Effect.runPromise(
      Effect.scoped(
        writeFileAtomic(filePath, data).pipe(
          Effect.provide(NodeFileSystem.layer),
          Effect.provide(NodePath.layer),
        ),
      ),
    )

    expect(result).toBeUndefined()

    const writtenContent = await readFile(filePath, 'utf-8')
    expect(writtenContent).toBe(data)
  })

  it('should create parent directories if they do not exist', async () => {
    const tempDir = await createTempDir()
    const filePath = join(tempDir, 'nested', 'dir', 'config.json')
    const data = 'test data'

    const result = await Effect.runPromise(
      Effect.scoped(
        writeFileAtomic(filePath, data).pipe(
          Effect.provide(NodeFileSystem.layer),
          Effect.provide(NodePath.layer),
        ),
      ),
    )

    expect(result).toBeUndefined()

    const writtenContent = await readFile(filePath, 'utf-8')
    expect(writtenContent).toBe(data)
  })

  it('should overwrite existing file', async () => {
    const tempDir = await createTempDir()
    const filePath = join(tempDir, 'config.json')
    const initialData = 'initial content'
    const newData = 'new content'

    // Write initial file
    await writeFile(filePath, initialData)

    // Overwrite with atomic write
    await Effect.runPromise(
      Effect.scoped(
        writeFileAtomic(filePath, newData).pipe(
          Effect.provide(NodeFileSystem.layer),
          Effect.provide(NodePath.layer),
        ),
      ),
    )

    const writtenContent = await readFile(filePath, 'utf-8')
    expect(writtenContent).toBe(newData)
  })

  it('should handle Buffer data', async () => {
    const tempDir = await createTempDir()
    const filePath = join(tempDir, 'config.bin')
    const data = Buffer.from('binary data')

    await Effect.runPromise(
      Effect.scoped(
        writeFileAtomic(filePath, data).pipe(
          Effect.provide(NodeFileSystem.layer),
          Effect.provide(NodePath.layer),
        ),
      ),
    )

    const writtenContent = await readFile(filePath)
    expect(Buffer.compare(writtenContent, data)).toBe(0)
  })

  it('should handle encoding option', async () => {
    const tempDir = await createTempDir()
    const filePath = join(tempDir, 'config.txt')
    const data = 'test content'

    await Effect.runPromise(
      Effect.scoped(
        writeFileAtomic(filePath, Buffer.from(data), { encoding: 'hex' }).pipe(
          Effect.provide(NodeFileSystem.layer),
          Effect.provide(NodePath.layer),
        ),
      ),
    )

    const writtenContent = await readFile(filePath, 'utf-8')
    expect(writtenContent).toBe(Buffer.from(data).toString('hex'))
  })
})

describe('writeFileAtomicWithDedup', () => {
  it('should write file if content differs', async () => {
    const tempDir = await createTempDir()
    const filePath = join(tempDir, 'config.json')
    const data = 'new content'

    const result = await Effect.runPromise(
      Effect.scoped(
        writeFileAtomicWithDedup(filePath, data).pipe(
          Effect.provide(NodeFileSystem.layer),
          Effect.provide(NodePath.layer),
        ),
      ),
    )

    expect(result).toBe(true)

    const writtenContent = await readFile(filePath, 'utf-8')
    expect(writtenContent).toBe(data)
  })

  it('should skip write if content is identical', async () => {
    const tempDir = await createTempDir()
    const filePath = join(tempDir, 'config.json')
    const data = 'same content'

    // Write initial file
    await writeFile(filePath, data)

    const result = await Effect.runPromise(
      Effect.scoped(
        writeFileAtomicWithDedup(filePath, data).pipe(
          Effect.provide(NodeFileSystem.layer),
          Effect.provide(NodePath.layer),
        ),
      ),
    )

    expect(result).toBe(false)
  })

  it('should return true when file does not exist', async () => {
    const tempDir = await createTempDir()
    const filePath = join(tempDir, 'new-file.json')
    const data = 'content'

    const result = await Effect.runPromise(
      Effect.scoped(
        writeFileAtomicWithDedup(filePath, data).pipe(
          Effect.provide(NodeFileSystem.layer),
          Effect.provide(NodePath.layer),
        ),
      ),
    )

    expect(result).toBe(true)
  })
})

describe('getConfigPath', () => {
  it('should construct path with default options', async () => {
    const options = {
      configName: 'myapp',
      fileExtension: 'json',
      cwd: undefined,
    } as any

    const result = await Effect.runPromise(
      getConfigPath(options).pipe(Effect.provide(NodePath.layer)),
    )

    expect(result).toContain('myapp.json')
  })

  it('should use custom config name', async () => {
    const options = {
      configName: 'custom',
      fileExtension: 'json',
      cwd: undefined,
    } as any

    const result = await Effect.runPromise(
      getConfigPath(options).pipe(Effect.provide(NodePath.layer)),
    )

    expect(result).toContain('custom.json')
  })

  it('should use custom file extension', async () => {
    const options = {
      configName: 'config',
      fileExtension: 'yaml',
      cwd: undefined,
    } as any

    const result = await Effect.runPromise(
      getConfigPath(options).pipe(Effect.provide(NodePath.layer)),
    )

    expect(result).toContain('config.yaml')
  })

  it('should use custom cwd', async () => {
    const options = {
      configName: 'config',
      fileExtension: 'json',
      cwd: '/custom/path',
    } as any

    const result = await Effect.runPromise(
      getConfigPath(options).pipe(Effect.provide(NodePath.layer)),
    )

    // Use path-agnostic assertion
    expect(result).toMatch(/custom[\\/]path/)
    expect(result).toContain('config.json')
  })

  it('should normalize the path', async () => {
    const options = {
      configName: 'config',
      fileExtension: 'json',
      cwd: 'path/with/./relative/segments',
    } as any

    const result = await Effect.runPromise(
      getConfigPath(options).pipe(Effect.provide(NodePath.layer)),
    )

    expect(result).not.toContain('/./')
  })
})
