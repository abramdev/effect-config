/**
 * 高级用法示例 3: 加密
 *
 * 展示如何使用全文件加密和字段级加密
 *
 * 注意：此示例使用 MemoryStorage（内存存储），数据不会持久化到文件。
 * 实际项目中请使用 FileSystemStorage 进行持久化存储。
 */

import {
  MemoryStorage,
  StorageTag,
  makeConfigService,
  SENSITIVE_FIELD,
} from '../../src/index.ts'
import { Schema } from '@effect/schema'
import * as Effect from 'effect/Effect'

// 创建内存存储实例
const storage1 = new MemoryStorage()
const storage2 = new MemoryStorage()
const storage3 = new MemoryStorage()

// 示例 1: 全文件加密
const fullFileEncryption = makeConfigService({
  encryptionKey: 'my-secret-key-123456', // 或者使用 32 字节的 Uint8Array
}).pipe(
  Effect.provideService(StorageTag, storage1),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 3a: 全文件加密 ===\n')

    console.log('1. 设置敏感配置...')
    yield* config.set('apiKey', 'sk-1234567890abcdef')
    yield* config.set('apiSecret', 'secret-key-here')
    yield* config.set('database.password', 'db-password-123')
    console.log('✓ 配置已加密并保存\n')

    console.log('2. 读取配置（自动解密）...')
    const apiKey = yield* config.get('apiKey')
    const apiSecret = yield* config.get('apiSecret')
    const dbPassword = yield* config.get('database.password')
    console.log(`apiKey: ${apiKey.value}`)
    console.log(`apiSecret: ${apiSecret.value}`)
    console.log(`database.password: ${dbPassword.value}\n`)

    console.log('提示: 在实际项目中，打开配置文件你会看到整个文件内容都是加密的\n')
  })),
)

// 示例 2: 字段级加密
const SecureAppSchema = Schema.Struct({
  theme: Schema.String,
  language: Schema.String,
  apiKey: Schema.String.annotations({
    [SENSITIVE_FIELD]: true,
    title: 'API Key',
    description: 'API access key',
  }),
  database: Schema.Struct({
    host: Schema.String,
    port: Schema.Number,
    username: Schema.String,
    password: Schema.String.annotations({
      [SENSITIVE_FIELD]: true,
      title: 'Database Password',
    }),
  }),
  tokens: Schema.Array(
    Schema.String.annotations({
      [SENSITIVE_FIELD]: true,
    }),
  ),
})

type SecureAppConfig = Schema.Schema.Type<typeof SecureAppSchema>

const fieldLevelEncryption = makeConfigService({
  schema: SecureAppSchema,
  encryptionKey: 'my-secret-key-123456',
  defaults: {
    theme: 'dark',
    language: 'en-US',
    apiKey: '',
    database: {
      host: 'localhost',
      port: 5432,
      username: 'admin',
      password: '',
    },
    tokens: [],
  },
}).pipe(
  Effect.provideService(StorageTag, storage2),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 3b: 字段级加密 ===\n')

    console.log('1. 设置配置（敏感字段自动加密）...')
    yield* config.set('theme', 'light') // 明文
    yield* config.set('apiKey', 'sk-abcdef123456') // 加密
    yield* config.set('database.password', 'secure-password') // 加密
    yield* config.set('tokens', ['token1', 'token2', 'token3']) // 加密（数组）
    console.log('✓ 配置已保存\n')

    console.log('2. 读取配置（敏感字段自动解密）...')
    const theme = yield* config.get('theme')
    const apiKey = yield* config.get('apiKey')
    const dbPassword = yield* config.get('database.password')
    const tokens = yield* config.get('tokens')
    console.log(`theme: ${theme.value} (明文)`)
    console.log(`apiKey: ${apiKey.value} (加密)`)
    console.log(`database.password: ${dbPassword.value} (加密)`)
    console.log(`tokens: ${JSON.stringify(tokens.value)} (加密)\n`)

    console.log('提示: 在实际项目中，打开配置文件你会看到:')
    console.log('- theme, language, database.host, database.port 等是明文')
    console.log('- apiKey, database.password, tokens 在 _encrypted 对象中')
    console.log('- 包含 _signature 和 _signatureSalt 用于完整性验证\n')
  })),
)

// 示例 3: 使用 Uint8Array 密钥
const byteArrayKey = makeConfigService({
  encryptionKey: new Uint8Array(Array.from({ length: 32 }, (_, i) => i)),
}).pipe(
  Effect.provideService(StorageTag, storage3),
  Effect.scoped,
  Effect.flatMap((config) => Effect.gen(function* () {
    console.log('=== 高级示例 3c: 使用 Uint8Array 密钥 ===\n')

    console.log('1. 使用 Uint8Array 密钥加密...')
    yield* config.set('secret', 'very-secret-data')
    console.log('✓ 配置已加密并保存\n')

    const secret = yield* config.get('secret')
    console.log(`2. 读取数据: ${secret.value}\n`)
  })),
)

// 运行所有示例
const program = Effect.gen(function* () {
  yield* fullFileEncryption
  yield* Effect.sleep('500 millis')

  yield* fieldLevelEncryption
  yield* Effect.sleep('500 millis')

  yield* byteArrayKey
})

Effect.runPromise(program)
