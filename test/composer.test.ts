import { expect, describe, it } from 'vitest'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Either from 'effect/Either'
import * as Option from 'effect/Option'
import * as Stream from 'effect/Stream'

import { makeConfigComposerService } from '../src/composer'
import { makeConfigService } from '../src/service'
import { MemoryStorage } from '../src/storage/MemoryStorage'
import {
  type ConfigComposerChangeEvent,
  type ConfigService,
  StorageTag,
  type Storage,
} from '../src/types'

/** Extract the value from an Option for assertions. */
const unwrapOption = <T>(option: Option.Option<T>): T | undefined =>
  Option.match(option, {
    onNone: () => undefined,
    onSome: (value) => value,
  })

/** Create a config service backed by MemoryStorage. */
const createConfigService = async <T extends Record<string, unknown>>(
  defaults: T,
  initialConfig?: T,
) => {
  /** Memory storage instance for the config layer. */
  const storage = new MemoryStorage<T>()

  /** Config service effect with storage injected. */
  const configEffect = Effect.gen(function* () {
    const config = yield* makeConfigService<T>({ defaults }).pipe(
      Effect.provideService(StorageTag, storage),
    )
    if (initialConfig) {
      yield* config.set(initialConfig as any)
    }
    return config
  })

  return Effect.runPromise(Effect.scoped(configEffect))
}

/** Composer runtime dependency tag for callback execution. */
class ComposerRuntimeTag extends Context.Tag('ComposerRuntime')<
  ComposerRuntimeTag,
  {
    readonly prefix: string
  }
>() {}

/** Create a config service that requires runtime environment. */
const createRuntimeAwareService = async <T extends Record<string, unknown>>(
  defaults: T,
): Promise<ConfigService<T, ComposerRuntimeTag>> => {
  /** Base config service instance. */
  const baseService = await createConfigService(defaults)

  /** Require runtime environment for effect execution. */
  const requireRuntime = <A, E>(
    effect: Effect.Effect<A, E, never>,
  ): Effect.Effect<A, E, ComposerRuntimeTag> =>
    Effect.gen(function* () {
      /** Composer runtime dependency. */
      const runtime = yield* ComposerRuntimeTag
      void runtime
      return yield* effect
    })

  return {
    ...baseService,
    get: (key: string) =>
      Effect.gen(function* () {
        /** Composer runtime dependency. */
        const runtime = yield* ComposerRuntimeTag
        void runtime
        return yield* baseService.get(key)
      }),
    set: (keyOrItems, value) => requireRuntime(baseService.set(keyOrItems, value)),
    delete: (key: string) => requireRuntime(baseService.delete(key)),
    clear: () => requireRuntime(baseService.clear()),
    has: (key: string) => requireRuntime(baseService.has(key)),
    save: () => requireRuntime(baseService.save()),
    reload: () => requireRuntime(baseService.reload()),
    onChange: (key: string, callback) => requireRuntime(baseService.onChange(key, callback)),
    onAnyChange: (callback) => requireRuntime(baseService.onAnyChange(callback)),
  }
}

/** Wait for asynchronous event delivery. */
const waitForEventDelivery = async () => {
  await new Promise((resolve) => setTimeout(resolve, 10))
}

/** Create a config service with save/load counters. */
const createConfigServiceWithCounters = async <T extends Record<string, unknown>>(defaults: T) => {
  /** Save/load counters for assertions. */
  const counters = {
    load: 0,
    save: 0,
  }
  /** In-memory state for the storage implementation. */
  let currentState = { ...defaults } as T

  /** Storage implementation with counters. */
  const storage: Storage<T> = {
    load: (configDefaults) =>
      Effect.sync(() => {
        counters.load += 1
        return { ...currentState, ...configDefaults } as T
      }),
    save: (config) =>
      Effect.sync(() => {
        counters.save += 1
        currentState = { ...config } as T
      }),
    watch: () => Stream.empty,
  }

  /** Config service effect with storage injected. */
  const configEffect = makeConfigService<T>({ defaults }).pipe(
    Effect.provideService(StorageTag, storage),
  )

  const service = await Effect.runPromise(Effect.scoped(configEffect))

  return {
    service,
    counters,
  }
}

