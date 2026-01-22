import { defineConfig } from 'tsdown'

/**
 * tsdown configuration file
 *
 * Provides build configuration for effect-config
 * - Generates ESM and CJS dual builds
 * - Automatically generates TypeScript type declarations
 * - Supports Node.js and browser environments
 */
export default defineConfig({
  // Entry files
  entry: ['src/index.ts'],

  // Output format
  format: ['esm', 'cjs'],

  // Generate type declaration files
  dts: true,

  // Output directory
  outDir: 'dist',

  // Code splitting (optimize tree shaking)
  splitting: false,

  // Whether to generate sourcemap
  sourcemap: true,

  // Whether to clean output directory
  clean: true,

  // Whether to minify code (libraries usually don't need this, let users minify themselves)
  minify: false,

  // External dependencies (not bundled in output)
  external: ['effect', '@effect/schema', '@effect/platform', '@effect/platform-node'],

  // Rollup options
  rollupOptions: {
    // Output configuration
    output: {
      // Preserve directory structure
      preserveModules: false,
      // Preserve module exports (for better tree shaking)
      exports: 'named',
      // Generate helper inline functions (avoid duplicate code)
      interop: 'auto',
    },
  },

  // Alias configuration
  alias: {
    // Add path aliases here if needed
    // '@': './src',
  },

  // Environment-specific configuration
  env: {
    // Optimize for Node.js environment (default)
    // Add additional build configuration if separate browser build is needed
  },
})
