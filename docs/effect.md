# Effect JS 常用函数分类整理

## 1. Effect 基础构造函数

| 函数                | 作用                      | 基本用法                                                                 |
| ------------------- | ------------------------- | ------------------------------------------------------------------------ |
| `Effect.succeed`    | 创建成功的 Effect         | `Effect.succeed(42)`                                                     |
| `Effect.fail`       | 创建失败的 Effect         | `Effect.fail("error")`                                                   |
| `Effect.void`       | 创建返回 void 的 Effect   | `Effect.void`                                                            |
| `Effect.sync`       | 从同步函数创建 Effect     | `Effect.sync(() => 1 + 1)`                                               |
| `Effect.async`      | 从异步回调创建 Effect     | `Effect.async((cb) => {...})`                                            |
| `Effect.try`        | 包装可能抛异常的同步函数  | `Effect.try({ try: () => JSON.parse(s), catch: (e) => new Error() })`    |
| `Effect.tryPromise` | 包装可能抛异常的异步函数  | `Effect.tryPromise({ try: () => fetch(url), catch: () => new Error() })` |
| `Effect.promise`    | 从 Promise 创建 Effect    | `Effect.promise(() => fetch(url))`                                       |
| `Effect.never`      | 永不完成的 Effect         | `Effect.never`                                                           |
| `Effect.gen`        | 使用生成器语法组合 Effect | `Effect.gen(function* () { const x = yield* effect; return x })`         |
| `Effect.Do`         | 使用 Do 符号绑定变量      | `Effect.Do.pipe(Effect.bind("x", () => Effect.succeed(1)))`              |
| `Effect.if`         | 条件执行 Effect           | `Effect.if(condition, { onTrue: effect1, onFalse: effect2 })`            |

## 2. 组合函数

| 函数                 | 作用                    | 基本用法                                                    |
| -------------------- | ----------------------- | ----------------------------------------------------------- |
| `Effect.andThen`     | 链式组合,类似 flatMap   | `effect1.pipe(Effect.andThen((x) => effect2))`              |
| `Effect.flatMap`     | 扁平化映射              | `Effect.flatMap((x) => effect2)`                            |
| `Effect.map`         | 映射成功值              | `effect.pipe(Effect.map((x) => x * 2))`                     |
| `Effect.mapBoth`     | 同时映射成功和失败值    | `effect.pipe(Effect.mapBoth(s => s + 1, e => new Error()))` |
| `Effect.mapError`    | 映射错误值              | `effect.pipe(Effect.mapError((e) => new Error()))`          |
| `Effect.pipe`        | 管道组合                | `effect.pipe(Effect.map(f), Effect.andThen(g))`             |
| `Effect.all`         | 并行执行多个 Effect     | `Effect.all([effect1, effect2])`                            |
| `Effect.forEach`     | 遍历数组执行 Effect     | `Effect.forEach([1, 2, 3], (n) => Effect.succeed(n * 2))`   |
| `Effect.zip`         | 合并两个 Effect         | `Effect.zip(effect1, effect2)`                              |
| `Effect.zipWith`     | 使用函数合并两个 Effect | `Effect.zipWith(effect1, effect2, (a, b) => a + b)`         |
| `Effect.race`        | 竞争执行,返回先完成的   | `Effect.race(effect1, effect2)`                             |
| `Effect.raceAll`     | 多个竞争执行            | `Effect.raceAll([effect1, effect2, effect3])`               |
| `Effect.merge`       | 合并多个 Effect         | `Effect.merge(effect1, effect2)`                            |
| `Effect.validate`    | 验证并收集所有结果      | `Effect.validate([effect1, effect2])`                       |
| `Effect.validateAll` | 验证所有结果            | `Effect.validateAll(effects, identity)`                     |

## 3. 错误处理