describe('ConfigComposer', () => {
  it('should merge values with later layers overriding earlier layers', async () => {
    /** Defaults layer configuration. */
    const defaultsConfig = await createConfigService({ theme: 'light' })
    /** User layer configuration. */
    const userConfig = await createConfigService({ theme: 'dark' })

    /** Composer service with default write layer. */
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'defaults',
          policy: { readOnly: true },
          service: defaultsConfig,
        },
        {
          name: 'user',
          service: userConfig,
        },
      ],
      defaultWriteLayer: 'user',
    })

    const themeOption = await Effect.runPromise(composer.get('theme'))

    expect(unwrapOption(themeOption)).toBe('dark')
  })

  it('should inspect layer and merged values', async () => {
    /** Defaults layer configuration. */
    const defaultsConfig = await createConfigService({ theme: 'light' })
    /** User layer configuration. */
    const userConfig = await createConfigService({ theme: 'dark' })

    /** Composer service with default write layer. */
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'defaults',
          policy: { readOnly: true },
          service: defaultsConfig,
        },
        {
          name: 'user',
          service: userConfig,
        },
      ],
      defaultWriteLayer: 'user',
    })

    const result = await Effect.runPromise(composer.inspect('defaults', 'theme'))

    expect(unwrapOption(result.layerValue)).toBe('light')
    expect(unwrapOption(result.mergedValue)).toBe('dark')
    expect(result.enabled).toBe(true)
    expect(result.readOnly).toBe(true)
  })

  it('should route writes to the default layer and emit merged events', async () => {
    /** Defaults layer configuration. */
    const defaultsConfig = await createConfigService({ theme: 'light' })
    /** User layer configuration. */
    const userConfig = await createConfigService({ theme: 'dark' })

    /** Composer service with default write layer. */
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'defaults',
          policy: { readOnly: true },
          service: defaultsConfig,
        },
        {
          name: 'user',
          service: userConfig,
        },
      ],
      defaultWriteLayer: 'user',
    })

    /** Captured change event. */
    let changeEvent: ConfigComposerChangeEvent | undefined

    const unsubscribe = await Effect.runPromise(
      composer.onAnyChange((event) => {
        changeEvent = event
      }),
    )

    await waitForEventDelivery()
    await Effect.runPromise(composer.set('theme', 'dim'))
    await waitForEventDelivery()

    const userTheme = await Effect.runPromise(userConfig.get('theme'))

    expect(unwrapOption(userTheme)).toBe('dim')
    expect(changeEvent?.newValue).toBe('dim')
    expect(changeEvent?.oldValue).toBe('dark')
    expect(changeEvent?.config).toEqual({ theme: 'dim' })

    await Effect.runPromise(unsubscribe)
  })

  it('should reject writes to read-only layers', async () => {
    /** Defaults layer configuration. */
    const defaultsConfig = await createConfigService({ theme: 'light' })
    /** User layer configuration. */
    const userConfig = await createConfigService({ theme: 'dark' })

    /** Composer service with default write layer. */
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'defaults',
          policy: { readOnly: true },
          service: defaultsConfig,
        },
        {
          name: 'user',
          service: userConfig,
        },
      ],
      defaultWriteLayer: 'user',
    })

    const result = await Effect.runPromise(
      Effect.either(composer.set('theme', 'dark', { targetLayerName: 'defaults' })),
    )

    expect(Either.isLeft(result)).toBe(true)
    if (Either.isLeft(result)) {
      expect(result.left._tag).toBe('LayerWriteDeniedError')
    }
  })

  it('should fail writes when no default layer is configured', async () => {
    /** Defaults layer configuration. */
    const defaultsConfig = await createConfigService({ theme: 'light' })

    /** Composer service without default write layer. */
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'defaults',
          service: defaultsConfig,
        },
      ],
    })

    const result = await Effect.runPromise(Effect.either(composer.set('theme', 'dark')))

    expect(Either.isLeft(result)).toBe(true)
    if (Either.isLeft(result)) {
      expect(result.left._tag).toBe('ConfigValidationError')
    }
  })

  it('should run callbacks with runtime environment', async () => {
    /** Runtime-aware layer configuration. */
    const runtimeConfig = await createRuntimeAwareService({ theme: 'light' })

    /** Composer service with runtime-aware layer. */
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'runtime',
          service: runtimeConfig,
        },
      ],
      defaultWriteLayer: 'runtime',
    })

    /** Runtime service payload. */
    const runtimeService = { prefix: 'runtime:' }
    /** Captured change event. */
    let changeEvent: ConfigComposerChangeEvent | undefined

    const unsubscribe = await Effect.runPromise(
      composer
        .onAnyChange((event) => {
          changeEvent = event
        })
        .pipe(Effect.provideService(ComposerRuntimeTag, runtimeService)),
    )

    await waitForEventDelivery()
    await Effect.runPromise(
      composer.set('theme', 'dark').pipe(Effect.provideService(ComposerRuntimeTag, runtimeService)),
    )
    await waitForEventDelivery()

    expect(changeEvent?.newValue).toBe('dark')
    expect(changeEvent?.oldValue).toBe('light')

    await Effect.runPromise(unsubscribe)
  })

  it('should ignore disabled layers during reads', async () => {
    /** Disabled layer configuration. */
    const disabledConfig = await createConfigService({ theme: 'disabled' })
    /** Active layer configuration. */
    const activeConfig = await createConfigService({ theme: 'active' })

    /** Composer service with disabled layer. */
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'disabled',
          policy: { disabled: true },
          service: disabledConfig,
        },
        {
          name: 'active',
          service: activeConfig,
        },
      ],
      defaultWriteLayer: 'active',
    })

    const themeOption = await Effect.runPromise(composer.get('theme'))

    expect(unwrapOption(themeOption)).toBe('active')
  })

  it('should skip save and reload for disabled layers', async () => {
    /** Disabled layer configuration. */
    const disabledLayer = await createConfigServiceWithCounters({ theme: 'disabled' })
    /** Active layer configuration. */
    const activeLayer = await createConfigServiceWithCounters({ theme: 'active' })

    /** Composer service with disabled layer. */
    const composer = makeConfigComposerService({
      layers: [
        {
          name: 'disabled',
          policy: { disabled: true },
          service: disabledLayer.service,
        },
        {
          name: 'active',
          service: activeLayer.service,
        },
      ],
      defaultWriteLayer: 'active',
    })

    /** Baseline counters before save/reload. */
    const disabledBaseline = { ...disabledLayer.counters }
    /** Baseline counters before save/reload. */
    const activeBaseline = { ...activeLayer.counters }

    await Effect.runPromise(composer.save())
    await Effect.runPromise(composer.reload())

    expect(disabledLayer.counters.save).toBe(disabledBaseline.save)
    expect(disabledLayer.counters.load).toBe(disabledBaseline.load)
    expect(activeLayer.counters.save).toBe(activeBaseline.save + 1)
    expect(activeLayer.counters.load).toBe(activeBaseline.load + 1)
  })
})
