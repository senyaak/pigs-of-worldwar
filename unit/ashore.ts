// The real walk home (lib/game/walkHome.ts) for the specs whose battle is stubbed
// quiet around one pig in the water: open ground, nobody mad, nobody in a mount.

import type { BattleCore } from '../src/lib/game/battle/core'
import { walkingAway } from '../src/lib/game/battle/wade'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { createWalkHome } from '../src/lib/game/walkHome'
import type { WalkHome } from '../src/lib/game/walkHome'

export const quietWalkHome = ({
  everyone,
  query,
  drowning,
  emit
}: Pick<BattleCore, 'everyone' | 'query' | 'drowning' | 'emit'>): WalkHome =>
  createWalkHome({
    pigs: everyone,
    query,
    obstacles: { ...NO_OBSTACLES, live: () => [] },
    training: false,
    riding: () => false,
    outOfPhysics: (pig) => pig.gone,
    tumbles: { has: () => false, aloft: () => false, adopt: () => {}, flight: () => undefined, drop: () => {} },
    wear: () => {},
    worn: () => null,
    soaked: drowning.soaked,
    mad: () => false,
    asks: () => null,
    emit
  })

/** One step of it as the battle orders it: after the water, ahead of the beats
 * (lib/game/battle/worldBeat.ts). */
export const stepAshore = ({ game, state, walkHome }: BattleCore, delta: number): void =>
  walkHome.update(delta, {
    acting: game.currentPig,
    walkAway: walkingAway(state),
    loco: state.loco,
    fall: (loco) => {
      state.loco = loco
    },
    stepsTo: () => {}
  })
