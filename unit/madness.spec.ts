// PHASE 002 (domain) — 25 MADNESS: the timer the cloud's touch sets, the
// release at the canister's end, and what a mad pig does every frame. Pure, no
// Electron.
//
// Every expectation is the exe's: `weapons/gas.md` § MADNESS in the disasm repo
// (the touch 0x477A25, the release 0x437600, the pig update's arm
// 0x46D1FA..0x46D53A, `Pig::TakeDamage`'s cut 0x467BE1, `Pig::Heal`'s tail
// 0x4680A6), and for the run's speed and clip `movement/walk-speed.md` and
// `movement/clips.md` (0x46AD25, 0x46C4AF). The stream and the touch are
// unit/gas.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleCore } from '../src/lib/game/battle/core'
import { tireEveryone } from '../src/lib/game/battle/exertion'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { NO_BODY } from '../src/lib/game/body'
import { HOBBLED_AT, woundBand } from '../src/lib/game/health'
import { ANIM, WOUND_SPEED, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { MAD_FRAMES, SOBER_FRAMES, createMadness } from '../src/lib/game/madness'
import { createMadRun } from '../src/lib/game/madRun'
import { walkSpeed } from '../src/lib/game/movement'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { createPoison } from '../src/lib/game/poison'
import { NO_POSE } from '../src/lib/game/pose'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { createTumbles } from '../src/lib/game/tumble'
import { walkGrantFor } from '../src/lib/game/walkGrant'
import { createWalkHome } from '../src/lib/game/walkHome'
import { createStepMemory } from '../src/lib/game/sidestep'
import { terrain } from './fixture'

const pigAt = (x: number, z: number, id = 1): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    exertion: 0,
    steps: createStepMemory(),
    gone: false,
    hidden: false,
    drop: null
  }) as unknown as Pig

/** A roll that comes out as this `rand() & mask` of a `mask + 1` spread. */
const roll = (value: number, spread: number): number => (value + 0.5) / spread
/** No jitter (`rand & 0x3F` = 0x20), no shriek, no fart: every frame. */
const CALM: Random = () => roll(0x20, 0x40)

interface Field {
  madness: ReturnType<typeof createMadness>
  run: ReturnType<typeof createMadRun>
  pigs: Pig[]
  acting: Pig
  loco: LocomotionState
  heard: BattleEvent[]
  worn: Map<Pig['id'], number>
  /** The pigs handed to the tumbles: a flight, off an edge or a hop. */
  aloft: Pig[]
  /** Step the run `frames` exe frames, one battle step a frame. */
  frames: (frames: number) => void
}

const field = (random: Random = CALM): Field => {
  const pigs: Pig[] = []
  const heard: BattleEvent[] = []
  const worn = new Map<Pig['id'], number>()
  const aloft: Pig[] = []
  const query = terrain(() => 0)
  const madness = createMadness((event) => heard.push(event))
  const run = createMadRun({
    outOfPhysics: (pig) => pig.gone,
    pigs: () => pigs,
    query,
    obstacles: NO_OBSTACLES,
    madness,
    riding: () => false,
    tumbles: { has: (pig) => aloft.includes(pig), adopt: (pig) => void aloft.push(pig) },
    random,
    pose: NO_POSE,
    wear: (pig, clip) => worn.set(pig.id, clip),
    emit: (event) => heard.push(event),
    homeLegs: () => null
  })
  // The acting pig stands far off, out of everything, on the battle's own state.
  const acting = pigAt(-6000, -6000, 99)
  pigs.push(acting)
  const loco = createLocomotion(query, acting.position.x, acting.position.z, 0)
  const frames = (count: number): void => {
    for (let i = 0; i < count; i++) run.update(FRAME_SECONDS, { acting, loco, stepped: () => {} })
  }
  return { madness, run, pigs, acting, loco, heard, worn, aloft, frames }
}

