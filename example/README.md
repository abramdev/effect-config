# electron-effect-config 示例

本目录包含了 `electron-effect-config` 库的可运行示例，涵盖基础用法和高级用法。

## 为什么示例可以直接运行？

### 1. 使用相对路径导入源代码

示例代码直接导入项目的源代码：

```typescript
import { makeConfigService } from '../src/index.ts'
```

**优势：**
- ✅ 无需构建 `dist` 目录
- ✅ 修改源代码后立即生效
- ✅ 更适合开发和测试
- ✅ 避免构建相关的错误

### 2. 使用 bun 运行 TypeScript

这个项目使用 **bun** 作为运行时，它原生支持 TypeScript：

- ✅ **无需编译** - bun 可以直接运行 TypeScript 文件
- ✅ **快速启动** - 比 tsx/ts-node 更快
- ✅ **原生支持** - 不需要额外的工具
- ✅ **类型检查** - 运行时会进行类型检查

## 前置要求

- **bun**（必需）- 用于运行 TypeScript 示例
- Node.js >= 18.0.0

## 安装

**重要：** 只需要在项目根目录安装依赖（一次性操作）：

```bash
# 在项目根目录（不是 example 目录）
bun install
```

**说明：**
- ✅ 示例使用项目的依赖（`effect`, `@effect/schema` 等）
- ✅ 示例目录本身没有额外的依赖
- ✅ 安装一次后，所有示例都可以运行
- ❌ 不需要在 `example/` 目录运行 `bun install`

## 运行示例

### 方式一：使用 bun（推荐）

```bash
cd example

# 运行指定示例
bun basic/01-simple-usage.ts
bun advanced/03-encryption.ts

# 使用 npm scripts
bun run basic:01
bun run advanced:03

# 列出所有示例
bun run list

# 运行所有示例
bun run all
```

### 方式二：使用 tsx + Node.js

如果你更喜欢使用 Node.js，可以安装 tsx：

```bash
cd example
npm install

# 运行示例
npx tsx basic/01-simple-usage.ts
```

### 方式三：使用编译后的代码

先构建主项目，然后示例会自动使用编译后的代码：

```bash
# 1. 构建主项目
npm run build

# 2. 运行示例（会使用 dist 目录中的编译后代码）
node --loader tsx basic/01-simple-usage.ts
```

## 示例列表

### 基础用法示例

基础用法示例涵盖了常见的配置管理场景：

```bash
# 示例 1: 简单的配置服务
bun basic/01-simple-usage.ts

# 示例 2: 带选项的配置服务（默认值、防抖、文件监听）
bun basic/02-with-options.ts

# 示例 3: 事件监听
bun basic/03-events.ts

# 示例 4: Stream API
bun basic/04-streams.ts

# 示例 5: 批量操作
bun basic/05-batch-operations.ts
```

### 高级用法示例

高级用法示例展示了库的强大功能：

```bash
# 示例 1: Schema 验证
bun advanced/01-schema-validation.ts

# 示例 2: 配置迁移
bun advanced/02-migrations.ts

# 示例 3: 加密（全文件和字段级）
bun advanced/03-encryption.ts

# 示例 4: Config Composer
bun advanced/04-composer.ts

# 示例 5: 自定义序列化
bun advanced/05-custom-serialization.ts

# 示例 6: 存储抽象层
bun advanced/06-storage-abstraction.ts
```

## 快速开始

### 1. 安装依赖（只需一次）

```bash
# 在项目根目录
bun install
```

### 2. 运行示例（无需构建）

```bash
# 进入 example 目录
cd example

# 运行任意示例
bun basic/01-simple-usage.ts
```

### 3. 查看配置文件

配置文件保存在：
- Linux/Unix: `~/.config/myapp*/config.json`
- macOS: `~/Library/Application Support/myapp*/config.json`
- Windows: `%APPDATA%/myapp*/config.json`

**重要提示：**
- ✅ 示例直接使用源代码，无需构建
- ✅ 修改源代码后，示例会立即使用最新版本
- ✅ 适合开发和测试场景
- ✅ 使用项目根目录的依赖，无需重复安装

## 示例说明

### 基础用法 (basic/)

#### 01-simple-usage.ts
最简单的配置服务示例，展示：
- 创建配置服务
- 设置和读取配置值
- 检查配置是否存在
- 删除和清空配置

#### 02-with-options.ts
展示如何使用配置选项：
- 默认值配置
- 文件监听（检测外部修改）
- 自动保存和防抖
- 事件队列配置

