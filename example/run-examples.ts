#!/usr/bin/env bun
/**
 * Quick script to run examples
 *
 * Usage:
 *   bun run-examples.ts              # List all examples
 *   bun run-examples.ts basic:01     # Run a specific example
 *   bun run-examples.ts all          # Run all examples
 */

import { $ } from 'bun'

const examples = {
  // Basic examples
  'basic:01': {
    name: 'Simple config service',
    file: 'basic/01-simple-usage.ts',
    description: 'Shows basic config read and write operations',
  },
  'basic:02': {
    name: 'Config service with options',
    file: 'basic/02-with-options.ts',
    description: 'Shows default values, debounce, file watching, etc.',
  },
  'basic:03': {
    name: 'Event listeners',
    file: 'basic/03-events.ts',
    description: 'Shows how to listen to config change events',
  },
  'basic:04': {
    name: 'Stream API',
    file: 'basic/04-streams.ts',
    description: 'Shows how to use Stream to handle config change streams',
  },
  'basic:05': {
    name: 'Batch operations',
    file: 'basic/05-batch-operations.ts',
    description: 'Shows batch setting and updating config',
  },

  // Advanced examples
  'advanced:01': {
    name: 'Schema validation',
    file: 'advanced/01-schema-validation.ts',
    description: 'Shows how to use Schema for config validation',
  },
  'advanced:02': {
    name: 'Config migration',
    file: 'advanced/02-migrations.ts',
    description: 'Shows versioned config migration system',
  },
  'advanced:03': {
    name: 'Encryption',
    file: 'advanced/03-encryption.ts',
    description: 'Shows full file encryption and field-level encryption',
  },
  'advanced:04': {
    name: 'Config Composer',
    file: 'advanced/04-composer.ts',
    description: 'Shows multi-layer config composer',
  },
  'advanced:05': {
    name: 'Custom serialization',
    file: 'advanced/05-custom-serialization.ts',
    description: 'Shows custom serialization and deserialization',
  },
  'advanced:06': {
    name: 'Storage abstraction',
    file: 'advanced/06-storage-abstraction.ts',
    description: 'Shows different storage backends',
  },
}

// List all examples
function listExamples() {
  console.log('\n📚 effect-config Example List\n')
  console.log('Basic Examples:\n')
  Object.entries(examples)
    .filter(([key]) => key.startsWith('basic:'))
    .forEach(([key, value]) => {
      console.log(`  ${key}`)
      console.log(`    ${value.name}`)
      console.log(`    ${value.description}`)
      console.log('')
    })

  console.log('Advanced Examples:\n')
  Object.entries(examples)
    .filter(([key]) => key.startsWith('advanced:'))
    .forEach(([key, value]) => {
      console.log(`  ${key}`)
      console.log(`    ${value.name}`)
      console.log(`    ${value.description}`)
      console.log('')
    })

  console.log('Usage:')
  console.log('  bun run-examples.ts <example-key>')
  console.log('  bun run-examples.ts all')
  console.log('')
}

// Run specific example
async function runExample(key: string) {
  const example = examples[key as keyof typeof examples]

  if (!example) {
    console.error(`❌ Example not found: ${key}`)
    console.log('\nRun "bun run-examples.ts" to see all available examples\n')
    process.exit(1)
  }

  console.log(`\n▶️  Running example: ${example.name}`)
  console.log(`   File: ${example.file}`)
  console.log(`   Description: ${example.description}\n`)

  try {
    await $`bun ${example.file}`
  } catch (error) {
    console.error(`\n❌ Failed to run example: ${error}\n`)
    process.exit(1)
  }
}

// Run all examples
async function runAllExamples() {
  console.log('\n🚀 Running all examples...\n')

  for (const [key, example] of Object.entries(examples)) {
    console.log(`\n▶️  [${key}] ${example.name}`)
    console.log(`   ${example.description}`)
    console.log('')

    try {
      await $`bun ${example.file}`
    } catch (error) {
      console.error(`❌ Example ${key} failed: ${error}`)
    }

    // Wait a moment for the example to complete cleanup
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  console.log('\n✅ All examples completed!\n')
}

// Main function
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