| 函数                   | 作用                  | 基本用法                                                       |
| ---------------------- | --------------------- | -------------------------------------------------------------- |
| `Effect.catchAll`      | 捕获所有错误          | `effect.pipe(Effect.catchAll((e) => Effect.succeed(default)))` |
| `Effect.catchAllCause` | 捕获所有原因          | `effect.pipe(Effect.catchAllCause((cause) => ...))`            |
| `Effect.catchTag`      | 按标签捕获错误        | `effect.pipe(Effect.catchTag("MyError", (e) => ...))`          |
| `Effect.catchSome`     | 捕获部分错误          | `effect.pipe(Effect.catchSome((e) => Option.some(recovery)))`  |
| `Effect.catchIf`       | 按条件捕获错误        | `effect.pipe(Effect.catchIf((e) => e.message === "xxx"))`      |
| `Effect.orElse`        | 失败时执行备用 Effect | `effect.pipe(Effect.orElse(() => fallback))`                   |
| `Effect.orElseSucceed` | 失败时返回成功值      | `effect.pipe(Effect.orElseSucceed(() => default))`             |
| `Effect.orElseFail`    | 失败时返回另一个错误  | `effect.pipe(Effect.orElseFail(() => new Error()))`            |
| `Effect.match`         | 模式匹配成功和失败    | `effect.pipe(Effect.match({ onSuccess, onFailure }))`          |
| `Effect.matchCause`    | 匹配原因              | `effect.pipe(Effect.matchCause({ onSuccess, onFailure }))`     |
| `Effect.onError`       | 错误时执行副作用      | `effect.pipe(Effect.onError((e) => Effect.log(e.message)))`    |
| `Effect.onExit`        | 退出时执行副作用      | `effect.pipe(Effect.onExit((exit) => ...))`                    |
| `Effect.die`           | 产生致命错误          | `Effect.die(new Error("fatal"))`                               |
| `Effect.orDie`         | 错误时转换为致命错误  | `effect.pipe(Effect.orDie)`                                    |
| `Effect.sandbox`       | 沙盒化错误            | `effect.pipe(Effect.sandbox)`                                  |
| `Effect.unsandbox`     | 取消沙盒              | `effect.pipe(Effect.unsandbox)`                                |

## 4. 并发控制

| 函数                              | 作用              | 基本用法                                                  |
| --------------------------------- | ----------------- | --------------------------------------------------------- |
| `Effect.withConcurrency`          | 设置并发限制      | `effect.pipe(Effect.withConcurrency(10))`                 |
| `Effect.forEach` (带 concurrency) | 控制遍历并发度    | `Effect.forEach(items, fn, { concurrency: "unbounded" })` |
| `Effect.all` (带 concurrency)     | 控制并行度        | `Effect.all(effects, { concurrency: 5 })`                 |
| `Effect.fork`                     | Fork 到独立 Fiber | `effect.pipe(Effect.fork)`                                |
| `Effect.forkDaemon`               | Fork 为守护进程   | `effect.pipe(Effect.forkDaemon)`                          |
| `Effect.forkIn`                   | Fork 到特定 scope | `effect.pipe(Effect.forkIn(scope))`                       |
| `Effect.forkScoped`               | Fork 到当前 scope | `effect.pipe(Effect.forkScoped)`                          |
| `Effect.supervised`               | 受监督执行        | `effect.pipe(Effect.supervised)`                          |
| `Effect.interrupt`                | 中断 Effect       | `Effect.interrupt`                                        |
| `Effect.onInterrupt`              | 中断时执行        | `effect.pipe(Effect.onInterrupt(() => ...))`              |

## 5. 重复和调度

