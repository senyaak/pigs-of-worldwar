// PHASE 002 (domain) — a gun's round that goes into a body and into the ground, or the
// water, in one step (#1583). Pure.
//
// Read in `weapons/fire/body-and-ground.md` (the disasm repo). The sweep asks the bodies
// first and the ground last (0x40751B, 0x4076C5), but the touches are answered last in,
// first out (0x409D24..0x409D37, 0x4A8B08, 0x4A8B8B): the ground, then the body. Dry
// ground sets the mine in its tile off and spends the round (0x437A6E, 0x437F31), and a
// spent round's own handler does nothing (0x4382B5..0x4382C2), so what it alone would hurt
// is not hurt; a pig's handler asks nothing of the round (0x478052, 0x478710..0x478835).
// Water puts the round out and does not spend it (0x437CCE), so whatever it touched is hurt.

import { expect, test } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Target } from '../src/lib/game/targets'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'
import { earsThat, noted } from './listening'
import { block, cratesOf, crateIn, fieldOf } from './roundWorld'

const RIFLE = 7
const FLAME_THROWER = 14
const ROCKET = 15
const MEDIC_DART = 17
const TRANQUILLISER_DART = 18
/** The pillbox's two guns. */
const MOUNTED_GUN = 45
const MOUNTED_FLAME = 46

/** The battle's own step and the exe's frame. */
const STEPS = [1 / 60, FRAME_SECONDS]

const DRY = terrain(() => 0)
const POND = terrain(() => 0, () => ({ type: TILE_WATER | 4 }))

type Thing = 'pig' | 'hidden pig' | 'dummy' | 'building' | 'vehicle' | 'crate'

/** Where the thing stands, from x = 100 on. */
const BODY = { x: [100, 260], y: [-320, 0], z: [-80, 80] } as const
/** …and a crate a little into the ground, since one is asked at the round's point alone. */
const SUNK = { ...BODY, y: [-320, 100] } as const
const THING = 5
/** What a vehicle that is hurt counts as here: its row is lib/game/hullDamage.ts's. */
const TOLD = -1

