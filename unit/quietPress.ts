// The parts of a battle that hear a hit on the acting pig call a press off
// (lib/game/battle/attackCut.ts), with nothing of a press under way in any of them: for
// the specs that stand up a battle's core by hand.

import { createOwnAim } from '../src/lib/game/ownAim'

/** What `attackCut.ts` asks, and the waits. */
const IDLE = { hurt: (): void => {}, thrown: (): void => {}, running: (): boolean => false, busy: (): boolean => false, charging: (): boolean => false }

type Presses = 'attack' | 'swings' | 'heals' | 'pockets' | 'hides' | 'sacrifice' | 'firstAid' | 'shockwave' | 'airStrike'

/** What the turn's end asks of the camera (lib/game/battle/endTurnCamera.ts): mode 2 is
 * up already, so it moves nothing. */
export const quietCamera = () => ({ blastCamera: { open: () => true }, ownAim: createOwnAim() })

export const quietPress = (): Record<Presses, typeof IDLE> & { hides: { decoys: () => never[] } } & ReturnType<typeof quietCamera> => ({
  ...quietCamera(),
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