| 函数                   | 作用                 | 基本用法                                                        |
| ---------------------- | -------------------- | --------------------------------------------------------------- |
| `Effect.repeat`        | 按 Schedule 重复执行 | `effect.pipe(Effect.repeat(Schedule.fixed("1 second")))`        |
| `Effect.repeatN`       | 重复 N 次            | `effect.pipe(Effect.repeatN(3))`                                |
| `Effect.repeatOrElse`  | 重复或失败后执行     | `effect.pipe(Effect.repeatOrElse(schedule, (e) => fallback))`   |
| `Effect.retry`         | 按策略重试           | `effect.pipe(Effect.retry(Schedule.exponential("200 millis")))` |
| `Effect.retryOrElse`   | 重试或失败后执行     | `effect.pipe(Effect.retryOrElse(schedule, (e) => fallback))`    |
| `Effect.schedule`      | 按 Schedule 调度     | `effect.pipe(Effect.schedule(Schedule.spaced("1 second")))`     |
| `Schedule.fixed`       | 固定间隔             | `Schedule.fixed("10 seconds")`                                  |
| `Schedule.spaced`      | 等间隔               | `Schedule.spaced("1 second")`                                   |
| `Schedule.exponential` | 指数退避             | `Schedule.exponential("100 millis")`                            |
| `Schedule.fibonacci`   | 斐波那契间隔         | `Schedule.fibonacci("100 millis")`                              |
| `Schedule.recurs`      | 重复 N 次            | `Schedule.recurs(5)`                                            |
| `Schedule.forever`     | 永久重复             | `Schedule.forever`                                              |
| `Schedule.once`        | 只执行一次           | `Schedule.once`                                                 |
| `Schedule.jittered`    | 添加抖动             | `Schedule.exponential("100 millis").pipe(Schedule.jittered())`  |

## 6. 配置相关 (Config)

| 函数                        | 作用                 | 基本用法                                                               |
| --------------------------- | -------------------- | ---------------------------------------------------------------------- |
| `Config.string`             | 读取字符串配置       | `Config.string("HOST")`                                                |
| `Config.number`             | 读取数字配置         | `Config.number("PORT")`                                                |
| `Config.integer`            | 读取整数配置         | `Config.integer("COUNT")`                                              |
| `Config.boolean`            | 读取布尔值配置       | `Config.boolean("DEBUG")`                                              |
| `Config.date`               | 读取日期配置         | `Config.date("START_DATE")`                                            |
| `Config.duration`           | 读取持续时间配置     | `Config.duration("TIMEOUT")`                                           |
| `Config.url`                | 读取 URL 配置        | `Config.url("API_URL")`                                                |
| `Config.logLevel`           | 读取日志级别         | `Config.logLevel("LOG_LEVEL")`                                         |
| `Config.literal`            | 读取字面量           | `Config.literal(["dev", "prod"])`                                      |
| `Config.redacted`           | 读取敏感配置(脱敏)   | `Config.redacted("API_KEY")`                                           |
| `Config.withDefault`        | 提供默认值           | `Config.number("PORT").pipe(Config.withDefault(8080))`                 |
| `Config.all`                | 组合多个配置         | `Config.all([Config.string("HOST"), Config.number("PORT")])`           |
| `Config.array`              | 读取数组配置         | `Config.array(Config.string(), "ITEMS")`                               |
| `Config.hashMap`            | 读取哈希映射配置     | `Config.hashMap(Config.string(), "MAPPING")`                           |
| `Config.hashSet`            | 读取哈希集合配置     | `Config.hashSet(Config.string(), "TAGS")`                              |
| `Config.option`             | 读取可选配置         | `Config.option(Config.string("OPTIONAL"))`                             |
| `Config.map`                | 转换配置值           | `Config.string("PORT").pipe(Config.map(Number))`                       |
| `Config.validate`           | 验证配置值           | `Config.string("NAME").pipe(Config.validate({ message, validation }))` |
| `Config.nested`             | 嵌套配置命名空间     | `Config.nested(Config.number("PORT"), "SERVER")`                       |
| `Effect.withConfigProvider` | 使用自定义配置提供者 | `Effect.withConfigProvider(program, provider)`                         |

## 7. 数据类型 (Data, Redacted 等)

| 函数                  | 作用               | 基本用法                                                                    |
| --------------------- | ------------------ | --------------------------------------------------------------------------- |
| `Data.TaggedError`    | 创建标签化错误类   | `class MyError extends Data.TaggedError("MyError")<{ message: string }> {}` |
| `Data.TaggedClass`    | 创建标签化类       | `class User extends Data.TaggedClass("User")<{ id: number }> {}`            |
| `Redacted.make`       | 创建脱敏值         | `Redacted.make("secret")`                                                   |
| `Redacted.value`      | 获取脱敏值的实际值 | `Redacted.value(redacted)`                                                  |
| `Redacted.unsafeWipe` | 不安全擦除脱敏值   | `Redacted.unsafeWipe(redacted)`                                             |

