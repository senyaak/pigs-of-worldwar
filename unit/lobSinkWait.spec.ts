// A DOUSED LOB HOLDS THE BATTLE'S WAITS while it sinks, as a doused round does.
//
// The projectile update's first arm is the sink: while the count the douse set
// runs, every frame raises the world's busy byte `[0x537FC0]` (0x435F97)
// before it lowers the body and returns (`weapons/fire/water-douse.md` § While
// it sinks, in the disasm repo). Both of the beat's waits stay while that byte
// is up — mode 13's 0x495288 and mode 14's 0x49537E (`turns/aftermath.md`
// § `[0x537FC0]`). A round and a lob run the same update, so a drowning grenade
// holds the beat for its 25 frames exactly as a drowning round does
// (senyaak/pigs-of-worldwar#582).
//
// Pure, no Electron: the real lobs and bullets in a pond, and the battle's
// waits (lib/game/battle/waits.ts) asked over a core where nothing else moves.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBullets } from '../src/lib/game/bullets'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { createLobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { ObstacleField } from '../src/lib/game/obstacles'
import { settling, stageStill } from '../src/lib/game/battle/waits'
import type { BattleCore } from '../src/lib/game/battle/core'
import type { Bullets } from '../src/lib/game/bullets'
import type { Lobs } from '../src/lib/game/lobs'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import type { BattleEvent } from '../src/lib/game/events'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'
import { pigOf } from './weapons/kit'

const ROCKET = 15
const GRENADE = 19
const GRUNT = 0
/** Straight down: a grenade dropped into the water PLUNGES and is put out
 * (0x437C92). */
const DOWN = -1024
/** 0x80 of 4096 below the level: a 15 ROCKET meets the water fast and grazing,
 * which its kind douses all the same (0x437CB0). */
const FLAT = -0x80
/** exe: water-douse.md, 0x437D3B — the douse sets the sink count to 0x19, and
 * 0x435F97 raises the wait on each of those frames. */
const SINK_FRAMES = 0x19
/** The battle's steps those 25 frames take. */
const SINK_STEPS = Math.round((SINK_FRAMES * FRAME_SECONDS) / STEP_SECONDS)

/** A pond everywhere — water tiles, the sheet at 0 — with the hand or the
 * muzzle at `from`. */
const pond = (from: { x: number; y: number; z: number }) => {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    heard.push(event)
  }
  const shared = {
    pigs: () => [],
    targets: [],
    present: () => true,
    training: false,
    query: terrain(
      () => 0,
      () => ({ type: TILE_WATER | 4 })
    ),
    pose: { boneToWorld: () => from },
    random: () => 0.5
  }
  const mines = createMines(shared, emit)
  const world = { ...shared, obstacles: new ObstacleField([]), mines }
  return { heard, bullets: createBullets(world, emit), lobs: createLobs(world, emit) }
}

/** The battle's core with nothing moving in it but `shots` and `grenades`:
 * every other thing either wait asks is still. */
const stillBut = (shots: Bullets, grenades: Lobs): BattleCore => {
  const no = { live: () => 0, running: () => false, holding: () => false, waiting: () => 0 }
  return {
    game: { currentPig: null },
    anim: { animating: () => false },
    shots,
    grenades,
    mines: { live: () => 0 },
    swings: { running: () => false },
    effects: { busy: () => false },
    numbers: no,
    tumbles: no,
    corpses: { playing: () => 0 },
    airDrops: { falling: () => 0 },
    scenery: { holding: () => false },
    walkHome: no,
    madRun: no,
    jetpack: { live: () => false },
    guided: { live: () => false },
    homing: { live: () => false },
    airships: no,
    hullWater: no,
    indoors: { all: () => [] },
    ejects: no,
    state: {
      loco: { airborne: null, getUp: 0 },
      climbing: null,
      pending: [],
      walkAway: null,
      wade: null
    }
  } as unknown as BattleCore
}

/** Step until the water puts it out, then count the steps the battle's two
 * world waits hold while it sinks, and say whether they let go once it is gone. */
