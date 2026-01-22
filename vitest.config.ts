import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 使用 Node.js 环境 (Electron 主进程)
    environment: 'node',

    // 测试文件匹配模式
    include: ['test/**/*.test.ts', 'test-e2e/**/*.test.ts'],

    // 不使用全局变量，直接导入
    globals: false,

    // 覆盖率配置
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    },

    // 设置全局超时时间
    testTimeout: 10_000,
    hookTimeout: 10_000,
  },
  resolve: {
    // 确保正确解析 .ts 文件
    extensions: ['.ts', '.mts', '.cts', '.tsx', '.jsx', '.js', '.mjs', '.cjs'],
  },
})