## 8. 上下文和依赖注入

| 函数                          | 作用                      | 基本用法                                                                              |
| ----------------------------- | ------------------------- | ------------------------------------------------------------------------------------- |
| `Context.Tag`                 | 创建服务标签              | `class Logger extends Context.Tag("Logger")<Logger, { log: (s: string) => void }> {}` |
| `Effect.Tag`                  | Effect 版本的 Tag         | `class Logger extends Effect.Tag("Logger")<Logger, ServiceShape> {}`                  |
| `Layer.succeed`               | 创建成功层                | `Layer.succeed(Logger, { log: (s) => console.log(s) })`                               |
| `Layer.effect`                | 从 Effect 创建层          | `Layer.effect(Logger, Effect.gen(...))`                                               |
| `Layer.effectDiscard`         | 从 Effect 创建层,丢弃结果 | `Layer.effectDiscard(Logger, effect)`                                                 |
| `Layer.merge`                 | 合并多个层                | `Layer.merge(layer1, layer2)`                                                         |
| `Layer.mergeAll`              | 合并所有层                | `Layer.mergeAll([layer1, layer2, layer3])`                                            |
| `Layer.orElse`                | 层的备用                  | `Layer.orElse(layer1, layer2)`                                                        |
| `Layer.provide`               | 提供层                    | `effect.pipe(Effect.provide(layer))`                                                  |
| `Layer.provideMerge`          | 提供并合并层              | `effect.pipe(Effect.provideMerge(layer))`                                             |
| `Layer.fresh`                 | 创建新实例的层            | `Layer.fresh(originalLayer)`                                                          |
| `Layer.launch`                | 启动层                    | `Layer.launch(layer)`                                                                 |
| `Layer.catchAll`              | 捕获层的错误              | `Layer.catchAll((e) => fallbackLayer)`                                                |
| `Layer.unwrapEffect`          | 从 Effect 中展开层        | `Layer.unwrapEffect(effect)`                                                          |
| `Effect.provide`              | 提供依赖                  | `effect.pipe(Effect.provide(layer))`                                                  |
| `Effect.provideService`       | 提供单个服务              | `effect.pipe(Effect.provideService(Logger, logger))`                                  |
| `Effect.provideServiceEffect` | 通过 Effect 提供服务      | `effect.pipe(Effect.provideServiceEffect(Logger, Effect.succeed(logger)))`            |
| `Effect.serviceOption`        | 获取可选服务              | `Effect.serviceOption(Logger)`                                                        |
| `Context.get`                 | 从上下文获取服务          | `Context.get(context, Logger)`                                                        |
| `Context.add`                 | 向上下文添加服务          | `Context.add(context, Logger, logger)`                                                |
| `Context.empty`               | 创建空上下文              | `Context.empty()`                                                                     |

## 9. 批处理和缓存

| 函数                                  | 作用                   | 基本用法                                                         |
| ------------------------------------- | ---------------------- | ---------------------------------------------------------------- |
| `Effect.request`                      | 执行请求               | `Effect.request(GetUserById({ id }), resolver)`                  |
| `Request.tagged`                      | 创建标签化请求构造器   | `const GetUserById = Request.tagged<GetUserById>("GetUserById")` |
| `Request.completeEffect`              | 完成请求               | `Request.completeEffect(request, Effect.succeed(result))`        |
| `Request.complete`                    | 完成请求(同步)         | `Request.complete(request, Exit.succeed(result))`                |
| `Request.completeWithError`           | 完成请求(带错误)       | `Request.completeWithError(request, Exit.fail(error))`           |
| `RequestResolver.fromEffect`          | 从 Effect 创建解析器   | `RequestResolver.fromEffect((req) => Effect.succeed(...))`       |
| `RequestResolver.makeBatched`         | 创建批处理解析器       | `RequestResolver.makeBatched((requests) => ...)`                 |
| `RequestResolver.contextFromServices` | 从服务创建解析器上下文 | `RequestResolver.contextFromServices(HttpService)`               |
| `Effect.withRequestBatching`          | 启用/禁用批处理        | `effect.pipe(Effect.withRequestBatching(true))`                  |
| `Effect.withRequestCaching`           | 启用请求缓存           | `effect.pipe(Effect.withRequestCaching(true))`                   |
| `Effect.withRequestCache`             | 设置自定义缓存         | `effect.pipe(Effect.withRequestCache(cache))`                    |
| `Request.makeCache`                   | 创建请求缓存           | `Request.makeCache({ capacity: 256, timeToLive: "60 minutes" })` |
| `Effect.cached`                       | 缓存 Effect 结果       | `effect.pipe(Effect.cached)`                                     |
| `Effect.cachedInvalidateWithTTL`      | 带过期的缓存           | `effect.pipe(Effect.cachedInvalidateWithTTL("60 seconds"))`      |

