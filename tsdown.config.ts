import { defineConfig } from 'tsdown'

/**
 * tsdown 配置文件
 *
 * 为 electron-effect-config 提供打包配置
 * - 生成 ESM 和 CJS 双构建
 * - 自动生成 TypeScript 类型声明
 * - 支持 Node.js 和浏览器环境
 */
export default defineConfig({
  // 入口文件
  entry: ['src/index.ts'],

  // 输出格式
  format: ['esm', 'cjs'],

  // 生成类型声明文件
  dts: true,

  // 输出目录
  outDir: 'dist',

  // 代码分割（优化树摇）
  splitting: false,

  // 是否生成 sourcemap
  sourcemap: true,

  // 是否清理输出目录
  clean: true,

  // 是否压缩代码（库通常不需要，让用户自己压缩）
  minify: false,

  // 外部依赖（不打包到产物中）
  external: [
    'effect',
    '@effect/schema',
    '@effect/platform',
    '@effect/platform-node',
  ],

  // Rollup 选项
  rollupOptions: {
    // 输出配置
    output: {
      // 保持目录结构
      preserveModules: false,
      // 保留模块导出（用于更好的树摇）
      exports: 'named',
      // 生成辅助内联函数（避免重复代码）
      interop: 'auto',
    },
  },

  // 别名配置
  alias: {
    // 如果需要路径别名可以在这里配置
    // '@': './src',
  },

  // 环境特定配置
  env: {
    // 为 Node.js 环境优化（默认）
    // 如果需要单独的浏览器构建，可以添加额外的构建配置
  },
})