test.describe('the timer', () => {
  test('R2: the touch sets 250 and it does not run until the canister is finished', { tag: '@nodata' }, () => {
    const { madness, run, pigs, frames, heard } = field()
    const pig = pigAt(0, 0)
    pigs.push(pig)
    // exe: weapons/gas.md § MADNESS, 0x477B09 — every touch: bit 4 and `[pig+0x3AE] = 250`.
    expect(MAD_FRAMES).toBe(250)
    madness.afflict(pig)
    expect(madness.mad(pig)).toBe(true)
    expect(heard.filter((one) => one.kind === 'maddened')).toHaveLength(1)
    // exe: 0x46D214 — it counts only while `[pig+0x3B0] == 1`, and only 0x437600
    // writes that: a pig caught while the canister flies is mad for as long as
    // it flies, however long.
    frames(MAD_FRAMES + 50)
    expect(madness.mad(pig)).toBe(true)
    expect(madness.loose(pig)).toBe(false)
    expect(run.holding()).toBe(true)
    // exe: 0x437600 — released on every pig; 0x46D218..0x46D23D — down a frame
    // at a time, and at zero the bit off and released cleared.
    expect(madness.release(pigs)).toBe(pig)
    frames(MAD_FRAMES - 1)
    expect(madness.mad(pig)).toBe(true)
    frames(1)
    expect(madness.mad(pig)).toBe(false)
    expect(madness.loose(pig)).toBe(false)
  })

  test('R2: each touch rewinds it to 250', { tag: '@nodata' }, () => {
    const { madness, pigs, frames } = field()
    const pig = pigAt(0, 0)
    pigs.push(pig)
    madness.afflict(pig)
    madness.release(pigs)
    frames(200)
    // exe: 0x477B09 — the write is on EVERY touch, not only the first.
    madness.afflict(pig)
    frames(MAD_FRAMES - 1)
    expect(madness.mad(pig)).toBe(true)
    frames(1)
    expect(madness.mad(pig)).toBe(false)
  })

  test('R6: any damage above zero leaves 25 frames at most; none leaves it be', { tag: '@nodata' }, () => {
    const { madness, pigs, frames } = field()
    const pig = pigAt(0, 0)
    pigs.push(pig)
    madness.afflict(pig)
    madness.release(pigs)
    frames(10)
    // exe: weapons/gas.md § MADNESS, 0x467BE1 — `Pig::TakeDamage` past its zero
    // test (0x467B81) cuts the timer to 25, the cause not looked at.
    expect(SOBER_FRAMES).toBe(25)
    madness.hurt(pig.id, 0)
    frames(SOBER_FRAMES)
    expect(madness.mad(pig), 'nought is no damage').toBe(true)
    madness.hurt(pig.id, 1)
    frames(SOBER_FRAMES - 1)
    expect(madness.mad(pig)).toBe(true)
    frames(1)
    expect(madness.mad(pig)).toBe(false)
  })

  test('R6: a cut never lengthens what is left', { tag: '@nodata' }, () => {
    const { madness, pigs, frames } = field()
    const pig = pigAt(0, 0)
    pigs.push(pig)
    madness.afflict(pig)
    madness.release(pigs)
    frames(MAD_FRAMES - 10)
    // exe: 0x467BE1 — at most 25: ten left stays ten.
    madness.hurt(pig.id, 40)
    frames(10)
    expect(madness.mad(pig)).toBe(false)
  })

  test('R6: a heal ends it at once, and nothing remains', { tag: '@nodata' }, () => {
    const { madness, run, pigs, frames } = field()
    const pig = pigAt(0, 0)
    pigs.push(pig)
    madness.afflict(pig)
    madness.release(pigs)
    frames(5)
    // exe: weapons/gas.md § The poison, 0x4680A6 — `Pig::Heal`'s tail zeroes the
    // status word and the timers beside it.
    madness.cure(pig.id)
    expect(madness.mad(pig)).toBe(false)
    expect(madness.loose(pig)).toBe(false)
    frames(1)
    expect(run.holding()).toBe(false)
    expect(run.running(pig)).toBe(false)
  })

  test('the turn\'s pass zeroes released: an uncaught pig is not loose next turn', { tag: '@nodata' }, () => {
    const { madness, pigs } = field()
    const caught = pigAt(0, 0, 1)
    const missed = pigAt(3000, 0, 2)
    pigs.push(caught, missed)
    madness.afflict(caught)
    // exe: 0x437616 — released on EVERY pig on the list; the camera only for
    // one with a running timer, the last of them (0x49EC20).
    expect(madness.release(pigs)).toBe(caught)
    // exe: 0x467EC0, 0x467EDE — the end-of-turn pass zeroes timer and released.
    madness.settle()
    madness.afflict(missed)
    expect(madness.loose(missed)).toBe(false)
  })
})