## 10. 运行和执行

| 函数                     | 作用                    | 基本用法                            |
| ------------------------ | ----------------------- | ----------------------------------- |
| `Effect.runPromise`      | 异步运行,返回 Promise   | `Effect.runPromise(effect)`         |
| `Effect.runPromiseExit`  | 异步运行,返回 Exit      | `Effect.runPromiseExit(effect)`     |
| `Effect.runSync`         | 同步运行                | `Effect.runSync(effect)`            |
| `Effect.runSyncExit`     | 同步运行,返回 Exit      | `Effect.runSyncExit(effect)`        |
| `Effect.runFork`         | Fork 运行               | `Effect.runFork(effect)`            |
| `Runtime.run`            | 使用 Runtime 运行       | `runtime.run(effect)`               |
| `Runtime.runPromise`     | 使用 Runtime 运行(异步) | `runtime.runPromise(effect)`        |
| `Runtime.runFork`        | 使用 Runtime Fork 运行  | `runtime.runFork(effect)`           |
| `Runtime.defaultRuntime` | 默认运行时              | `Runtime.defaultRuntime`            |
| `ManagedRuntime.make`    | 创建管理运行时          | `ManagedRuntime.make(layer)`        |
| `runtime.runPromise`     | 管理运行时执行          | `managedRuntime.runPromise(effect)` |
| `runtime.dispose`        | 释放管理运行时          | `await runtime.dispose()`           |

## 11. 副作用和资源管理

| 函数                       | 作用                | 基本用法                                                          |
| -------------------------- | ------------------- | ----------------------------------------------------------------- |
| `Effect.tap`               | 执行副作用,保留原值 | `effect.pipe(Effect.tap((x) => Effect.log(`Got: ${x}`)))`         |
| `Effect.tapBoth`           | 成功和失败时都执行  | `effect.pipe(Effect.tapBoth(onSuccess, onFailure))`               |
| `Effect.tapError`          | 错误时执行副作用    | `effect.pipe(Effect.tapError((e) => Effect.logError(e.message)))` |
| `Effect.tapErrorCause`     | 按原因处理错误      | `effect.pipe(Effect.tapErrorCause((cause) => ...))`               |
| `Effect.as`                | 替换成功值          | `effect.pipe(Effect.as("new value"))`                             |
| `Effect.asVoid`            | 替换为 void         | `effect.pipe(Effect.asVoid)`                                      |
| `Effect.ensuring`          | 成功后执行清理      | `effect.pipe(Effect.ensuring(finalizer))`                         |
| `Effect.acquireRelease`    | 获取并释放资源      | `Effect.acquireRelease(acquire, release)`                         |
| `Effect.acquireUseRelease` | 获取、使用并释放    | `Effect.acquireUseRelease(acquire, use, release)`                 |
| `Effect.addFinalizer`      | 添加终结器          | `Effect.addFinalizer(() => cleanup)`                              |
| `Effect.scoped`            | 在 scope 中执行     | `effect.pipe(Effect.scoped)`                                      |
| `Effect.scope`             | 创建 scope          | `Effect.scope`                                                    |

## 12. Fiber 操作

