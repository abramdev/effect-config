# Effect JS 最佳实践文档

## 目录

- [批处理和缓存最佳实践](#批处理和缓存最佳实践)
- [配置管理最佳实践](#配置管理最佳实践)
- [错误处理最佳实践](#错误处理最佳实践)
- [并发和性能最佳实践](#并发和性能最佳实践)
- [类型安全最佳实践](#类型安全最佳实践)
- [代码组织和架构最佳实践](#代码组织和架构最佳实践)
- [测试最佳实践](#测试最佳实践)
- [资源管理最佳实践](#资源管理最佳实践)
- [日志和监控最佳实践](#日志和监控最佳实践)

---

## 批处理和缓存最佳实践

### 1. 使用 Request 和 RequestResolver 进行 API 批处理

**推荐做法:**
将重复的 API 调用建模为 `Request`,并使用 `RequestResolver` 来批处理这些请求。

**为什么推荐这样做:**

- 减少网络开销和 HTTP 请求数量
- 提高应用程序性能,特别是当多个请求共享相同输入参数时
- 将复杂度从业务逻辑中解耦

**示例代码:**

```ts
import { Request, RequestResolver } from 'effect'

// 定义请求类型
interface GetUserById extends Request.Request<User, GetUserError> {
  readonly _tag: 'GetUserById'
  readonly id: number
}

const GetUserById = Request.tagged<GetUserById>('GetUserById')

// 创建批处理解析器
const GetUserByIdResolver = RequestResolver.makeBatched((requests: ReadonlyArray<GetUserById>) =>
  Effect.tryPromise({
    try: () =>
      fetch('https://api.example.com/getUserByIdBatch', {
        method: 'POST',
        body: JSON.stringify({ users: requests.map(({ id }) => ({ id })) }),
      }).then((res) => res.json()),
    catch: () => new GetUserError(),
  }),
)

// 使用查询
const getUserById = (id: number) => Effect.request(GetUserById({ id }), GetUserByIdResolver)
```

**避免的反模式:**

```ts
// ❌ 避免:为每个项目单独调用 API
const program = Effect.gen(function* () {
  const todos = yield* getTodos
  yield* Effect.forEach(todos, (todo) => notifyOwner(todo), {
    concurrency: 'unbounded',
  })
}) // 这会导致 1 + 2n 个 API 调用
```

---

### 2. 在 Effect.forEach 中启用批处理

**推荐做法:**
使用 `batching: true` 选项来自动批处理相似的请求。

**为什么推荐这样做:**

- Effect 会自动识别可批处理的请求并组合它们
- 无需手动管理批处理逻辑
- 保持代码简洁,专注于业务逻辑

**示例代码:**

```ts
const program = Effect.gen(function* () {
  const todos = yield* getTodos
  yield* Effect.forEach(todos, (todo) => notifyOwner(todo), {
    batching: true, // 启用自动批处理
  })
})
// 这只会执行 3 个查询,而不是 1 + 2n 个
```

**避免的反模式:**

```ts
// ❌ 避免:使用 unbounded 并发而不启用批处理
const program = Effect.gen(function* () {
  const todos = yield* getTodos
  yield* Effect.forEach(todos, (todo) => notifyOwner(todo), {
    concurrency: 'unbounded',
  })
}).pipe(Effect.withRequestBatching(false)) // 禁用批处理会降低性能
```

---

### 3. 为请求启用缓存

**推荐做法:**
使用 `Effect.withRequestCaching(true)` 为昂贵的操作启用缓存。

**为什么推荐这样做:**

- 避免在短时间内重复获取相同数据
- 减少服务器和网络负载
- 改善响应时间

**示例代码:**

```ts
const getUserById = (id: number) =>
  Effect.request(GetUserById({ id }), GetUserByIdResolver).pipe(
    Effect.withRequestCaching(true), // 启用缓存,默认 TTL 为 1 分钟
  )
```

---

### 4. 自定义缓存配置

**推荐做法:**
使用 `Request.makeCache` 创建自定义缓存,设置适当的容量和 TTL。

**为什么推荐这样做:**

- 根据应用程序需求优化缓存行为
- 控制内存使用
- 为不同的操作配置不同的缓存策略

**示例代码:**

```ts
const program = Effect.gen(function* () {
  const todos = yield* getTodos
  yield* Effect.forEach(todos, (todo) => notifyOwner(todo), {
    concurrency: 'unbounded',
  })
}).pipe(
  Effect.repeat(Schedule.fixed('10 seconds')),
  Effect.provide(
    Layer.setRequestCache(Request.makeCache({ capacity: 256, timeToLive: '60 minutes' })),
  ),
)
```

---

## 配置管理最佳实践

### 1. 使用 Config.redacted 处理敏感信息

**推荐做法:**
对 API 密钥、密码等敏感配置使用 `Config.redacted`。

**为什么推荐这样做:**

- 防止敏感信息被意外记录到日志中
- 提供额外的安全层
- 仍然可以通过 `Redacted.value` 在需要时访问真实值

**示例代码:**

```ts
const program = Effect.gen(function* () {
  const apiKey = yield* Config.redacted('API_KEY')

  console.log(`API Key: ${apiKey}`) // 输出: <redacted>
  const realValue = Redacted.value(apiKey) // 访问真实值
})
```

**避免的反模式:**

```ts
// ❌ 避免:直接记录敏感信息
const apiKey = yield * Config.string('API_KEY')
console.log(`API Key: ${apiKey}`) // 危险!会泄露密钥
```

---

### 2. 使用 Config.withDefault 提供默认值

**推荐做法:**
为可选配置使用 `Config.withDefault` 提供合理的默认值。

**为什么推荐这样做:**

- 提高应用程序的可配置性
- 允许在不同环境中使用不同的配置
- 避免因缺少配置而导致应用程序崩溃

**示例代码:**

```ts
const program = Effect.gen(function* () {
  const host = yield* Config.string('HOST')
  const port = yield* Config.number('PORT').pipe(
    Config.withDefault(8080), // 提供默认端口
  )
  console.log(`Application started: ${host}:${port}`)
})
```

---

### 3. 使用嵌套配置组织配置

**推荐做法:**
使用 `Config.nested` 将相关配置组织在命名空间下。

**为什么推荐这样做:**

- 提高配置的可读性和可维护性
- 避免配置键冲突
- 使配置结构更清晰

**示例代码:**

```ts
const serviceConfig = Config.map(
  Config.all([
    Config.nested(Config.all([Config.string('HOST'), Config.number('PORT')]), 'SERVER'),
    Config.number('TIMEOUT'),
  ]),
  ([[host, port], timeout]) => new ServiceConfig(host, port, timeout),
)
// 期望的环境变量: SERVER_HOST, SERVER_PORT, TIMEOUT
```

---

### 4. 在测试中使用 ConfigProvider.fromMap

**推荐做法:**
在测试中使用 `ConfigProvider.fromMap` 创建模拟配置,避免依赖环境变量。

**为什么推荐这样做:**

- 使测试更加隔离和可预测
- 避免在测试中设置真实的环境变量
- 简化测试设置

**示例代码:**

```ts
const mockConfigProvider = ConfigProvider.fromMap(
  new Map([
    ['HOST', 'localhost'],
    ['PORT', '8080'],
  ]),
)

Effect.runPromise(Effect.withConfigProvider(program, mockConfigProvider))
```

---

### 5. 使用 Schema 验证配置

**推荐做法:**
使用 `Schema` 模块为配置值添加验证规则。

**为什么推荐这样做:**

- 确保配置值符合预期格式
- 提供类型安全的配置解析
- 在配置加载时尽早发现错误

**示例代码:**

```ts
import { Schema } from 'effect'

const myConfig = Schema.Config(
  'Foo',
  Schema.String.pipe(Schema.minLength(4)), // 验证至少 4 个字符
)
```

---

## 错误处理最佳实践

### 1. 使用 TaggedError 进行类型化错误处理

**推荐做法:**
使用 `Data.TaggedError` 创建带有 `_tag` 字段的错误类型。

**为什么推荐这样做:**

- 使错误类型可区分且可序列化
- 支持模式匹配
- 便于错误跟踪和日志记录

**示例代码:**

```ts
import { Data } from 'effect'

class NetworkError extends Data.TaggedError('NetworkError')<{
  readonly url: string
  readonly statusCode: number
}> {}

class ValidationError extends Data.TaggedError('ValidationError')<{
  readonly field: string
  readonly message: string
}> {}

// 在代码中使用
const program = Effect.gen(function* () {
  const response = yield* fetchData()
  if (!response.ok) {
    yield* Effect.fail(
      new NetworkError({
        url: response.url,
        statusCode: response.status,
      }),
    )
  }
})
```

---

### 2. 使用 Effect.catchTag 捕获特定错误

**推荐做法:**
使用 `Effect.catchTag` 针对不同类型的错误实现特定的恢复逻辑。

**为什么推荐这样做:**

- 类型安全的错误处理
- 清晰的错误恢复路径
- 避免将不同类型的错误混在一起处理

**示例代码:**

```ts
const program = fetchData().pipe(
  Effect.catchTag('NetworkError', (error) =>
    Effect.retry(Effect.fail(error), Schedule.exponential('100 millis', 1.5)),
  ),
  Effect.catchTag('ValidationError', (error) =>
    Effect.log(`Validation failed for field: ${error.field}`),
  ),
)
```

---

### 3. 使用 ExecutionPlan 进行结构化错误恢复

**推荐做法:**
使用 `ExecutionPlan` 定义重试和回退策略。

**为什么推荐这样做:**

- 声明式地定义错误处理逻辑
- 支持多个回退步骤
- 集中控制重试行为

**示例代码:**

```ts
const DadJokePlan = ExecutionPlan.make(
  {
    provide: OpenAiLanguageModel.model('gpt-4o'),
    attempts: 3,
    schedule: Schedule.exponential('100 millis', 1.5),
    while: (error: NetworkError | ProviderOutage) => error._tag === 'NetworkError',
  },
  {
    provide: AnthropicLanguageModel.model('claude-4-sonnet-20250514'),
    attempts: 2,
    schedule: Schedule.exponential('100 millis', 1.5),
    while: (error: NetworkError | ProviderOutage) => error._tag === 'ProviderOutage',
  },
)

const program = generateDadJoke.pipe(Effect.withExecutionPlan(DadJokePlan))
```

---

## 并发和性能最佳实践

### 1. 使用 Effect.forEach 进行并发操作

**推荐做法:**
使用 `Effect.forEach` 配合适当的并发控制来处理批量操作。

**为什么推荐这样做:**

- 利用 Effect 的结构化并发模型
- 自动管理资源清理和中断
- 类型安全的错误处理

**示例代码:**

```ts
const program = Effect.gen(function* () {
  const todos = yield* getTodos
  yield* Effect.forEach(todos, (todo) => notifyOwner(todo), {
    concurrency: 'unbounded', // 或指定数字如 10
  })
})
```

---

### 2. 使用 Effect.all 并行执行独立效果

**推荐做法:**
当多个效果可以并行执行且不相互依赖时,使用 `Effect.all`。

**为什么推荐这样做:**

- 最大化利用并发
- 减少总执行时间
- 保持类型安全

**示例代码:**

```ts
const program = Effect.all([fetchUsers(), fetchPosts(), fetchComments()], {
  concurrency: 'unbounded',
})
```

**避免的反模式:**

```ts
// ❌ 避免:顺序执行可以并行的操作
const program = Effect.gen(function* () {
  const users = yield* fetchUsers()
  const posts = yield* fetchPosts() // 等待 users 完成
  const comments = yield* fetchComments() // 等待 posts 完成
})
```

---

### 3. 使用 Effect.fork 和 Fiber.join 进行长时间运行的任务

**推荐做法:**
使用 `Effect.fork` 启动后台任务,并在需要时使用 `Fiber.join` 等待结果。

**为什么推荐这样做:**

- 允许不阻塞主执行流程地启动任务
- 保留对运行任务的引用
- 支持任务取消

**示例代码:**

```ts
const program = Effect.gen(function* () {
  const longRunningTask = yield* Effect.fork(task(2_000, 'long running task'))

  const r1 = yield* task(200, 'task 2')
  const r2 = yield* task(100, 'task 3')

  return {
    r1,
    r2,
    r0: yield* Fiber.join(longRunningTask),
  }
})
```

---

### 4. 使用 Effect.raceAll 实现竞速模式

**推荐做法:**
使用 `Effect.raceAll` 或 `Effect.raceFirst` 来实现"最快响应者获胜"模式。

**为什么推荐这样做:**

- 从多个提供者中选择最快的响应
- 适用于缓存回退或多数据源场景
- 自动处理失败

**示例代码:**

```ts
const program = Effect.raceAll([fetchFromPrimary(), fetchFromCache(), fetchFromBackup()])
```

---

## 类型安全最佳实践

### 1. 使用精确的类型定义而非原始类型

**推荐做法:**
使用 Branded Types 或精确类型来标识符,避免直接使用原始类型。

**为什么推荐这样做:**

- 防止混淆不同域的标识符
- 提高代码可读性
- 编译时类型检查防止错误

**示例代码:**

```ts
// ❌ 避免:直接使用 number 作为 ID
const userId: number = 1

// ✅ 推荐:使用品牌类型
type UserId = number & { readonly __brand: unique symbol }
const UserId = (id: number): UserId => id as UserId
```

---

### 2. 使用 Effect.Tag 定义服务

**推荐做法:**
使用 `Effect.Tag` 来定义服务,而不是使用原始接口。

**为什么推荐这样做:**

- 简化服务访问语法
- 类型安全的依赖注入
- 支持静态方法访问

**示例代码:**

```ts
class Notifications extends Effect.Tag('Notifications')<
  Notifications,
  { readonly notify: (message: string) => Effect.Effect<void> }
>() {
  static Live = Layer.succeed(this, {
    notify: (message) => Console.log(message),
  })
}

// 使用服务
const program = Notifications.notify('Hello, world!')
```

---

### 3. 使用 Schema 进行运行时验证

**推荐做法:**
使用 `Schema` 模块进行数据的运行时验证和编码/解码。

**为什么推荐这样做:**

- 将编译时类型和运行时验证统一起来
- 支持 JSON 编码/解码
- 集成到 Effect 生态系统

**示例代码:**

```ts
import { Schema } from 'effect'

class User extends Schema.Class<User>('User')({
  id: Schema.String,
  name: Schema.String.pipe(Schema.minLength(2)),
  email: Schema.String.pipe(Schema.email),
}) {}

const parseUser = (data: unknown) => Schema.decodeUnknown(User)(data)
```

---

### 4. 使用 Effect.Effect 而非 Promise 进行类型化的异步操作

**推荐做法:**
使用 `Effect.Effect<A, E, R>` 而不是 `Promise<A>` 来获得类型安全的异步操作。

**为什么推荐这样做:**

- 类型化的错误处理
- 可追踪的依赖关系
- 结构化并发支持

**示例代码:**

```ts
// ❌ 避免:无法类型化错误
const fetchData: Promise<User> = fetch('/user').then((r) => r.json())

// ✅ 推荐:类型化错误和依赖
const fetchData: Effect.Effect<User, HttpError, HttpClient> = HttpClient.HttpClient.pipe(
  Effect.flatMap((http) => http.get('/user').pipe(HttpClientResponse.schemaBodyJson(User))),
)
```

---

## 代码组织和架构最佳实践

### 1. 使用 Layer 组织依赖关系

**推荐做法:**
使用 `Layer` 来描述服务的依赖关系和初始化逻辑。

**为什么推荐这样做:**

- 将应用程序结构与实现细节分离
- 支持轻松替换实现(如测试时)
- 自动管理资源生命周期

**示例代码:**

```ts
const DatabaseLive = Layer.effect(
  Database,
  Effect.gen(function* () {
    const config = yield* Config.string('DATABASE_URL')
    return { pool: new Pool(config) }
  }),
)

const UserServiceLive = Layer.effect(
  UserService,
  Effect.gen(function* () {
    const db = yield* Database
    return { getUser: (id) => db.query('SELECT * FROM users WHERE id = ?', [id]) }
  }),
)

const AppLive = Layer.mergeAll(DatabaseLive, UserServiceLive)
```

---

### 2. 使用 ManagedRuntime 管理应用程序生命周期

**推荐做法:**
使用 `ManagedRuntime.make` 创建顶层运行时来管理整个应用程序的生命周期。

**为什么推荐这样做:**

- 简化入口点
- 集中管理资源配置
- 支持优雅关闭

**示例代码:**

```ts
const appLayer = Layer.mergeAll(
  Logger.replace(Logger.defaultLogger, simpleLogger),
  UserServiceLive,
  DatabaseLive,
)

const runtime = ManagedRuntime.make(appLayer)

async function main() {
  await runtime.runPromise(program)
  await runtime.dispose() // 清理资源
}
```

---

### 3. 将服务实现与接口分离

**推荐做法:**
定义服务接口,并提供独立的实现层。

**为什么推荐这样做:**

- 支持轻松替换实现
- 简化测试(使用模拟实现)
- 遵循依赖倒置原则

**示例代码:**

```ts
// 接口定义
interface UserService {
  readonly getUser: (id: number) => Effect.Effect<User, NotFoundError>
}

// 生产实现
const UserServiceLive = Layer.succeed(UserService, {
  getUser: (id) => db.query('SELECT * FROM users WHERE id = ?', [id]),
})

// 测试实现
const UserServiceMock = Layer.succeed(UserService, {
  getUser: (id) => Effect.succeed({ id, name: 'Mock User' }),
})
```

---

### 4. 使用 Effect.gen 编写可读的异步流程

**推荐做法:**
使用 `Effect.gen` 而不是嵌套的 `.pipe()` 来编写复杂的异步流程。

**为什么推荐这样做:**

- 类似 async/await 的可读性
- 类型安全的 yield
- 保持函数式编程的优势

**示例代码:**

```ts
// ✅ 推荐:使用 Effect.gen
const program = Effect.gen(function* () {
  const user = yield* getUser(userId)
  const posts = yield* getPosts(user.id)
  const enriched = yield* enrichPosts(posts)
  return { user, posts: enriched }
})

// ❌ 避免:深度嵌套的 pipe
const program = getUser(userId).pipe(
  Effect.flatMap((user) =>
    getPosts(user.id).pipe(
      Effect.flatMap((posts) =>
        enrichPosts(posts).pipe(Effect.map((enriched) => ({ user, posts: enriched }))),
      ),
    ),
  ),
)
```

---

## 测试最佳实践

### 1. 使用 ConfigProvider.fromMap 模拟配置

**推荐做法:**
在测试中创建模拟配置提供者以避免依赖真实的环境变量。

**为什么推荐这样做:**

- 使测试隔离且可重复
- 避免在测试环境中设置真实配置
- 简化测试设置

**示例代码:**

```ts
const mockConfig = ConfigProvider.fromMap(
  new Map([
    ['API_URL', 'http://localhost:8080'],
    ['TIMEOUT', '5000'],
  ]),
)

test('should load configuration', () => {
  const program = Config.string('API_URL')
  const result = Effect.runSync(Effect.withConfigProvider(program, mockConfig))
  assertEquals(result, 'http://localhost:8080')
})
```

---

### 2. 使用 Layer.succeed 提供模拟服务

**推荐做法:**
为测试创建模拟服务层,而不是使用真实实现。

**为什么推荐这样做:**

- 快速、隔离的测试
- 控制服务行为
- 避免外部依赖(如数据库、API)

**示例代码:**

```ts
const UserServiceMock = Layer.succeed(UserService, {
  getUser: (id) =>
    Effect.succeed({
      id,
      name: `Mock User ${id}`,
    }),
})

test('should get user', () => {
  const program = UserService.pipe(Effect.flatMap((service) => service.getUser(1)))
  const result = Effect.runSync(Effect.provide(program, UserServiceMock))
  assertEquals(result, { id: 1, name: 'Mock User 1' })
})
```

---

### 3. 使用 Effect.runSync 进行同步测试

**推荐做法:**
对于测试,使用 `Effect.runSync` 而不是 `Effect.runPromise`,除非必要。

**为什么推荐这样做:**

- 更简单的测试代码
- 直接断言结果
- 不需要 async/await

**示例代码:**

```ts
test('should add numbers', () => {
  const program = Effect.gen(function* () {
    const a = yield* Effect.succeed(1)
    const b = yield* Effect.succeed(2)
    return a + b
  })
  const result = Effect.runSync(program)
  assertEquals(result, 3)
})
```

---

## 资源管理最佳实践

### 1. 使用 Effect.acquireRelease 管理资源

**推荐做法:**
使用 `Effect.acquireRelease` 确保资源被正确获取和释放。

**为什么推荐这样做:**

- 自动资源清理,即使发生错误
- 避免资源泄漏
- 支持依赖的资源链

**示例代码:**

```ts
const readFile = (path: string) =>
  Effect.acquireRelease(
    Effect.tryPromise({
      try: () => fs.promises.open(path, 'r'),
      catch: (error) => new IOError(String(error)),
    }),
    (file) =>
      Effect.tryPromise({
        try: () => file.close(),
        catch: (error) => new IOError(String(error)),
      }),
  )

const program = Effect.gen(function* () {
  const file = yield* readFile('example.txt')
  // 使用 file
})
```

---

### 2. 使用 Effect.scoped 管理短期资源

**推荐做法:**
对于需要在作用域结束时清理的资源,使用 `Effect.scoped`。

**为什么推荐这样做:**

- 自动清理临时资源
- 支持嵌套作用域
- 确保资源按正确顺序释放

**示例代码:**

```ts
const program = Effect.scoped(
  Effect.gen(function* () {
    const tempFile = yield* createTempFile()
    const result = yield* processFile(tempFile)
    return result // tempFile 会自动删除
  }),
)
```

---

### 3. 使用 Layer 描述资源依赖

**推荐做法:**
使用 `Layer` 来描述资源之间的依赖关系。

**为什么推荐这样做:**

- 自动处理依赖顺序
- 确保资源按正确顺序初始化和清理
- 支持资源共享

**示例代码:**

```ts
const DatabasePoolLive = Layer.scoped(
  Effect.gen(function* () {
    const config = yield* Config.string("DB_URL")
    const pool = new Pool(config)

    // 确保在层结束时清理
    Effect.addFinalizer(() => Effect.sync(() => pool.close()))

    return pool
  })
)

const UserServiceLive = Layer.effect(UserService, Effect.gen(function* () {
  const pool = yield* DatabasePool
  return {
    getUser: (id) => Effect.promise(() => pool.query(...))
  }
}))
```

---

## 日志和监控最佳实践

### 1. 使用 Effect 内置的日志系统

**推荐做法:**
使用 Effect 的内置日志系统而不是 `console.log`。

**为什么推荐这样做:**

- 结构化日志
- 支持不同日志级别
- 可以轻松替换日志实现

**示例代码:**

```ts
const program = Effect.gen(function* () {
  yield* Effect.log('Application started')
  yield* Effect.logInfo('Processing data')
  yield* Effect.logWarning('Cache miss')
  yield* Effect.logError('Connection failed')
})
```

---

### 2. 替换默认日志实现

**推荐做法:**
使用 `Logger.replace` 或自定义日志层来替换默认日志实现。

**为什么推荐这样做:**

- 集成外部日志服务
- 自定义日志格式
- 添加额外的元数据

**示例代码:**

```ts
const customLogger = Logger.make(({ message, level, annotations }) =>
  Effect.sync(() => console.log(`[${level}] ${message}`, annotations)),
)

const appLayer = Logger.replace(Logger.defaultLogger, customLogger)
```

---

### 3. 使用 Effect.annotateLog 添加上下文

**推荐做法:**
使用 `Effect.annotateLog` 为日志条目添加结构化元数据。

**为什么推荐这样做:**

- 更好的日志搜索和过滤
- 结构化的日志分析
- 追踪请求上下文

**示例代码:**

```ts
const program = Effect.gen(function* () {
  const requestId = yield* generateRequestId()

  return Effect.log('Processing request').pipe(
    Effect.annotateLog('requestId', requestId),
    Effect.annotateLog('userId', 123),
  )
})
```

---

### 4. 使用 Tracing 追踪分布式操作

**推荐做法:**
利用 Effect 的内置 tracing 功能来跟踪跨服务的操作。

**为什么推荐这样做:**

- 理解跨多个服务的请求流
- 性能分析
- 调试分布式问题

**示例代码:**

```ts
const program = Effect.gen(function* () {
  const span = yield* Effect.withSpan('processOrder', { orderId: 123 })

  const user = yield* Effect.withSpan('fetchUser', () => getUser(userId))
  const inventory = yield* Effect.withSpan('checkInventory', () => checkInventory(itemId))

  return { user, inventory }
})
```