test.describe('the run', () => {
  test('R2: caught while the canister flies, it twitches in place and shrieks', { tag: '@nodata' }, () => {
    // Jitter +31, shriek: the arm's first two rolls (0x46D2C4, 0x46D2E9).
    const rolls = [roll(0x3f, 0x40), roll(0, 16)]
    let at = 0
    const { madness, pigs, frames, heard, worn } = field(() => rolls[at++ % rolls.length])
    const pig = pigAt(0, 0)
    pigs.push(pig)
    madness.afflict(pig)
    frames(10)
    // exe: 0x46D46B — the walk is released only: it stays where it stood.
    expect(pig.position.x).toBe(0)
    expect(pig.position.z).toBe(0)
    // exe: 0x46D2CD — `Pig::Turn(rand & 0x3F − 0x20)`: +31 4096ths a frame.
    expect(pig.heading).toBeCloseTo((10 * 31 * 2 * Math.PI) / 4096, 6)
    expect(worn.get(pig.id)).toBe(ANIM.TURN)
    // exe: 0x46D2E9 — one frame in sixteen, `rand & 0xF` nil: the shriek.
    expect(heard.filter((one) => one.kind === 'madShriek')).toHaveLength(10)
    expect(heard.some((one) => one.kind === 'madFart')).toBe(false)
  })

  test('R3: released, it runs flat out, farts and hops one frame in sixteen', { tag: '@nodata' }, () => {
    // Jitter nil, no shriek, then the fart: 0x46D2C4, 0x46D2E9, 0x46D486.
    const rolls = [roll(0x20, 0x40), roll(1, 16), roll(0, 16)]
    let at = 0
    const { madness, pigs, frames, heard, run, aloft } = field(() => rolls[at++ % rolls.length])
    const pig = pigAt(0, 0)
    pigs.push(pig)
    madness.afflict(pig)
    madness.release(pigs)
    frames(1)
    // exe: 0x46D47C — `Pig::Walk(0x40)`; 0x46D486..0x46D53A — the fart, then
    // `Pig::TryJump`, which for a pig walking forward leaves the ground at once
    // (lib/game/locomotion.ts, 0x46c220).
    expect(heard.filter((one) => one.kind === 'madFart')).toHaveLength(1)
    expect(heard.some((one) => one.kind === 'madShriek')).toBe(false)
    expect(aloft, 'the hop hands it to the flight').toEqual([pig])
    expect(run.running(pig)).toBe(false)
  })

  /** Steps the run in the engine's own steps, two or three to an exe frame, until the
   * hop is in the air or `steps` are up. */
  const untilAloft = ({ run, acting, loco, aloft }: Field, steps: number): void => {
    for (let at = 0; at < steps && aloft.length === 0; at++) run.update(STEP_SECONDS, { acting, loco, stepped: () => {} })
  }

  test('#1726: a hop leaves behind its step, and the arm asks nothing more of it on the way', { tag: '@nodata' }, () => {
    const rolls = [roll(0x20, 0x40), roll(1, 16), roll(0, 16)]
    let at = 0
    const one = field(() => rolls[at++ % rolls.length])
    const pig = pigAt(0, 0)
    one.pigs.push(pig)
    one.madness.afflict(pig)
    one.madness.release(one.pigs)
    untilAloft(one, 10)
    expect(one.aloft).toEqual([pig])
    // exe: 0x46B6B9, 0x46C199 — stepped and launched in the one frame: on the next it
    // is in state 5, which the arm leaves alone (0x46D251..0x46D2B7).
    expect(one.heard.filter(({ kind }) => kind === 'madFart')).toHaveLength(1)
    expect(at).toBe(rolls.length)
  })

  test('#1726: a hop asked for on the last mad frame still leaves the ground', { tag: '@nodata' }, () => {
    /** Two frames, then the 25 a hurt leaves, of which the last ends it: three rolls
     * in each, the fart the third. */
    const LAST_FART = (2 + SOBER_FRAMES - 1) * 3
    let at = 0
    const one = field(() => (++at === LAST_FART ? roll(0, 16) : CALM()))
    const pig = pigAt(0, 0)
    one.pigs.push(pig)
    one.madness.afflict(pig)
    one.madness.release(one.pigs)
    untilAloft(one, 5)
    expect(at, 'two frames').toBe(6)
    one.madness.hurt(pig.id, 1)
    untilAloft(one, 70)
    expect(one.madness.mad(pig)).toBe(false)
    expect(one.heard.filter(({ kind }) => kind === 'madFart')).toHaveLength(1)
    // exe: 0x46D53A, 0x46C199 — it was off the ground before the timer ran out.
    expect(one.aloft).toEqual([pig])
  })

  test('R4: no turn starts while any pig is mad — the hold lasts to the last one', { tag: '@nodata' }, () => {
    const { madness, run, pigs, frames } = field()
    const first = pigAt(0, 0, 1)
    const last = pigAt(3000, 0, 2)
    pigs.push(first, last)
    madness.afflict(first)
    madness.release(pigs)
    frames(100)
    madness.afflict(last)
    // exe: weapons/gas.md § MADNESS, 0x46D207 — `[0x537FC0] = 1` every frame a
    // timer is up, the first test of the post-blow wait (0x495288).
    frames(MAD_FRAMES - 100)
    expect(madness.mad(first)).toBe(false)
    expect(run.holding(), 'the second is still running').toBe(true)
    frames(100)
    expect(madness.mad(last)).toBe(false)
    frames(1)
    expect(run.holding()).toBe(false)
  })

})