| 函数                  | 作用            | 基本用法                    |
| --------------------- | --------------- | --------------------------- |
| `Fiber.await`         | 等待 Fiber 完成 | `fiber.await`               |
| `Fiber.join`          | 加入 Fiber      | `fiber.join`                |
| `Fiber.interrupt`     | 中断 Fiber      | `fiber.interrupt`           |
| `Fiber.interruptFork` | 中断并 fork     | `fiber.interruptFork`       |
| `Fiber.status`        | 获取 Fiber 状态 | `fiber.status`              |
| `Fiber.zip`           | 合并 Fiber      | `Fiber.zip(fiber1, fiber2)` |

## 13. 并发原语

| 函数                   | 作用           | 基本用法                             |
| ---------------------- | -------------- | ------------------------------------ |
| `Effect.makeSemaphore` | 创建信号量     | `Effect.makeSemaphore(5)`            |
| `Effect.makeLatch`     | 创建门锁       | `Effect.makeLatch()`                 |
| `Ref.make`             | 创建引用       | `Ref.make(0)`                        |
| `Ref.get`              | 获取引用值     | `ref.get`                            |
| `Ref.update`           | 更新引用值     | `ref.update((n) => n + 1)`           |
| `Ref.set`              | 设置引用值     | `ref.set(10)`                        |
| `Ref.modify`           | 修改引用值     | `ref.modify((n) => [result, n + 1])` |
| `Queue.bounded`        | 创建有界队列   | `Queue.bounded<string>(10)`          |
| `Queue.unbounded`      | 创建无界队列   | `Queue.unbounded<string>()`          |
| `Queue.sliding`        | 创建滑动队列   | `Queue.sliding<string>(10)`          |
| `Queue.dropping`       | 创建丢弃队列   | `Queue.dropping<string>(10)`         |
| `Queue.offer`          | 向队列添加元素 | `queue.offer(value)`                 |
| `Queue.take`           | 从队列取出元素 | `queue.take`                         |
| `Deferred.make`        | 创建 Deferred  | `Deferred.make<number, string>()`    |
| `Deferred.succeed`     | 成功完成       | `deferred.succeed(42)`               |
| `Deferred.fail`        | 失败完成       | `deferred.fail("error")`             |
| `Deferred.await`       | 等待完成       | `deferred.await`                     |

## 14. 工具函数

| 函数                    | 作用            | 基本用法                                                                |
| ----------------------- | --------------- | ----------------------------------------------------------------------- |
| `Effect.sleep`          | 休眠            | `Effect.sleep("1 second")`                                              |
| `Effect.delay`          | 延迟执行        | `effect.pipe(Effect.delay("1 second"))`                                 |
| `Effect.timeout`        | 超时            | `effect.pipe(Effect.timeout("5 seconds"))`                              |
| `Effect.timeoutTo`      | 超时转换        | `effect.pipe(Effect.timeoutTo("5s", Effect.succeed(default)))`          |
| `Effect.timeoutOption`  | 超时返回 Option | `effect.pipe(Effect.timeoutOption("5s"))`                               |
| `Effect.timeoutFail`    | 超时失败        | `effect.pipe(Effect.timeoutFail("5s", () => new Error()))`              |
| `Effect.when`           | 条件执行        | `effect.pipe(Effect.when(condition))`                                   |
| `Effect.whenEffect`     | 动态条件执行    | `effect.pipe(Effect.whenEffect(conditionEffect))`                       |
| `Effect.unless`         | 条件不执行      | `effect.pipe(Effect.unless(condition))`                                 |
| `Effect.unlessEffect`   | 动态条件不执行  | `effect.pipe(Effect.unlessEffect(conditionEffect))`                     |
| `Effect.once`           | 只执行一次      | `effect.pipe(Effect.once)`                                              |
| `Effect.forever`        | 永远执行        | `effect.pipe(Effect.forever)`                                           |
| `Effect.iterate`        | 迭代执行        | `Effect.iterate(0, (n) => n < 10, (n) => n + 1)`                        |
| `Effect.loop`           | 循环执行        | `Effect.loop(0, (n) => n < 10, (n) => n + 1, (n) => Effect.succeed(n))` |
| `Effect.firstSuccessOf` | 第一个成功的    | `Effect.firstSuccessOf([effect1, effect2, effect3])`                    |
| `Effect.partition`      | 分区成功和失败  | `Effect.partition(effects, identity)`                                   |