#### 03-events.ts
展示事件监听功能：
- 监听单个键的变化
- 监听所有键的变化
- 取消监听

#### 04-streams.ts
展示 Stream API 的使用：
- 监听单个键的变化流
- 监听所有键的变化流
- Stream 操作（限制、过滤等）

#### 05-batch-operations.ts
展示批量操作：
- 批量设置配置
- 批量更新嵌套配置
- 使用循环批量设置

### 高级用法 (advanced/)

#### 01-schema-validation.ts
展示如何使用 @effect/schema 进行配置验证：
- 定义 Schema
- 类型安全的配置访问
- 运行时验证
- 嵌套结构验证

#### 02-migrations.ts
展示配置迁移系统：
- 版本化的配置迁移
- 类型安全的迁移函数
- 迁移链验证
- 自动迁移

#### 03-encryption.ts
展示加密功能：
- 全文件加密（AES-256-GCM）
- 字段级加密（使用 SENSITIVE_FIELD 注解）
- 使用 Uint8Array 密钥
- 完整性和签名验证

#### 04-composer.ts
展示 Config Composer（多层配置组合）：
- 系统默认值 + 用户偏好
- 只读层和可写层
- 层级优先级和合并
- 禁用/启用层

#### 05-custom-serialization.ts
展示自定义序列化：
- 格式化的 JSON（Pretty Print）
- 带注释的配置文件
- Base64 编码
- 压缩配置

#### 06-storage-abstraction.ts
展示存储抽象层：
- 文件系统存储
- 内存存储（适合测试）
- 自定义路径
- 直接使用存储接口
- 多个配置服务使用不同存储

## 配置文件位置

示例程序默认将配置文件保存在：
- Linux/Unix: `~/.config/myapp*/config.json`
- macOS: `~/Library/Application Support/myapp*/config.json`
- Windows: `%APPDATA%/myapp*/config.json`

你可以打开这些文件查看实际的配置内容。

## 清理

删除示例创建的配置文件：

```bash
# Linux/macOS
rm -rf ~/.config/myapp*

# Windows PowerShell
Remove-Item -Recurse -Force $env:APPDATA\myapp*
```

## 提示

1. 每个示例都是独立的，可以单独运行
2. 示例中的配置文件路径各不相同，不会相互冲突
3. 建议按顺序运行示例，从简单到复杂
4. 运行示例后，可以打开配置文件查看实际内容
5. 某些示例（如文件监听）可能需要手动修改配置文件来触发事件

## 关于示例导入方式

**为什么示例使用相对路径导入？**

示例代码使用：
```typescript
import { makeConfigService } from '../src/index.ts'
```

而不是：
```typescript
import { makeConfigService } from 'electron-effect-config'
```

### 优势对比

| 方式 | 构建要求 | 修改生效 | 适用场景 |
|------|---------|---------|---------|
| 相对路径 `../src/index.ts` | ❌ 不需要 | ✅ 立即生效 | 开发、测试、示例 |
| 包名 `electron-effect-config` | ✅ 需要 `npm run build` | ❌ 需要重新构建 | 生产环境、外部项目 |

### 说明

- **示例代码** - 使用相对路径，方便开发和测试
- **实际项目** - 使用包名导入，需要先构建 (`npm run build`)

## 关于依赖

**零额外依赖：**

示例不需要 `tsx` 或 `npm-run-all`，因为：
- ✅ bun 原生支持 TypeScript（替代 tsx）
- ✅ 自定义 `run-all.ts` 脚本（替代 npm-run-all）

**优势：**
- 🚀 更快的启动速度（快 10-16 倍）
- 📦 零额外依赖
- 🎯 更简洁的项目结构
- 🔧 更灵活的自定义能力

## 故障排除

### 找不到模块 'effect' 或 '@effect/schema'

**原因：** 项目依赖未安装

**解决方法：**
```bash
# 在项目根目录（不是 example 目录）
bun install
```

### 找不到模块 '../src/index.ts'

**原因：** 在错误的目录运行示例

**解决方法：**
```bash
# 确保在 example 目录下运行
cd example
bun basic/01-simple-usage.ts
```

### 类型错误

**原因：** 项目依赖未安装

**解决方法：**
```bash
# 在项目根目录
bun install
```

### 权限错误
确保对配置目录有写权限，或修改示例中的路径。

### 配置文件已存在
删除旧的配置文件：
```bash
# Linux/macOS
rm -rf ~/.config/myapp*

# Windows PowerShell
Remove-Item -Recurse -Force $env:APPDATA\myapp*
```

## 更多信息

完整文档请参考：[../README.md](../README.md)