const holdThroughSink = (
  step: () => void,
  there: () => boolean,
  heard: BattleEvent[],
  core: BattleCore
): { settling: number; unstill: number; sinking: number; after: { settling: boolean; still: boolean } } => {
  for (let k = 0; !heard.some((one) => one.kind === 'doused'); k++) {
    if (k > 600) throw new Error('it never met the water')
    step()
  }
  let held = 0
  let unstill = 0
  let sinking = 0
  for (; there() && sinking < 600; sinking++) {
    if (settling(core)) held++
    if (!stageStill(core)) unstill++
    step()
  }
  return { settling: held, unstill, sinking, after: { settling: settling(core), still: stageStill(core) } }
}

test('R1: a doused grenade holds the beat after the blow for its 25 sink frames, as a doused round does', { tag: '@nodata' }, () => {
  // The lob.
  const lob = pond({ x: 200, y: -300, z: 200 })
  const thrower = pigOf(GRUNT)
  thrower.holding = GRENADE
  expect(lob.lobs.throwOne(thrower, DOWN, GAUGE_FULL)).toBe(true)
  const grenade = holdThroughSink(
    () => lob.lobs.update(STEP_SECONDS),
    () => lob.lobs.all().length > 0,
    lob.heard,
    stillBut(lob.bullets, lob.lobs)
  )
  // exe: weapons/fire/water-douse.md, 0x437D3B and 0x435F8E..0x435FF0 — it
  // sinks for 25 frames…
  expect(grenade.sinking).toBe(SINK_STEPS)
  // exe: weapons/fire/water-douse.md, 0x435F97 — …every one of them raising
  // `[0x537FC0]`; turns/aftermath.md, 0x495288 and 0x49537E — and both of the
  // beat's waits stay while that is up: the world is still settling, and the
  // stage is not still, on every step of the sink.
  expect(grenade.settling).toBe(SINK_STEPS)
  expect(grenade.unstill).toBe(SINK_STEPS)
  // …and once it is gone, nothing of it holds either.
  expect(grenade.after).toEqual({ settling: false, still: true })

  // The round, the same update and the same arm (0x435F8E): what the lob's
  // hold is measured against.
  const gun = pond({ x: 0, y: -160, z: 0 })
  const shooter = pigOf(GRUNT)
  shooter.holding = ROCKET
  expect(gun.bullets.fire(shooter, FLAT)).toBe(true)
  const round = holdThroughSink(
    () => gun.bullets.update(STEP_SECONDS),
    () => gun.bullets.live().length > 0,
    gun.heard,
    stillBut(gun.bullets, gun.lobs)
  )
  expect(grenade).toEqual(round)
})

test('R1: the shot a doused grenade ends is not over until its sink is', { tag: '@nodata' }, () => {
  // The press's own sequence (lib/game/attack.ts `settled`) is the third wait
  // the lob's count reaches: the throw is over when nothing it threw is left,
  // and a sinking one still raises the wait on every frame (0x435F97).
  const { lobs, heard } = pond({ x: 200, y: -300, z: 200 })
  const attack = createAttack({
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: { begin: () => false } as unknown as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    mines: { lay: () => false },
    sights: { refuse: () => {}, angle: () => DOWN } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  const pig = pigOf(GRUNT)
  pig.holding = GRENADE
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, GRENADE)).toBe('charging')
  for (let k = 0; lobs.all().length === 0; k++) {
    if (k > 600) throw new Error('it never left the hand')
    if (k === 30) attack.hold(false)
    attack.update(STEP_SECONDS, pig, GRENADE)
    lobs.update(STEP_SECONDS)
  }
  for (let k = 0; !heard.some((one) => one.kind === 'doused'); k++) {
    if (k > 600) throw new Error('it never met the water')
    attack.update(STEP_SECONDS, pig, GRENADE)
    lobs.update(STEP_SECONDS)
    expect(attack.settled()).toBe(false)
  }
  // exe: weapons/fire/water-douse.md, 0x435F97 — every sink step still holds.
  let sinking = 0
  for (; lobs.all().length > 0 && sinking < 600; sinking++) {
    expect(attack.settled()).toBe(false)
    attack.update(STEP_SECONDS, pig, GRENADE)
    lobs.update(STEP_SECONDS)
  }
  expect(sinking).toBe(SINK_STEPS)
  // …and the step after the last, the shot is over.
  expect(attack.settled()).toBe(true)
})