## 15. Either 和 Option 类型

| 函数                  | 作用                     | 基本用法                                                              |
| --------------------- | ------------------------ | --------------------------------------------------------------------- |
| `Either.right`        | 创建 Right               | `Either.right(42)`                                                    |
| `Either.left`         | 创建 Left                | `Either.left("error")`                                                |
| `Either.map`          | 映射 Right 值            | `Either.right(42).pipe(Either.map((n) => n * 2))`                     |
| `Either.mapLeft`      | 映射 Left 值             | `Either.left("e").pipe(Either.mapLeft((e) => new Error(e)))`          |
| `Either.andThen`      | 链式组合                 | `Either.right(42).pipe(Either.andThen((n) => Either.right(n * 2)))`   |
| `Either.getOrElse`    | 获取值或默认             | `Either.right(42).pipe(Either.getOrElse(() => 0))`                    |
| `Either.isRight`      | 判断是否 Right           | `Either.isRight(either)`                                              |
| `Either.isLeft`       | 判断是否 Left            | `Either.isLeft(either)`                                               |
| `Either.match`        | 模式匹配                 | `either.pipe(Either.match({ onRight, onLeft }))`                      |
| `Either.try`          | 安全执行可能抛异常的函数 | `Either.try({ try: () => JSON.parse(s), catch: (e) => new Error() })` |
| `Either.all`          | 组合多个 Either          | `Either.all([Either.right(1), Either.right(2)])`                      |
| `Option.some`         | 创建 Some                | `Option.some(42)`                                                     |
| `Option.none`         | 创建 None                | `Option.none()`                                                       |
| `Option.fromNullable` | 从可空值创建             | `Option.fromNullable(null)`                                           |
| `Option.map`          | 映射值                   | `Option.some(42).pipe(Option.map((n) => n * 2))`                      |
| `Option.getOrElse`    | 获取值或默认             | `Option.some(42).pipe(Option.getOrElse(() => 0))`                     |
| `Option.isSome`       | 判断是否 Some            | `Option.isSome(option)`                                               |
| `Option.isNone`       | 判断是否 None            | `Option.isNone(option)`                                               |
| `Option.match`        | 模式匹配                 | `option.pipe(Option.match({ onSome, onNone }))`                       |

## 16. 数组、集合和映射

| 函数                   | 作用           | 基本用法                             |
| ---------------------- | -------------- | ------------------------------------ |
| `Array.head`           | 获取头部元素   | `Array.head([1, 2, 3])`              |
| `Array.getLefts`       | 收集所有 Left  | `Array.getLefts(eithers)`            |
| `Array.getRights`      | 收集所有 Right | `Array.getRights(eithers)`           |
| `Array.from`           | 从可迭代创建   | `Array.from(iterable)`               |
| `HashMap.empty`        | 创建空 HashMap | `HashMap.empty()`                    |
| `HashMap.make`         | 创建 HashMap   | `HashMap.make([["key1", "value1"]])` |
| `HashMap.set`          | 设置键值       | `HashMap.set(map, "key", "value")`   |
| `HashMap.get`          | 获取值         | `HashMap.get(map, "key")`            |
| `HashSet.empty`        | 创建空 HashSet | `HashSet.empty()`                    |
| `HashSet.add`          | 添加元素       | `HashSet.add(set, "value")`          |
| `HashSet.fromIterable` | 从可迭代创建   | `HashSet.fromIterable(iterable)`     |

## 17. 流处理

