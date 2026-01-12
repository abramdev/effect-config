import type { Scope as ScopeInterface } from 'effect/Scope'

import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Runtime from 'effect/Runtime'
import * as Stream from 'effect/Stream'

import type {
  ConfigChangeEvent,
  ConfigComposerChangeEvent,
  ConfigComposerInspectResult,
  ConfigLayerEntry,
  ConfigLayerPolicy,
  ConfigComposerOptions,
  ConfigComposerService,
  ConfigComposerWriteOptions,
  FlatConfigValue,
  OnDidComposerChangeCallback,
  OnDidChangeCallback,
} from './types'
import type { ConfigError } from './errors'
import { ConfigValidationError, LayerWriteDeniedError } from './errors'

/** Supported write operations. */
type WriteOperation = 'set' | 'delete' | 'clear'

/**
 * Config composer Context Tag.
 */
export class ConfigComposerTag extends Context.Tag('ConfigComposer')<
  ConfigComposerTag,
  ConfigComposerService<Record<string, unknown>, unknown>
>() {}

/**
 * Create a config composer service.
 *
 * @template T - Config shape
 * @template R - Environment requirement
 * @param options - Composer options
 * @returns Config composer service
 */
export const makeConfigComposerService = <T extends Record<string, unknown>, R = never>(
  options: ConfigComposerOptions<T, R>,
): ConfigComposerService<T, R> => {
  /** Default write layer name. */
  const defaultWriteLayer = options.defaultWriteLayer

  /** Normalized layer policy values. */
  const normalizePolicy = (policy?: ConfigLayerPolicy): ConfigLayerPolicy => ({
    readOnly: policy?.readOnly ?? false,
    disabled: policy?.disabled ?? false,
  })

  /** Layers with normalized policies. */
  const normalizedLayers: ReadonlyArray<ConfigLayerEntry<T, R>> = options.layers.map((layer) => ({
    ...layer,
    policy: normalizePolicy(layer.policy),
  }))

  /** Enabled layers for read/write/merge operations. */
  const enabledLayers: ReadonlyArray<ConfigLayerEntry<T, R>> = normalizedLayers.filter(
    (layer) => !layer.policy?.disabled,
  )

  /** Enabled layer index lookup. */
  const enabledLayerIndex = new Map(enabledLayers.map((layer, index) => [layer.name, index]))

  /** Layer event payload for merged streams. */
  type LayerEvent = {
    readonly layerName: string
    readonly event: ConfigChangeEvent<T>
  }

  /** Convert Option to a merged value. */
  const optionToValue = (value: Option.Option<FlatConfigValue>): FlatConfigValue | undefined =>
    Option.match(value, {
      onNone: () => undefined,
      onSome: (item) => item,
    })

  /** Build a merged change event for a key. */
  const buildComposerEvent = (
    key: string,
    newValue: FlatConfigValue | undefined,
    oldValue: FlatConfigValue | undefined,
  ): ConfigComposerChangeEvent => ({
    key,
    newValue,
    oldValue,
    config: {
      [key]: newValue,
    },
  })

  /** Merge config values using Object.assign semantics. */
  const mergeConfigValues = (
    values: ReadonlyArray<Option.Option<FlatConfigValue>>,
  ): Option.Option<FlatConfigValue> => {
    let mergedValue: Option.Option<FlatConfigValue> = Option.none()
    for (const value of values) {
      if (Option.isSome(value)) {
        mergedValue = value
      }
    }
    return mergedValue
  }

  /** Resolve the target layer for write operations. */
  const resolveWriteLayer = (
    operation: WriteOperation,
    targetLayerName?: string,
  ): Effect.Effect<ConfigLayerEntry<T, R>, ConfigError, never> =>
    Effect.gen(function* () {
      /** Resolved target layer name. */
      const resolvedLayerName = targetLayerName ?? defaultWriteLayer

      if (!resolvedLayerName) {
        return yield* Effect.fail(
          new ConfigValidationError({
            message: 'Missing target layer name for write operation',
            key: 'targetLayerName',
            value: targetLayerName,
          }),
        )
      }

      /** Matched layer by name. */
      const matchedLayer = normalizedLayers.find((layer) => layer.name === resolvedLayerName)

      if (!matchedLayer) {
        return yield* Effect.fail(
          new ConfigValidationError({
            message: `Config layer "${resolvedLayerName}" was not found`,
            key: 'targetLayerName',
            value: resolvedLayerName,
          }),
        )
      }

      if (matchedLayer.policy?.disabled) {
        return yield* Effect.fail(
          new ConfigValidationError({
            message: `Config layer "${resolvedLayerName}" is disabled`,
            key: 'targetLayerName',
            value: resolvedLayerName,
          }),
        )
      }

      if (matchedLayer.policy?.readOnly) {
        return yield* Effect.fail(
          new LayerWriteDeniedError({
            message: `Config layer "${resolvedLayerName}" is read-only`,
            layerName: resolvedLayerName,
            operation,
          }),
        )
      }

      return matchedLayer
    })

  /** Build a combined stream from layer streams. */
  const mergeStreams = (
    streams: ReadonlyArray<Stream.Stream<LayerEvent, never, ScopeInterface>>,
  ): Stream.Stream<LayerEvent, never, ScopeInterface> => {
    if (streams.length === 0) {
      return Stream.empty
    }

    return streams.reduce((mergedStream, stream) => Stream.merge(mergedStream, stream))
  }

  /** Create a composer-aware onChange callback. */
  const notifyChangeCallback = (
    callback: OnDidComposerChangeCallback | OnDidChangeCallback<FlatConfigValue>,
    event: ConfigComposerChangeEvent,
  ): void => {
    if (callback.length <= 1) {
      ;(callback as OnDidComposerChangeCallback)(event)
      return
    }

    ;(callback as OnDidChangeCallback<FlatConfigValue>)(event.newValue, event.oldValue)
  }

  /** Build a merged event for a layer change. */
  const buildMergedEventFromLayerEvent = (
    layerName: string,
    event: ConfigChangeEvent<T>,
  ): Effect.Effect<ConfigComposerChangeEvent, never, R> =>
    Effect.gen(function* () {
      /** Current key for the event. */
      const key = event.key
      /** Current merged values for all enabled layers. */
      const values = yield* Effect.forEach(enabledLayers, (layer) => layer.service.get(key))
      /** Merged value after the change. */
      const mergedValueOption = mergeConfigValues(values)
      /** Merged value in plain form. */
      const mergedValue = optionToValue(mergedValueOption)
      /** Index of the layer that produced the event. */
      const layerIndex = enabledLayerIndex.get(layerName)
      /** Previous value for the changed layer. */
      const previousLayerValue = Option.fromNullable(event.oldValue)
      /** Values reflecting the merged state before the change. */
      const previousValues = values.map((value, index) =>
        index === layerIndex ? previousLayerValue : value,
      )
      /** Merged value before the change. */
      const oldMergedValue = optionToValue(mergeConfigValues(previousValues))

      return buildComposerEvent(key, mergedValue, oldMergedValue)
    })

  /** Create a merged event stream for composer callbacks. */
  const createMergedEventStream = (
    baseStream: Stream.Stream<LayerEvent, never, ScopeInterface>,
  ): Stream.Stream<ConfigComposerChangeEvent, never, ScopeInterface | R> =>
    baseStream.pipe(
      Stream.mapEffect((layerEvent) =>
        buildMergedEventFromLayerEvent(layerEvent.layerName, layerEvent.event),
      ),
    )

  /** Execute a merged event effect with the current runtime. */
  const runMergedEventEffect = (
    runtime: Runtime.Runtime<R>,
    effect: Effect.Effect<void, never, R>,
  ): void => {
    void Runtime.runPromise(runtime)(effect)
  }

  /** Get a merged config value by key. */
  const get = (key: string): Effect.Effect<Option.Option<FlatConfigValue>, never, R> =>
    Effect.forEach(enabledLayers, (layer) => layer.service.get(key)).pipe(
      Effect.map((values) => mergeConfigValues(values)),
    )

  /** Check if a key exists in any enabled layer. */
  const has = (key: string): Effect.Effect<boolean, never, R> =>
    get(key).pipe(Effect.map((value) => Option.isSome(value)))

  /** Set values on the target layer. */
  const set = (
    keyOrItems: string | Record<string, FlatConfigValue>,
    value?: FlatConfigValue,
    options?: ConfigComposerWriteOptions,
  ): Effect.Effect<void, ConfigError, R> =>
    Effect.gen(function* () {
      /** Target layer for the write operation. */
      const targetLayer = yield* resolveWriteLayer('set', options?.targetLayerName)
      yield* targetLayer.service.set(keyOrItems, value)
    })

  /** Delete a key on the target layer. */
  const remove = (
    key: string,
    options?: ConfigComposerWriteOptions,
  ): Effect.Effect<void, ConfigError, R> =>
    Effect.gen(function* () {
      /** Target layer for the delete operation. */
      const targetLayer = yield* resolveWriteLayer('delete', options?.targetLayerName)
      yield* targetLayer.service.delete(key)
    })

  /** Clear the target layer. */
  const clear = (options?: ConfigComposerWriteOptions): Effect.Effect<void, ConfigError, R> =>
    Effect.gen(function* () {
      /** Target layer for the clear operation. */
      const targetLayer = yield* resolveWriteLayer('clear', options?.targetLayerName)
      yield* targetLayer.service.clear()
    })

  /** Inspect a layer value alongside merged value. */
  const inspect = (
    layerName: string,
    key: string,
  ): Effect.Effect<ConfigComposerInspectResult, ConfigError, R> =>
    Effect.gen(function* () {
      /** Target layer for inspection. */
      const layer = normalizedLayers.find((entry) => entry.name === layerName)

      if (!layer) {
        return yield* Effect.fail(
          new ConfigValidationError({
            message: `Config layer "${layerName}" was not found`,
            key: 'layerName',
            value: layerName,
          }),
        )
      }

      /** Normalized policy for the layer. */
      const policy = layer.policy ?? normalizePolicy(undefined)
      /** Whether the layer is enabled. */
      const enabled = !policy.disabled
      /** Layer-specific value when enabled. */
      const layerValue = enabled ? yield* layer.service.get(key) : Option.none()
      /** Merged value across enabled layers. */
      const mergedValue = yield* get(key)

      return {
        key,
        layerName,
        layerValue,
        mergedValue,
        enabled,
        readOnly: policy.readOnly ?? false,
      }
    })

  /** Save enabled layers only. */
  const save = (): Effect.Effect<void, ConfigError, R> =>
    Effect.forEach(enabledLayers, (layer) => layer.service.save(), {
      discard: true,
    })

  /** Reload enabled layers only. */
  const reload = (): Effect.Effect<void, ConfigError, R> =>
    Effect.forEach(enabledLayers, (layer) => layer.service.reload(), {
      discard: true,
    })

  /** Stream any change with merged values. */
  const onAnyChangeStream = (): Stream.Stream<
    ConfigComposerChangeEvent,
    never,
    ScopeInterface | R
  > => {
    /** Base streams for all layer events. */
    const baseStreams = enabledLayers.map((layer) =>
      layer.service.onAnyChangeStream().pipe(
        Stream.map((event) => ({
          layerName: layer.name,
          event,
        })),
      ),
    )

    return createMergedEventStream(mergeStreams(baseStreams))
  }

  /** Stream key changes with merged values. */
  const onChangeStream = (
    key: string,
  ): Stream.Stream<ConfigComposerChangeEvent, never, ScopeInterface | R> =>
    onAnyChangeStream().pipe(Stream.filter((event) => event.key === key))

  /** Subscribe to key changes with merged values. */
  const onChange = (
    key: string,
    callback: OnDidComposerChangeCallback | OnDidChangeCallback<FlatConfigValue>,
  ): Effect.Effect<Effect.Effect<void, never, never>, never, R> =>
    Effect.gen(function* () {
      /** Effect runtime for running callbacks. */
      const runtime = yield* Effect.runtime<R>()
      /** Layer unsubscribe effects. */
      const unsubscribes = yield* Effect.forEach(enabledLayers, (layer) =>
        layer.service.onAnyChange((event) => {
          if (event.key === key) {
            runMergedEventEffect(
              runtime,
              buildMergedEventFromLayerEvent(layer.name, event).pipe(
                Effect.map((mergedEvent) => notifyChangeCallback(callback, mergedEvent)),
              ),
            )
          }
        }),
      )

      return Effect.forEach(unsubscribes, (unsubscribe) => unsubscribe, {
        discard: true,
      })
    })

  /** Subscribe to any change with merged values. */
  const onAnyChange = (
    callback: OnDidComposerChangeCallback,
  ): Effect.Effect<Effect.Effect<void, never, never>, never, R> =>
    Effect.gen(function* () {
      /** Effect runtime for running callbacks. */
      const runtime = yield* Effect.runtime<R>()
      /** Layer unsubscribe effects. */
      const unsubscribes = yield* Effect.forEach(enabledLayers, (layer) =>
        layer.service.onAnyChange((event) => {
          runMergedEventEffect(
            runtime,
            buildMergedEventFromLayerEvent(layer.name, event).pipe(
              Effect.map((mergedEvent) => callback(mergedEvent)),
            ),
          )
        }),
      )

      return Effect.forEach(unsubscribes, (unsubscribe) => unsubscribe, {
        discard: true,
      })
    })

  return {
    get,
    set,
    delete: remove,
    clear,
    has,
    inspect,
    save,
    reload,
    onChange,
    onAnyChange,
    onChangeStream,
    onAnyChangeStream,
  }
}

/**
 * Composer service Layer.
 *
 * @template T - Config shape
 * @template R - Environment requirement
 * @param options - Composer options
 * @returns Composer Layer
 */
export const ConfigComposerLive = <T extends Record<string, unknown>, R = never>(
  options: ConfigComposerOptions<T, R>,
): Layer.Layer<ConfigComposerTag, never, never> =>
  Layer.succeed(ConfigComposerTag, makeConfigComposerService(options))

/**
 * Composer service Layer alias for consistency.
 *
 * @template T - Config shape
 * @template R - Environment requirement
 * @param options - Composer options
 * @returns Composer Layer
 */
export const ConfigComposerLayer = <T extends Record<string, unknown>, R = never>(
  options: ConfigComposerOptions<T, R>,
): Layer.Layer<ConfigComposerTag, never, never> => ConfigComposerLive(options)