const pigAt = (x: number, hidden: boolean): Pig =>
  ({
    id: THING,
    name: 'GRUNT',
    index: 0,
    health: 90,
    carrying: [],
    holding: null,
    position: { x, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null,
    hidden
  }) as unknown as Pig

const dummy = (): Target =>
  ({ id: THING, x: 180, y: -160, z: 0, health: 0x7fff, structure: false, metal: false, bog: false, bodiless: false, bladed: true, box: null }) as unknown as Target

interface Outcome {
  /** What the thing standing there lost, in points: null for not hurt. */
  hurt: number | null
  /** The mine in the tile went off. */
  mine: boolean
  /** The splash. */
  splash: boolean
}

interface Range {
  skill: number
  thing: Thing
  step: number
  wet?: boolean
  /** Some 53° down from 30 over the ground, 5 short of the thing, unless told. */
  up?: number
  aim?: number
}

/** One round of `skill` let go at the thing, flown to its end. */
function shoot({ skill, thing, step, wet = false, up = 30, aim = -600 }: Range): Outcome & { heard: BattleEvent[]; told: number[] } {
  const heard: BattleEvent[] = []
  const lost: number[] = []
  const born = { x: 95, y: -up, z: 0 }
  let trod = 0
  /** An amount in 128ths, as points. */
  const take = (_id: number, amount: number): void => void lost.push(amount / 128)
  const crates = cratesOf(thing === 'crate' ? [crateIn(THING, SUNK)] : [])
  const boxed = thing === 'dummy' || thing === 'building' || thing === 'vehicle'
  const bullets = createBullets(
    {
      pigs: () => (thing === 'pig' || thing === 'hidden pig' ? [pigAt(180, thing === 'hidden pig')] : []),
      targets: thing === 'dummy' ? [dummy()] : [],
      present: () => true,
      training: false,
      query: wet ? POND : DRY,
      obstacles: boxed ? fieldOf(block(THING, BODY)) : NO_OBSTACLES,
      crates: crates.contact,
      mines: { tread: () => (trod++, true) },
      // Points already: a decoy takes the row whole (lib/game/hide.ts).
      soak: (_pig, amount) => void lost.push(amount),
      ...(thing === 'building' && { buildings: { hurt: take } }),
      ...(thing === 'vehicle' && { hulls: { shot: () => void lost.push(TOLD) } }),
      pose: { boneToWorld: () => born },
      random: () => 0.5
    },
    (event) => {
      heard.push(event)
      if (event.kind === 'damaged') lost.push(event.amount)
    }
  )
  if (skill === MEDIC_DART || skill === TRANQUILLISER_DART) {
    // A dart flies as one only out of the hand; its shooter, who is not among the pigs,
    // stands nowhere.
    const shooter = { ...pigAt(0, false), id: 1, holding: skill, heading: Math.PI / 2 }
    expect(bullets.fire(shooter, aim)).toBe(true)
  } else expect(bullets.release(skill, born, Math.PI / 2, aim, undefined)).toBe(true)
  for (let gone = 0; gone < 2 && bullets.busy(); gone += step) bullets.update(step)
  expect(bullets.busy()).toBe(false)
  expect(heard.filter(({ kind }) => kind === 'shotLanded')).toHaveLength(1)
  // A box hurt is told of as a drum too: only the crate standing there counts.
  if (thing === 'crate') for (const { amount } of crates.hurt) take(THING, amount)
  expect(lost.length).toBeLessThanOrEqual(1)
  return {
    hurt: lost[0] ?? null,
    mine: trod > 0 && heard.some(({ kind }) => kind === 'mineTripped'),
    splash: heard.some(({ kind }) => kind === 'doused'),
    heard,
    told: crates.told
  }
}

// exe: weapons/fire/hit-by-projectile.md — a row's points on a pig, five-fold for the
// first of a burst's 14, 45 and 46; objects/building-hits.md § A round — whole on the rest.
const GUNS = [
  { what: 'a round or a flame', rows: [[RIFLE, 20, 20], [FLAME_THROWER, 30, 6], [MOUNTED_GUN, 40, 8], [MOUNTED_FLAME, 20, 4]] },
  { what: 'a dart', rows: [[TRANQUILLISER_DART, 20, 20]] }
] as const
/** The row's points on a pig, on the rest, and what the hull's own ear is told. */
const lossOf = (thing: Thing, onAPig: number, onTheRest: number): number =>
  thing === 'pig' ? onAPig : thing === 'vehicle' ? TOLD : onTheRest

for (const { what, rows } of GUNS) {
  for (const thing of ['pig', 'hidden pig', 'dummy', 'building', 'vehicle', 'crate'] as const) {
    for (const wet of [false, true]) {
      const hurts = thing === 'pig' || wet
      const title = `#1583 WHEN ${what} goes into a ${thing} and into ${wet ? 'water' : 'dry ground'} at once THEN the ${thing} is ${hurts ? '' : 'not '}hurt and ${wet ? 'the water splashes' : 'the mine in the tile goes off'}`
      test(title, { tag: '@nodata' }, () => {
        for (const [skill, onAPig, onTheRest] of rows) {
          for (const step of STEPS) {
            const { hurt, mine, splash } = shoot({ skill, thing, wet, step })
            expect({ hurt, mine, splash }, `${skill}, steps of ${step}`).toEqual({
              hurt: hurts ? lossOf(thing, onAPig, onTheRest) : null,
              // The tile's mine is asked before the water (0x437A6E, then 0x437BE9).
              mine: true,
              splash: wet
            })
          }
        }
      })
    }
  }
}

test('#1583 WHEN a round goes into a crate and into dry ground at once THEN the crate is still told of the touch', { tag: '@nodata' }, () => {
  // exe: 0x4665B1 — the crate's own handler, which drops one under its canopy.
  for (const step of STEPS) expect(shoot({ skill: RIFLE, thing: 'crate', step }).told).toEqual([THING])
})

test('#1583 WHEN a round goes into the body over the ground THEN it is hurt, and the ground does nothing', { tag: '@nodata' }, () => {
  for (const thing of ['pig', 'dummy', 'building', 'hidden pig', 'crate'] as const) {
    for (const step of STEPS) {
      const got = shoot({ skill: RIFLE, thing, step, up: 200 })
      expect({ hurt: got.hurt, mine: got.mine }, `a ${thing}, steps of ${step}`).toEqual({ hurt: 20, mine: false })
    }
  }
})

test('#1583 WHEN the 15 ROCKET goes into a pig or a building and the ground at once THEN the mine goes off with its burst, and water puts it out', { tag: '@nodata' }, () => {
  // exe: 0x437F31 and 0x43847B — state 6 by either touch; 0x437D34 — the douse's quiet flag.
  for (const [thing, step] of [['pig', STEPS[0]], ['pig', STEPS[1]], ['building', STEPS[0]], ['building', STEPS[1]]] as const) {
    const dry = shoot({ skill: ROCKET, thing, step })
    expect(dry.mine, 'the mine').toBe(true)
    expect(dry.heard.filter(({ kind }) => kind === 'detonated'), 'its burst').toHaveLength(1)
    const wet = shoot({ skill: ROCKET, thing, step, wet: true })
    expect(wet.splash, 'the splash').toBe(true)
    expect(wet.heard.filter(({ kind }) => kind === 'detonated'), 'no burst').toEqual([])
  }
})

test('#1583 WHEN a dart skims off the water into a dummy in one step THEN it skims, and the dummy is hurt', { tag: '@nodata' }, () => {
  // exe: 0x437E5D..0x437F17 — the skim stores no state, so the body's touch is answered whole.
  for (const step of STEPS) {
    const got = shoot({ skill: TRANQUILLISER_DART, thing: 'dummy', step, wet: true, up: 2, aim: -100 })
    expect(got.heard.filter(({ kind }) => kind === 'skimmed')).toHaveLength(1)
    expect({ hurt: got.hurt, splash: got.splash }).toEqual({ hurt: 20, splash: false })
  }
})

test('#1583 WHEN a round goes into a body and the ground at once THEN both noises are heard, the ground\'s first', { tag: '@nodata' }, () => {
  /** What the bank is asked for, but for the mine's click and the pig's squeal. */
  const noises = (range: Range): string[] => {
    const played: string[] = []
    const audio = createBattleAudio(earsThat((ask) => void played.push(noted(ask).name)))
    for (const event of shoot(range).heard) if (event.kind === 'shotLanded' || event.kind === 'dartGrounded' || event.kind === 'flameOut') audio.listen(event)
    return played
  }
  for (const step of STEPS) {
    // exe: 0x4380FC, 0x478939 — the ground's noise, then the round's in the pig.
    expect(noises({ skill: RIFLE, thing: 'pig', step })).toEqual(['I_BUILD', 'I_BULIT1'])
    expect(noises({ skill: MEDIC_DART, thing: 'pig', step })).toEqual(['I_BULIT1', 'I_BULIT1'])
    // exe: 0x4381C4 — a flame has none in the ground; it is heard going out (0x434E1E).
    expect(noises({ skill: FLAME_THROWER, thing: 'pig', step }).sort()).toEqual(['FT_GRASS', 'I_BULIT1'])
    // exe: 0x4382C2 — the building's 0x43834A is not reached by a spent round, and is by
    // one the water put out.
    expect(noises({ skill: RIFLE, thing: 'building', step })).toEqual(['I_BUILD'])
    expect(noises({ skill: RIFLE, thing: 'building', step, wet: true })).toEqual(['I_BUILD'])
    expect(noises({ skill: RIFLE, thing: 'pig', step, wet: true })).toEqual(['I_BULIT1'])
  }
})