| 函数                  | 作用             | 基本用法                                                                                  |
| --------------------- | ---------------- | ----------------------------------------------------------------------------------------- |
| `Stream.fromIterable` | 从可迭代创建流   | `Stream.fromIterable([1, 2, 3])`                                                          |
| `Stream.fromEffect`   | 从 Effect 创建流 | `Stream.fromEffect(Effect.succeed([1, 2, 3]))`                                            |
| `Stream.map`          | 映射流元素       | `Stream.fromIterable([1, 2, 3]).pipe(Stream.map((n) => n * 2))`                           |
| `Stream.filter`       | 过滤流           | `Stream.fromIterable([1, 2, 3]).pipe(Stream.filter((n) => n % 2 === 0))`                  |
| `Stream.flatMap`      | 扁平化映射       | `stream.pipe(Stream.flatMap((x) => Stream.fromIterable(...)))`                            |
| `Stream.merge`        | 合并流           | `Stream.merge(stream1, stream2)`                                                          |
| `Stream.drain`        | 耗尽流           | `Stream.fromIterable([1, 2, 3]).pipe(Stream.drain)`                                       |
| `Stream.runCollect`   | 收集流结果       | `Stream.fromIterable([1, 2, 3]).pipe(Stream.runCollect)`                                  |
| `Stream.runForEach`   | 遍历流           | `Stream.fromIterable([1, 2, 3]).pipe(Stream.runForEach((n) => Effect.log(n.toString())))` |

## 18. 日志和监控

| 函数                  | 作用              | 基本用法                                             |
| --------------------- | ----------------- | ---------------------------------------------------- |
| `Effect.log`          | 记录信息日志      | `Effect.log("message")`                              |
| `Effect.logInfo`      | 记录 INFO 日志    | `Effect.logInfo("info")`                             |
| `Effect.logWarning`   | 记录 WARNING 日志 | `Effect.logWarning("warning")`                       |
| `Effect.logError`     | 记录 ERROR 日志   | `Effect.logError("error")`                           |
| `Effect.logDebug`     | 记录 DEBUG 日志   | `Effect.logDebug("debug")`                           |
| `Effect.logFatal`     | 记录 FATAL 日志   | `Effect.logFatal("fatal")`                           |
| `Effect.annotateLogs` | 添加日志注释      | `effect.pipe(Effect.annotateLogs({ key: "value" }))` |
| `Logger.make`         | 创建自定义 Logger | `Logger.make(({ message }) => console.log(message))` |
| `Logger.replace`      | 替换默认 Logger   | `Logger.replace(Logger.defaultLogger, customLogger)` |
| `Logger.remove`       | 移除 Logger       | `Logger.remove(Logger.defaultLogger)`                |
| `Effect.withLogSpan`  | 添加日志 span     | `effect.pipe(Effect.withLogSpan("operation"))`       |
| `Effect.withSpan`     | 添加追踪 span     | `effect.pipe(Effect.withSpan("operation"))`          |

## 19. 测试工具

| 函数                     | 作用                  | 基本用法                                              |
| ------------------------ | --------------------- | ----------------------------------------------------- |
| `TestClock`              | 测试时钟              | `TestClock`                                           |
| `TestRandom`             | 测试随机数            | `TestRandom`                                          |
| `ConfigProvider.fromMap` | 从 Map 创建配置提供者 | `ConfigProvider.fromMap(new Map([["KEY", "value"]]))` |

## 20. 转换和工具

| 函数                     | 作用           | 基本用法                              |
| ------------------------ | -------------- | ------------------------------------- |
| `Effect.either`          | 转换为 Either  | `effect.pipe(Effect.either)`          |
| `Effect.option`          | 转换为 Option  | `effect.pipe(Effect.option)`          |
| `Effect.exit`            | 转换为 Exit    | `effect.pipe(Effect.exit)`            |
| `Effect.cause`           | 获取失败原因   | `effect.pipe(Effect.cause)`           |
| `Effect.flip`            | 翻转成功和失败 | `effect.pipe(Effect.flip)`            |
| `Effect.ignore`          | 忽略结果和错误 | `effect.pipe(Effect.ignore)`          |
| `Effect.yieldNow`        | 让出执行权     | `Effect.yieldNow`                     |
| `Effect.disconnect`      | 断开跟踪       | `effect.pipe(Effect.disconnect)`      |
| `Effect.uninterruptible` | 不可中断       | `effect.pipe(Effect.uninterruptible)` |
