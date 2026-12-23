// A computer's brain for a spec: it asks for one skill on its first think and
// wants nothing after.

import type { BrainPort } from '../src/lib/game/brainPort'

export const asksFor = (skill: number): BrainPort => {
  let asked = 0
  let pending = false
  return {
    ask: () => {
      asked++
      pending = true
    },
    thinking: () => false,
    answer: () => {
      if (!pending) return null
      pending = false
      return {
        order: asked === 1 ? { kind: 'hold', skill } : { kind: 'watch' },
        thought: null,
        lateDroppable: false, replan: null
      }
    },
    drop: () => {},
    reset: () => {},
    close: () => {}
  }
}