test.describe('the gas bypass: MADNESS alone skips the wound', () => {
  const SECONDS = 1
  const FRAMES = Math.round(SECONDS / FRAME_SECONDS)

  test('R7: a pig at a quarter of its health caught by MADNESS runs at full speed on the healthy run clip', { tag: '@nodata' }, () => {
    const { madness, pigs, frames, worn } = field()
    const pig = pigAt(0, 0)
    // A quarter of a grunt's hundred: the hobbled band, (10, 25].
    pig.health = HOBBLED_AT
    expect(woundBand(pig.health)).toBe(1)
    pigs.push(pig)
    madness.afflict(pig)
    madness.release(pigs)
    frames(FRAMES)
    // exe: 0x46AD25 — `Pig::Walk` skips the wound's cut for a released pig with
    // its timer up; 0x46C4AF — `UpdateMovement` keeps clip 0, the healthy run.
    expect(pig.position.z).toBeCloseTo(walkSpeed(walkGrantFor(pig.record)) * SECONDS, 0)
    expect(worn.get(pig.id)).toBe(ANIM.RUN)
  })

  test('R7: the same pig poisoned instead moves at its wounded speed and clip', { tag: '@nodata' }, () => {
    const query = terrain(() => 0)
    const pig = pigAt(0, 0)
    pig.health = HOBBLED_AT
    const poison = createPoison({ training: false }, () => {})
    poison.afflict(pig)
    expect(poison.poisoned(pig)).toBe(true)
    // The poison touches nothing of the walk: the driver writes the wound band,
    // and the stride and the clip take it (exe: 0x46AD38 ×2/3, 0x46C4A5 clip 1).
    const loco = createLocomotion(query, 0, 0, 0)
    loco.wounded = woundBand(pig.health)
    loco.walkGrant = walkGrantFor(pig.record)
    loco.heldAtLimit = false
    for (let i = 0; i < FRAMES; i++) updateLocomotion(loco, query, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
    expect(loco.z).toBeCloseTo(walkSpeed(walkGrantFor(pig.record)) * WOUND_SPEED[1] * SECONDS, 0)
    expect(loco.clip).toBe(ANIM.RUN_WOUNDED)
  })
})

test.describe('#781: a pig walking home goes mad', () => {
  /** A wounded pig past the line on flat ground, the walk home and the madness's
   * run over it in the battle's order (lib/game/battle.ts), and its counter. */
  const outside = (): {
    pig: Pig
    madness: ReturnType<typeof createMadness>
    home: ReturnType<typeof createWalkHome>
    frame: () => { gone: number; tired: number; clip: number | undefined }
  } => {
    const query = terrain(() => 0)
    const pig = pigAt(-14000, 256)
    pig.health = HOBBLED_AT
    pig.heading = Math.PI / 2
    const acting = pigAt(-6000, -6000, 99)
    const pigs = [acting, pig]
    const loco = createLocomotion(query, acting.position.x, acting.position.z, 0)
    const worn = new Map<Pig['id'], number>()
    const wear = (one: Pig, clip: number): void => void worn.set(one.id, clip)
    const adopt = (): void => {
      throw new Error('nobody flies here')
    }
    const madness = createMadness(() => {})
    const shared = { pigs: () => pigs, query, riding: () => false, wear, emit: (): void => {} }
    const home = createWalkHome({
      outOfPhysics: (pig) => pig.gone,
      ...shared,
      obstacles: { ...NO_OBSTACLES, live: () => [] },
      training: false,
      tumbles: { has: () => false, aloft: () => false, adopt, flight: () => undefined, drop: () => {} },
      worn: (one) => worn.get(one.id) ?? null,
      soaked: () => 0,
      mad: madness.mad,
      asks: (one) => run.asks(one)
    })
    const run = createMadRun({
      outOfPhysics: (pig) => pig.gone,
      ...shared,
      obstacles: NO_OBSTACLES,
      madness,
      tumbles: { has: () => false, adopt },
      random: CALM,
      pose: NO_POSE,
      homeLegs: home.legs
    })
    const core = { game: { currentPig: acting }, walkHome: home, madRun: run, everyone: () => pigs, state: { loco } }
    return {
      pig,
      madness,
      home,
      frame() {
        const [from, had] = [pig.position.x, pig.exertion]
        home.update(FRAME_SECONDS, { acting, walkAway: false, loco, fall: adopt, stepsTo: () => {} })
        run.update(FRAME_SECONDS, { acting, loco, stepped: () => {} })
        tireEveryone(core as unknown as BattleCore, FRAME_SECONDS)
        return { gone: pig.position.x - from, tired: pig.exertion - had, clip: worn.get(pig.id) }
      }
    }
  }

  test('R2: it keeps the wounded clip and the two a frame, on one stride a frame, now at full speed', { tag: '@nodata' }, () => {
    const { pig, madness, home, frame } = outside()
    for (let i = 0; i < 60 && !home.walking(pig); i++) frame()
    frame()
    frame()
    const whole = walkSpeed(walkGrantFor(pig.record)) * FRAME_SECONDS
    const step = (label: string, gone: number): void => {
      const now = frame()
      expect(now.gone, label).toBeCloseTo(gone, 3)
      // exe: movement/walk-speed.md, 0x46B254 + 0x46C5C6 — two a frame in clip 1.
      expect(now.tired, label).toBeCloseTo(2, 9)
      expect(now.clip, label).toBe(ANIM.RUN_WOUNDED)
    }
    step('sane', whole * WOUND_SPEED[1])
    // Caught while the canister flies: not released, the wound's cut stands
    // (0x46AD25), and state 2 walks on (0x46E106).
    madness.afflict(pig)
    for (let i = 0; i < 3; i++) step('mad, not released', whole * WOUND_SPEED[1])
    madness.release([pig])
    // The arm's own request comes a frame after its test (0x46D46B..0x46D47C).
    frame()
    // exe: weapons/gas.md, 0x46D47C and 0x46E10A — the arm and state 2 ask for the
    // same 0x40 and raise the same bit, which one update spends: one stride; the
    // wound's cut is skipped (0x46AD25) and clip 1 is kept, mad or not
    // (0x46C452..0x46C466).
    for (let i = 0; i < 3; i++) step('mad and released', whole)
  })
})

test.describe('#537: thrown out of a wall, a mad pig faces the throw', () => {
  /** Ground rising 2 units per unit north of z = 1024, every tile on it a whole
   * wall (the locomotion spec's face): a pig running north is wedged in it,
   * and the throw out is DOWNHILL, south. */
  const wallFace = () =>
    terrain(
      (_x, z) => Math.max(0, z - 1024) * 2,
      (_x, z) => (z >= 1024 ? { type: 0x80, slip: 0 } : {})
    )

  test('R1: a released mad pig that runs into a wall is thrown out facing the throw', { tag: '@nodata' }, () => {
    const query = wallFace()
    const madness = createMadness(() => {})
    const aloft: Pig[] = []
    const pig = pigAt(0, 1024 - 256)
    const acting = pigAt(-6000, -6000, 99)
    const pigs = [acting, pig]
    const run = createMadRun({
      outOfPhysics: (pig) => pig.gone,
      pigs: () => pigs,
      query,
      obstacles: NO_OBSTACLES,
      madness,
      riding: () => false,
      tumbles: { has: (one) => aloft.includes(one), adopt: (one) => void aloft.push(one) },
      random: CALM,
      pose: NO_POSE,
      wear: () => {},
      emit: () => {},
      homeLegs: () => null
    })
    const loco = createLocomotion(query, acting.position.x, acting.position.z, 0)
    madness.afflict(pig)
    madness.release(pigs)
    // It runs north (heading 0, no jitter under CALM) into the face, and past 25
    // frames wedged it is thrown out (0x46D79E, `Pig::EjectFromWall`).
    for (let i = 0; i < 200 && aloft.length === 0; i++) run.update(FRAME_SECONDS, { acting, loco, stepped: () => {} })
    expect(aloft, 'thrown out of the wall, into the flight').toEqual([pig])
    // exe: movement/flight-spin.md § The other turns, weapons/gas.md § MADNESS —
    // `[pig+0x3AE] > 0` (0x46FC85) and `[pig+0x3B0] == 1` (0x46FC9A), so
    // vtbl+0x48 turns it to the throw's bearing (0x46FCAB): downhill, south.
    expect(Math.cos(pig.heading), 'faces south, the way it is thrown').toBeCloseTo(-1, 6)
  })

  test('R1: the acting pig\'s state turns on the throw only while it is mad and released', { tag: '@nodata' }, () => {
    const { madness, acting, loco, frames, pigs } = field()
    frames(1)
    // exe: 0x46FC85..0x46FC9A — a sane pig keeps its facing.
    expect(loco.loose, 'sane').toBe(false)
    madness.afflict(acting)
    frames(1)
    expect(loco.loose, 'mad, the canister still flying: not released').toBe(false)
    madness.release(pigs)
    frames(1)
    expect(loco.loose, 'mad and released').toBe(true)
    madness.cure(acting.id)
    frames(1)
    expect(loco.loose, 'healed').toBe(false)
  })

  test('R1: a mad pig\'s flight that lands in a wall throws it out facing the throw', { tag: '@nodata' }, () => {
    // A floor tilted down to the east, all wall: a slow landing on it is thrown
    // out at once, east (the impact handler's 0x471041..0x47104D).
    const query = terrain((x) => -x / 64, () => ({ type: 0x80, slip: 0 }))
    const flightOf = (mad: boolean): Pig => {
      const pig = pigAt(0, 0)
      pig.position.y = query.height(0, 0) - 10
      const tumbles = createTumbles(
        { query, pigs: () => [pig], obstacles: NO_OBSTACLES, mines: { tread: () => false }, training: false, random: seeded(1), facesThrow: () => mad },
        () => {}
      )
      tumbles.fling(pig, { vx: 0, vy: 0, vz: 0 })
      for (let i = 0; i < 3; i++) tumbles.update(FRAME_SECONDS)
      return pig
    }
    // exe: 0x46FCAB — turned to the bearing, east, by the madness's test alone.
    expect(Math.sin(flightOf(true).heading), 'mad: faces east, the throw').toBeCloseTo(1, 6)
    expect(flightOf(false).heading, 'sane: keeps its own').toBe(0)
  })
})
