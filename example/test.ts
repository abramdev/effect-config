console.log('Starting test...')
import { Effect } from 'effect'
Effect.runPromise(Effect.succeed('Hello'))
console.log('Test complete')
