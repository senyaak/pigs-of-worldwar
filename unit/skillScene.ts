// One skill in the acting pig's hands in a whole headless engine, and what its press
// comes to: shared by the specs of the fuse, the clip and the hit that calls a skill
// off.

import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig } from '../src/lib/game/health'
import { amountOf, give } from '../src/lib/game/inventory'
import { firesFromMenu } from '../src/lib/game/menuFired'
import { PRESS_HOLD } from '../src/lib/game/pressView'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { weaponOf } from '../src/lib/game/weapons'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

/** How many of the skill the pig is given before the press. */
export const HELD = 5

/** The frames an attack clip takes, as `weapons/fire/press-camera.md` counts them
 * (lib/game/pressView.ts); twenty for any other. */
export const framesOf = (index: number): number =>
  [...PRESS_HOLD.values()].find((one) => one.clip === index)?.frames ?? 20

const BONES = 15
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, (_, index) => ({
  frameCount: framesOf(index),
  rotations: new Float32Array(framesOf(index) * BONES * 3)
}))
const SKELETON: Bone[] = Array.from({ length: BONES }, (_, bone) => ({
  parentIndex: bone === 0 ? -1 : 0,
  x: 0,
  y: 0,
  z: 0
}))

/** What only the skill going off announces: the swing's whoosh, the hands
 * landing or finding nobody, the kit, the burst, the theft or its refusal, the
 * disguise, the pig gone. */
const DEEDS: ReadonlySet<BattleEvent['kind']> = new Set([
  'whoosh',
  'struck',
  'healBegan',
  'healFailed',
  'healed',
  'blasted',
  'stole',
  'stealFailed',
  'hid',
  'pigRemoved'
])

export interface SkillScene {
  game: Game
  engine: Engine
  pig: Pig
  other: Pig
  /** How many of the skill it holds before the press, the kit's own among them. */
  held: number
  step: (count?: number) => void
  /** Step until `done`, within a minute. */
  until: (done: () => boolean, what: string) => void
  /** The skill used, on one step: FIRE, or the menu's choice for the one the
   * menu fires. */
  use: () => void
  /** Hurt a pig as a blow does: `hurtPig`, then `damaged`, on the battle's
   * own bus. */
  blow: (pig: Pig, amount: number) => void
  /** The skill's attack clips put on since the press. */
  clips: () => number
  /** What the skill going off announced since the press. */
  deeds: () => BattleEvent['kind'][]
  /** Everything heard since the press. */
  heard: BattleEvent[]
}

/** The acting pig with `skill` drawn, and a pig of the other side out of reach
 * of everything it does. */
export const skillScene = (skill: number): SkillScene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0 },
      { x: 9000, z: 9000, heading: 0 }
    ]
  })
  const [pig, other] = game.players.flatMap((player) => player.pigs)
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: CLIPS,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (done: () => boolean, what: string): void => {
    for (let k = 0; !done(); k++) {
      if (k >= 3600) throw new Error(`not in a minute: ${what}`)
      step()
    }
  }
  step()
  game.cutTurnStart()
  give(pig.carrying, skill, HELD)
  pig.holding = skill
  step()
  until(() => engine.battle.view().mayAct, 'the skill is out')
  heard.length = 0
  return {
    game,
    engine,
    pig,
    other,
    held: amountOf(pig.carrying, skill),
    step,
    until,
    use: () => {
      if (firesFromMenu(skill)) engine.battle.announce({ kind: 'chose', skill })
      else engine.battle.setFiring(true, true)
      step()
      engine.battle.setFiring(false, false)
    },
    blow: (target, amount) => {
      hurtPig(target, amount, false, engine.battle.announce)
      engine.battle.announce({ kind: 'damaged', at: { ...target.position }, amount, pig: target.id, blow: true })
    },
    clips: () =>
      heard.filter((one) => one.kind === 'clip' && one.pig === pig.id && one.index === weaponOf(skill).attackClip)
        .length,
    heard,
    deeds: () => heard.map((one) => one.kind).filter((kind) => DEEDS.has(kind))
  }
}

/** Engine steps of the fuse. */
export const FUSE_STEPS = Math.round(FIRE_FUSE / STEP_SECONDS)
