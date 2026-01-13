/**
 * 高级用法示例 4: Config Composer
 *
 * 展示如何使用配置组合器来管理多层配置
 *
 * 注意：此示例使用 MemoryStorage（内存存储），数据不会持久化到文件。
 * 实际项目中请使用 FileSystemStorage 进行持久化存储。
 */

import {
  MemoryStorage,
  StorageTag,
  makeConfigService,
  makeConfigComposerService,
} from '../../src/index.ts'
import * as Effect from 'effect/Effect'

// 创建内存存储实例（每个配置服务使用独立的存储）
const storage1 = new MemoryStorage({
  initialConfig: {
    theme: 'light',
    language: 'en-US',
    maxConnections: 100,
  },
})
const storage2 = new MemoryStorage({
  initialConfig: {
    theme: 'dark',
    fontSize: 14,
    notifications: true,
  },
})
const storage3 = new MemoryStorage({
  initialConfig: {
    fontSize: 16,
    tabSize: 2,
  },
})

// 创建并运行配置程序
Effect.runPromise(
  Effect.gen(function* () {
    // 创建多个配置层
    const systemDefaults = yield* makeConfigService({
      defaults: {
        theme: 'light',
        language: 'en-US',
        maxConnections: 100,
      },
    }).pipe(
      Effect.provideService(StorageTag, storage1),
      Effect.scoped,
    )

    const userPreferences = yield* makeConfigService({
      defaults: {
        theme: 'dark',
        fontSize: 14,
        notifications: true,
      },
    }).pipe(
      Effect.provideService(StorageTag, storage2),
      Effect.scoped,
    )

    const workspaceOverrides = yield* makeConfigService({
      defaults: {
        fontSize: 16,
        tabSize: 2,
      },
    }).pipe(
      Effect.provideService(StorageTag, storage3),
      Effect.scoped,
    )

    // 创建组合器
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'system',
          policy: { readOnly: true }, // 系统默认值只读
          service: systemDefaults,
        },
        {
          name: 'user',
          service: userPreferences,
        },
        {
          name: 'workspace',
          service: workspaceOverrides,
        },
      ],
      defaultWriteLayer: 'user',
    })

    console.log('=== 高级示例 4: Config Composer ===\n')

    console.log('1. 读取合并后的配置（后面的层覆盖前面的层）...')
    const theme = yield* composer.get('theme')
    const language = yield* composer.get('language')
    const fontSize = yield* composer.get('fontSize')
    const tabSize = yield* composer.get('tabSize')
    const maxConnections = yield* composer.get('maxConnections')

    console.log(`theme: ${theme.value} (来自 user 层，覆盖了 system)`)
    console.log(`language: ${language.value} (来自 system 层)`)
    console.log(`fontSize: ${fontSize.value} (来自 workspace 层，覆盖了 user)`)
    console.log(`tabSize: ${tabSize.value} (来自 workspace 层)`)
    console.log(`maxConnections: ${maxConnections.value} (来自 system 层)\n`)

    console.log('2. 写入配置（默认写入 user 层）...')
    yield* composer.set('theme', 'dim')
    console.log('✓ 已写入 user 层\n')

    console.log('3. 显式指定写入目标层...')
    yield* composer.set('fontSize', 18, { targetLayerName: 'workspace' })
    console.log('✓ 已写入 workspace 层\n')

    console.log('4. 尝试写入只读层（会失败）...')
    const writeResult = yield* Effect.either(
      composer.set('maxConnections', 200, { targetLayerName: 'system' }),
    )
    if (writeResult._tag === 'Left') {
      console.log(`✓ 写入被拒绝: ${writeResult.left.message}\n`)
    }

    console.log('5. 检查特定层的值...')
    const systemTheme = yield* composer.inspect('system', 'theme')
    const userTheme = yield* composer.inspect('user', 'theme')
    const workspaceFontSize = yield* composer.inspect('workspace', 'fontSize')
    const userFontSize = yield* composer.inspect('user', 'fontSize')

    console.log(`system.theme: ${systemTheme.value}`)
    console.log(`user.theme: ${userTheme.value}`)
    console.log(`workspace.fontSize: ${workspaceFontSize.value}`)
    console.log(`user.fontSize: ${userFontSize.value}\n`)

    console.log('6. 批量设置配置...')
    yield* composer.set(
      {
        'editor.tabSize': 4,
        'editor.wordWrap': true,
        'editor.minimap': false,
      },
      { targetLayerName: 'workspace' },
    )
    console.log('✓ 已批量写入 workspace 层\n')

    console.log('7. 监听合并后的配置变化...')
    const unsubscribe = yield* composer.onAnyChange((event) => {
      console.log(
        `[事件] ${event.key} 从 "${event.oldValue}" 变为 "${event.newValue}"`,
      )
    })

    console.log('触发一些变化...')
    yield* composer.set('theme', 'light')
    yield* Effect.sleep('100 millis')
    yield* composer.set('language', 'zh-CN', { targetLayerName: 'user' })
    yield* Effect.sleep('100 millis')

    yield* unsubscribe
    console.log('\n✓ 已取消监听\n')

    console.log('8. 禁用某个层...')
    yield* composer.set('notifications', false, { targetLayerName: 'user' })
    yield* composer.disableLayer('user')
    const notifBefore = yield* composer.get('notifications')
    console.log(`禁用 user 层后的 notifications: ${notifBefore.value}`)

    yield* composer.enableLayer('user')
    const notitAfter = yield* composer.get('notifications')
    console.log(`重新启用 user 层后的 notifications: ${notitAfter.value}\n`)

    console.log('提示: Config Composer 适用于以下场景:')
    console.log('- 系统默认值 + 用户偏好设置')
    console.log('- 全局配置 + 工作区/项目配置')
    console.log('- 多租户系统的共享和独立配置')
    console.log('- 插件系统的基础配置和扩展配置\n')
  }),
)
