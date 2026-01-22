#!/usr/bin/env bun
/**
 * Script to run all examples
 *
 * This is a bun-native alternative to npm-run-all
 * No additional dependencies, faster startup
 */

import { $ } from 'bun'

// Define all examples
const examples = [
  // Basic examples
  'basic/01-simple-usage.ts',
  'basic/02-with-options.ts',
  'basic/03-events.ts',
  'basic/04-streams.ts',
  'basic/05-batch-operations.ts',

  // Advanced examples
  'advanced/01-schema-validation.ts',
  'advanced/02-migrations.ts',
  'advanced/03-encryption.ts',
  'advanced/04-composer.ts',
  'advanced/05-custom-serialization.ts',
  'advanced/06-storage-abstraction.ts',
]

// Run all examples concurrently
async function runAll() {
  console.log('\n🚀 Running all examples...\n')
  console.log(`Total: ${examples.length} examples\n`)

  const startTime = Date.now()
  let completed = 0
  let failed = 0

  // Use Promise.all to run all examples concurrently
  const results = await Promise.allSettled(
    examples.map(async (example) => {
      const exampleName = example.replace('/', ':').replace('.ts', '')
      console.log(`▶️  [${exampleName}] Starting...`)

      try {
        await $`bun ${example}`.quiet()
        completed++
        console.log(`✅ [${exampleName}] Completed`)
        return { name: exampleName, success: true }
      } catch (error) {
        failed++
        console.error(`❌ [${exampleName}] Failed`)
        return { name: exampleName, success: false, error }
      }
    }),
  )

  const duration = ((Date.now() - startTime) / 1000).toFixed(2)

  // Print summary
  console.log('\n' + '='.repeat(60))
  console.log('📊 Run Summary')
  console.log('='.repeat(60))
  console.log(`Total: ${examples.length} examples`)
  console.log(`✅ Succeeded: ${completed}`)
  console.log(`❌ Failed: ${failed}`)
  console.log(`⏱️  Duration: ${duration}s`)
  console.log('='.repeat(60))

  // Show details if any examples failed
  if (failed > 0) {
    console.log('\n❌ Failed examples:')
    results.forEach((result, index) => {
      if (
        result.status === 'rejected' ||
        (result.status === 'fulfilled' && !result.value.success)
      ) {
        const name = examples[index].replace('/', ':').replace('.ts', '')
        console.log(`  - ${name}`)
      }
    })
  }

  console.log('')

  // Return exit code
  process.exit(failed > 0 ? 1 : 0)
}

// Run
runAll()
