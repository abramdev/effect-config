#!/usr/bin/env bun
/**
 * 快速运行示例的脚本
 *
 * 用法:
 *   bun run-examples.ts              # 列出所有示例
 *   bun run-examples.ts basic:01     # 运行指定示例
 *   bun run-examples.ts all          # 运行所有示例
 */

import { $ } from 'bun'

const examples = {
  // 基础示例
  'basic:01': {
    name: '简单的配置服务',
    file: 'basic/01-simple-usage.ts',
    description: '展示基本的配置读写操作',
  },
  'basic:02': {
    name: '带选项的配置服务',
    file: 'basic/02-with-options.ts',
    description: '展示默认值、防抖、文件监听等选项',
  },
  'basic:03': {
    name: '事件监听',
    file: 'basic/03-events.ts',
    description: '展示如何监听配置变化事件',
  },
  'basic:04': {
    name: 'Stream API',
    file: 'basic/04-streams.ts',
    description: '展示如何使用 Stream 处理配置变化流',
  },
  'basic:05': {
    name: '批量操作',
    file: 'basic/05-batch-operations.ts',
    description: '展示批量设置和更新配置',
  },

  // 高级示例
  'advanced:01': {
    name: 'Schema 验证',
    file: 'advanced/01-schema-validation.ts',
    description: '展示如何使用 Schema 进行配置验证',
  },
  'advanced:02': {
    name: '配置迁移',
    file: 'advanced/02-migrations.ts',
    description: '展示版本化的配置迁移系统',
  },
  'advanced:03': {
    name: '加密',
    file: 'advanced/03-encryption.ts',
    description: '展示全文件加密和字段级加密',
  },
  'advanced:04': {
    name: 'Config Composer',
    file: 'advanced/04-composer.ts',
    description: '展示多层配置组合器',
  },
  'advanced:05': {
    name: '自定义序列化',
    file: 'advanced/05-custom-serialization.ts',
    description: '展示自定义序列化和反序列化',
  },
  'advanced:06': {
    name: '存储抽象层',
    file: 'advanced/06-storage-abstraction.ts',
    description: '展示不同的存储后端',
  },
}

// 列出所有示例
function listExamples() {
  console.log('\n📚 electron-effect-config 示例列表\n')
  console.log('基础示例:\n')
  Object.entries(examples)
    .filter(([key]) => key.startsWith('basic:'))
    .forEach(([key, value]) => {
      console.log(`  ${key}`)
      console.log(`    ${value.name}`)
      console.log(`    ${value.description}`)
      console.log('')
    })

  console.log('高级示例:\n')
  Object.entries(examples)
    .filter(([key]) => key.startsWith('advanced:'))
    .forEach(([key, value]) => {
      console.log(`  ${key}`)
      console.log(`    ${value.name}`)
      console.log(`    ${value.description}`)
      console.log('')
    })

  console.log('用法:')
  console.log('  bun run-examples.ts <example-key>')
  console.log('  bun run-examples.ts all')
  console.log('')
}

// 运行指定示例
async function runExample(key: string) {
  const example = examples[key as keyof typeof examples]

  if (!example) {
    console.error(`❌ 未找到示例: ${key}`)
    console.log('\n运行 "bun run-examples.ts" 查看所有可用示例\n')
    process.exit(1)
  }

  console.log(`\n▶️  运行示例: ${example.name}`)
  console.log(`   文件: ${example.file}`)
  console.log(`   描述: ${example.description}\n`)

  try {
    await $`bun ${example.file}`
  } catch (error) {
    console.error(`\n❌ 运行示例失败: ${error}\n`)
    process.exit(1)
  }
}

// 运行所有示例
async function runAllExamples() {
  console.log('\n🚀 运行所有示例...\n')

  for (const [key, example] of Object.entries(examples)) {
    console.log(`\n▶️  [${key}] ${example.name}`)
    console.log(`   ${example.description}`)
    console.log('')

    try {
      await $`bun ${example.file}`
    } catch (error) {
      console.error(`❌ 示例 ${key} 运行失败: ${error}`)
    }

    // 等待一下，让示例完成清理
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  console.log('\n✅ 所有示例运行完成！\n')
}

// 主函数
async function main() {
  const args = process.argv.slice(2)

  if (args.length === 0) {
    listExamples()
  } else if (args[0] === 'all') {
    await runAllExamples()
  } else {
    await runExample(args[0])
  }
}

main()
