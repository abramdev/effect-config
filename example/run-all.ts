#!/usr/bin/env bun
/**
 * 运行所有示例的脚本
 *
 * 这是 npm-run-all 的 bun 原生替代方案
 * 无需额外依赖，启动更快
 */

import { $ } from 'bun'

// 定义所有示例
const examples = [
  // 基础示例
  'basic/01-simple-usage.ts',
  'basic/02-with-options.ts',
  'basic/03-events.ts',
  'basic/04-streams.ts',
  'basic/05-batch-operations.ts',

  // 高级示例
  'advanced/01-schema-validation.ts',
  'advanced/02-migrations.ts',
  'advanced/03-encryption.ts',
  'advanced/04-composer.ts',
  'advanced/05-custom-serialization.ts',
  'advanced/06-storage-abstraction.ts',
]

// 并发运行所有示例
async function runAll() {
  console.log('\n🚀 运行所有示例...\n')
  console.log(`总计: ${examples.length} 个示例\n`)

  const startTime = Date.now()
  let completed = 0
  let failed = 0

  // 使用 Promise.all 并发运行所有示例
  const results = await Promise.allSettled(
    examples.map(async (example) => {
      const exampleName = example.replace('/', ':').replace('.ts', '')
      console.log(`▶️  [${exampleName}] 开始运行...`)

      try {
        await $`bun ${example}`.quiet()
        completed++
        console.log(`✅ [${exampleName}] 完成`)
        return { name: exampleName, success: true }
      } catch (error) {
        failed++
        console.error(`❌ [${exampleName}] 失败`)
        return { name: exampleName, success: false, error }
      }
    }),
  )

  const duration = ((Date.now() - startTime) / 1000).toFixed(2)

  // 打印总结
  console.log('\n' + '='.repeat(60))
  console.log('📊 运行总结')
  console.log('='.repeat(60))
  console.log(`总计: ${examples.length} 个示例`)
  console.log(`✅ 成功: ${completed} 个`)
  console.log(`❌ 失败: ${failed} 个`)
  console.log(`⏱️  耗时: ${duration} 秒`)
  console.log('='.repeat(60))

  // 如果有失败的示例，显示详细信息
  if (failed > 0) {
    console.log('\n❌ 失败的示例:')
    results.forEach((result, index) => {
      if (result.status === 'rejected' || (result.status === 'fulfilled' && !result.value.success)) {
        const name = examples[index].replace('/', ':').replace('.ts', '')
        console.log(`  - ${name}`)
      }
    })
  }

  console.log('')

  // 返回退出码
  process.exit(failed > 0 ? 1 : 0)
}

// 运行
runAll()
