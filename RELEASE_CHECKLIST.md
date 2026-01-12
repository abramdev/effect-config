# 发布前检查清单

## 发布到 npm 前的检查

### 代码质量

- [x] 所有测试通过 (`bun test`)
- [x] Lint 检查通过 (`bun run lint`)
- [x] 类型检查通过 (`bun run typecheck`)
- [x] 代码格式正确 (`bun run fmt:check`)
- [x] 类型声明生成成功 (`bun run build:types`)

### 文档

- [x] README.md 已更新
- [x] CHANGELOG.md 已更新
- [x] SECURITY.md 已创建
- [x] AGENTS.md 已存在
- [x] JSDoc 注释完整

### 配置文件

- [x] package.json 配置正确
  - [x] version 版本号正确
  - [x] exports 字段正确
  - [x] files 字段正确
  - [x] keywords 包含相关关键词
  - [x] repository 信息正确
  - [x] bugs 链接正确
  - [x] homepage 链接正确
- [x] tsconfig.json 配置正确
- [x] .npmignore 文件已创建
- [x] .npmrc 文件已配置 (provenance)
- [x] .editorconfig 文件已创建
- [x] prettier.config.mjs 已存在

### GitHub 配置

- [x] .github/workflows/ci.yml 已创建
- [x] .github/workflows/release.yml 已创建
- [x] .github/ISSUE_TEMPLATE/ 模板已创建
- [x] .github/PULL_REQUEST_TEMPLATE.md 已创建

### 发布准备

- [ ] Git 标签已创建 (v0.1.0)
- [ ] npm token 已配置 (GitHub Secrets: NPM_TOKEN)
- [ ] GitHub Actions 权限已配置 (contents: write, id-token: write)
- [ ] provenance 已启用 (package.json publishConfig.provenance: true)

## 发布步骤

### 1. 更新版本号和 CHANGELOG

```bash
# 更新 package.json 的 version 字段
# 更新 CHANGELOG.md，添加新版本记录
```

### 2. 提交更改

```bash
git add .
git commit -m "chore: prepare for v0.1.0 release"
git push origin main
```

### 3. 创建 Git 标签

```bash
git tag v0.1.0
git push origin v0.1.0
```

### 4. 手动发布（可选，作为备份）

```bash
bun run build:types
bun publish --provenance --access public
```

### 5. 自动发布（推荐）

- 推送标签后，GitHub Actions 会自动触发 release workflow
- workflow 会运行所有测试和检查
- 通过后会自动发布到 npm
- 同时创建 GitHub Release

## 发布后验证

### npm 验证

```bash
# 查看包信息
npm view electron-effect-config

# 安装测试
mkdir test-publish
cd test-publish
bun add electron-effect-config
```

### GitHub 验证

- [ ] Release 页面显示正确的版本号
- [ ] Release 说明正确显示 CHANGELOG 链接
- [ ] 标签已正确创建

### 功能验证

```typescript
import { makeConfigService } from 'electron-effect-config'

// 测试基本功能
const config = yield * makeConfigService({})
yield * config.set('test', 'value')
const value = yield * config.get('test')
```

## 回滚计划

如果发布出现问题：

1. 立即撤销版本：`npm unpublish electron-effect-config@<version>`
2. 修复问题并创建新版本
3. 重新发布

**注意**: npm 只允许撤销发布 72 小时内的版本
