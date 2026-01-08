import * as Effect from 'effect/Effect'

export function runSyncTest<T>(effect: Effect.Effect<T>): T {
  return Effect.runSync(effect)
}

export function asyncRunTest<T>(effect: Effect.Effect<T>): Promise<T> {
  return Effect.runPromise(effect)
}
