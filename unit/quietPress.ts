// The parts of a battle that hear a hit on the acting pig call a press off
// (lib/game/battle/attackCut.ts), with nothing of a press under way in any of them: for
// the specs that stand up a battle's core by hand.

/** What `attackCut.ts` asks, and the waits. */
const IDLE = { hurt: (): void => {}, thrown: (): void => {}, running: (): boolean => false }

type Presses = 'attack' | 'swings' | 'heals' | 'pockets' | 'hides' | 'sacrifice' | 'firstAid' | 'shockwave' | 'airStrike'

export const quietPress = (): Record<Presses, typeof IDLE> & { hides: { decoys: () => never[] } } => ({
  attack: IDLE,
  swings: IDLE,
  heals: IDLE,
  pockets: IDLE,
  hides: { ...IDLE, decoys: () => [] },
  sacrifice: IDLE,
  firstAid: IDLE,
  shockwave: IDLE,
  airStrike: IDLE
})
