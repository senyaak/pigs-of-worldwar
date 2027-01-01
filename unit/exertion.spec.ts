// PHASE 002 (domain) — the exertion counter, `[pig+0x1b8]`: what its legs do to
// it a frame at a time, its clamp, and the winded stand it buys at 250. Pure, no
// Electron.
//
// The writers are `weapons/fire/blast-fatigue-retraction.md`'s list and
// `movement/walk-speed.md`, "The wound"; the reader is `anim/idle.md`, test 9.
// The blows — a blast, a round, a blade — are at the end.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { tireEveryone } from '../src/lib/game/battle/exertion'
import type { BattleCore } from '../src/lib/game/battle/core'
import { burst } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import type { Disguises } from '../src/lib/game/disguise'
import {
  EXERTION_MAX,
  EXERTION_PER_FRAME,
  Effort,
  WINDED_AT,
  blowExertion,
  exert,
  standsWounded,
  tireAll,
  winded
} from '../src/lib/game/exertion'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { die } from '../src/lib/game/health'
import { ANIM, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { Intent, LocomotionState } from '../src/lib/game/locomotion'
import { meleeOf } from '../src/lib/game/melee'
import { ObstacleField } from '../src/lib/game/obstacles'
import { pigBoxOn } from '../src/lib/game/pigBox'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { createStrikes } from '../src/lib/game/strikes'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'

const NORTH = 0 // heading 0 is +z
const FLAT = terrain(() => 0)
const SEA = terrain(
  () => 0,
  () => ({ type: 0x24 })
)
/** Ground rising 2 units per unit north of z = 1024, every tile on it a wall —
 * the face unit/locomotion.spec.ts scrambles up. */
const FACE = terrain(
  (_x, z) => Math.max(0, z - 1024) * 2,
  (_x, z) => (z >= 1024 ? { type: 0x80, slip: 0 } : {})
)

const FORWARD: Intent = { walk: 1, turn: 0, jump: false }
const BACK: Intent = { walk: -1, turn: 0, jump: false }
const STILL: Intent = { walk: 0, turn: 0, jump: false }

const pigAt = (exertion = 0, health = 50): Pig => ({ id: 1, health, exertion }) as unknown as Pig

/** The step one frame of `intent` raises, read the way the pig update reads it. */
function stepOf(query: TerrainQuery, intent: Intent, at: { x: number; z: number } = { x: 0, z: 0 }): Effort {
  const legs = createLocomotion(query, at.x, at.z, NORTH)
  updateLocomotion(legs, query, intent, FRAME_SECONDS)
  return legs.effort
}

/** One frame of `pig` on these legs, as the battle runs it. */
const tire = (pig: Pig, effort: Effort): void => tireAll([pig], () => effort, FRAME_SECONDS)

// ——— the step the legs raise ———

test('a forward step is bit 1, and a frame of it adds one', { tag: '@nodata' }, () => {
  // exe: movement/walk-speed.md, 0x46ae44 — `Pig::Walk` raises bit 1 forward;
  // 0x46b254 — `UpdateMovement` adds one for it.
  expect(stepOf(FLAT, FORWARD)).toBe(Effort.Forward)
  expect(EXERTION_PER_FRAME[Effort.Forward]).toBe(1)
  const pig = pigAt(10)
  tire(pig, Effort.Forward)
  expect(pig.exertion).toBeCloseTo(11, 9)
})

test('a backward step is bit 2, and it neither adds nor drains', { tag: '@nodata' }, () => {
  // exe: 0x46af18 raises bit 2 backwards; 0x46b257 takes its step and jumps past
  // the counter's write at 0x46b289.
  expect(stepOf(FLAT, BACK)).toBe(Effort.Back)
  const pig = pigAt(10)
  tire(pig, Effort.Back)
  expect(pig.exertion).toBe(10)
})

test('swimming, either way, adds two a frame', { tag: '@nodata' }, () => {
  // exe: 0x46adfe raises bit 0x20 in the water, capped at ±16 so both ways;
  // 0x46b277..0x46b287 adds two for it (the two set at 0x46b23d).
  expect(stepOf(SEA, FORWARD)).toBe(Effort.Hard)
  expect(stepOf(SEA, BACK)).toBe(Effort.Hard)
  expect(EXERTION_PER_FRAME[Effort.Hard]).toBe(2)
  const pig = pigAt(10)
  tire(pig, Effort.Hard)
  expect(pig.exertion).toBeCloseTo(12, 9)
})

test('the wall slot adds two a frame, as the water does', { tag: '@nodata' }, () => {
  // exe: 0x46ae2c raises bit 0x10 for the wall slot; 0x46b267..0x46b287 adds two.
  expect(stepOf(FACE, FORWARD, { x: 0, z: 1024 + 40 })).toBe(Effort.Hard)
})

test('nobody walking it, the counter drains by one a frame', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-fatigue-retraction.md, 0x46d563 (the acting pig) and
  // 0x46d73b (the rest) — no bit up in the movement byte, one off.
  expect(stepOf(FLAT, STILL)).toBe(Effort.Still)
  expect(EXERTION_PER_FRAME[Effort.Still]).toBe(-1)
  const pig = pigAt(10)
  tire(pig, Effort.Still)
  expect(pig.exertion).toBeCloseTo(9, 9)
})

test('in the air nothing is walked, so the counter drains', { tag: '@nodata' }, () => {
  // exe: 0x46aa32 — `Pig::Walk` returns on state 5 before it raises any bit.
  const legs = createLocomotion(FLAT, 0, 0, NORTH)
  legs.y = -2000
  legs.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null }
  updateLocomotion(legs, FLAT, FORWARD, FRAME_SECONDS)
  expect(legs.airborne, 'still flying').not.toBeNull()
  expect(legs.effort).toBe(Effort.Still)
})

test('a frame is the pig update’s: half a frame moves it half as far', { tag: '@nodata' }, () => {
  const pig = pigAt(10)
  tireAll([pig], () => Effort.Forward, FRAME_SECONDS / 2)
  expect(pig.exertion).toBeCloseTo(10.5, 9)
})

test('a dead pig is not tired', { tag: '@nodata' }, () => {
  const pig = pigAt(10, -1)
  die(pig)
  tire(pig, Effort.Still)
  expect(pig.exertion).toBe(10)
})

// ——— the clamp ———

test('the counter is held between 0 and 300', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-fatigue-retraction.md, 0x46dcb2..0x46dccf — over
  // 300 it is put back to 300, under nought to nought.
  expect(EXERTION_MAX).toBe(300)
  const top = pigAt(299.5)
  tire(top, Effort.Hard)
  expect(top.exertion).toBe(300)
  const bottom = pigAt(0.5)
  tire(bottom, Effort.Still)
  expect(bottom.exertion).toBe(0)
  const charged = pigAt(280)
  exert(charged, 60)
  expect(charged.exertion).toBe(300)
})

// ——— the battle spends the step ———

test('the battle reads the step once: the next frame with no walk drains', { tag: '@nodata' }, () => {
  const acting = pigAt(100)
  const bystander = pigAt(100)
  acting.id = 1
  bystander.id = 2
  const loco = createLocomotion(FLAT, 0, 0, NORTH)
  updateLocomotion(loco, FLAT, FORWARD, FRAME_SECONDS)
  const core = {
    game: { currentPig: acting },
    walkHome: { legs: (): LocomotionState | null => null },
    // Nobody is MAD: no running pig has legs of its own (lib/game/madRun.ts).
    madRun: { legs: (): LocomotionState | null => null },
    everyone: () => [acting, bystander],
    state: { loco }
  } as unknown as BattleCore
  tireEveryone(core, FRAME_SECONDS)
  // exe: 0x46d550 / 0x46d728 — the byte raised by the last frame's walk is
  // spent by this frame's update; nobody walked the bystander, so it drains.
  expect(acting.exertion).toBeCloseTo(101, 9)
  expect(bystander.exertion).toBeCloseTo(99, 9)
  tireEveryone(core, FRAME_SECONDS)
  expect(acting.exertion, 'the step was spent').toBeCloseTo(100, 9)
})

test('a pig on its way home is tired by its own legs', { tag: '@nodata' }, () => {
  // exe: terrain/boundary.md — the walk home is the pig's ordinary `Pig::Walk`,
  // spent by its update at 0x46d734 like anybody's.
  const walker = pigAt(100)
  const legs = createLocomotion(SEA, 0, 0, NORTH)
  updateLocomotion(legs, SEA, FORWARD, FRAME_SECONDS)
  const core = {
    game: { currentPig: null },
    walkHome: { legs: (pig: Pig): LocomotionState | null => (pig === walker ? legs : null) },
    // Nobody is MAD: no running pig has legs of its own (lib/game/madRun.ts).
    madRun: { legs: (): LocomotionState | null => null },
    everyone: () => [walker],
    state: { loco: createLocomotion(FLAT, 0, 0, NORTH) }
  } as unknown as BattleCore
  tireEveryone(core, FRAME_SECONDS)
  expect(walker.exertion).toBeCloseTo(102, 9)
})

// ——— winded at 250 ———

test('at 250 a pig is winded, at 249 it is not', { tag: '@nodata' }, () => {
  // exe: anim/idle.md, 0x472210 — the idle picker's test 9, exertion 250 and up.
  expect(WINDED_AT).toBe(250)
  expect(winded(pigAt(250))).toBe(true)
  expect(winded(pigAt(249.9))).toBe(false)
  expect(standsWounded(pigAt(250))).toBe(true)
  expect(standsWounded(pigAt(249.9))).toBe(false)
  // …the same stand test 8 gives ten points or under.
  expect(standsWounded(pigAt(0, 10))).toBe(true)
})

test('a winded acting pig stands in clip 29, unless a weapon is drawn', { tag: '@nodata' }, () => {
  // exe: anim/idle.md, 0x472210 — test 9 picks clip 29; test 3, a weapon drawn,
  // precedes it and keeps the ordinary stand.
  const legs = createLocomotion(FLAT, 0, 0, NORTH)
  legs.winded = true
  updateLocomotion(legs, FLAT, STILL, FRAME_SECONDS)
  expect(legs.clip).toBe(ANIM.WOUNDED)
  expect(ANIM.WOUNDED).toBe(29)
  legs.armed = true
  updateLocomotion(legs, FLAT, STILL, FRAME_SECONDS)
  expect(legs.clip).toBe(ANIM.IDLE)
  legs.armed = false
  legs.winded = false
  updateLocomotion(legs, FLAT, STILL, FRAME_SECONDS)
  expect(legs.clip).toBe(ANIM.IDLE)
})

test('a pig that has run 260 frames stands winded for eleven', { tag: '@nodata' }, () => {
  // exe: 0x46b254 one a frame running; 0x46d563 one off a frame standing;
  // 0x472210 winded at 250.
  const pig = pigAt(0)
  for (let frame = 0; frame < 260; frame++) tire(pig, Effort.Forward)
  expect(pig.exertion).toBeCloseTo(260, 6)
  let standing = 0
  while (winded(pig)) {
    tire(pig, Effort.Still)
    standing++
  }
  expect(standing).toBe(11)
})

// ——— the wounded run ———

/** A pig's legs and its counter, run forward from rest a battle frame at a time,
 * until the counter first stands at 250; how many frames that took. */
const framesToWinded = (wounded: 0 | 1 | 2): number => {
  const pig = pigAt(0)
  const legs = createLocomotion(FLAT, 0, 0, NORTH)
  legs.wounded = wounded
  let frames = 0
  while (!winded(pig)) {
    updateLocomotion(legs, FLAT, FORWARD, FRAME_SECONDS)
    tire(pig, legs.effort)
    frames++
    if (frames > 1000) throw new Error('never winded')
  }
  return frames
}

test.describe('#781: the wounded run cycles cost exertion of their own', () => {
  test('R1: run clips 1 and 2 add two a frame, the pick\'s frame included', { tag: '@nodata' }, () => {
    for (const [band, clip] of [
      [1, ANIM.RUN_WOUNDED],
      [2, ANIM.RUN_HURT]
    ] as const) {
      const pig = pigAt(0)
      const legs = createLocomotion(FLAT, 0, 0, NORTH)
      legs.wounded = band
      for (let frame = 1; frame <= 3; frame++) {
        updateLocomotion(legs, FLAT, FORWARD, FRAME_SECONDS)
        expect(legs.clip).toBe(clip)
        tire(pig, legs.effort)
        // exe: movement/walk-speed.md, 0x46B254 — one for the forward bit; and
        // one more on the frame clip 1 or 2 is picked (0x46C4DA, 0x46C4F3) or on
        // every later one, in the cursor's tail (0x46C5C6). Never both: the pick
        // leaves before the cursor (0x46C533).
        expect(pig.exertion, `clip ${clip}, frame ${frame}`).toBeCloseTo(2 * frame, 9)
      }
    }
  })

  test('R1: a wounded runner is winded in 125 frames, a sound one in 250', { tag: '@nodata' }, () => {
    // exe: movement/walk-speed.md, "How fast a run winds a pig" — two a frame
    // against the winded stand's 250 (0x47221D), and one a frame in clip 0, whose
    // tail (0x46C5EE..0x46C605) and pick (0x46C4FB) add nothing.
    expect(framesToWinded(1)).toBe(125)
    expect(framesToWinded(2)).toBe(125)
    expect(framesToWinded(0)).toBe(250)
  })

  test('R1: only the forward run: a wounded pig backing, swimming or in the wall slot pays as any', { tag: '@nodata' }, () => {
    const paid = (query: TerrainQuery, intent: Intent, at = { x: 0, z: 0 }): number => {
      const pig = pigAt(0)
      const legs = createLocomotion(query, at.x, at.z, NORTH)
      legs.wounded = 2
      updateLocomotion(legs, query, intent, FRAME_SECONDS)
      tire(pig, legs.effort)
      return pig.exertion
    }
    // exe: 0x46C5CE..0x46C5EC — the backward clip's tail adds nothing, and bit 2
    // skips the counter (0x46B257).
    expect(paid(FLAT, BACK)).toBe(0)
    // exe: 0x46B287 — the water's and the wall slot's two; the swim never reaches
    // the clip block (0x46C265) and the Scramble's tail adds nothing (0x46C55F).
    expect(paid(SEA, FORWARD)).toBeCloseTo(2, 9)
    expect(paid(FACE, FORWARD, { x: 0, z: 1024 + 40 })).toBeCloseTo(2, 9)
  })

  test('R2: a pig gone mad in a wounded run keeps the clip and the two a frame until it is picked again', { tag: '@nodata' }, () => {
    const pig = pigAt(0)
    const legs = createLocomotion(FLAT, 0, 0, NORTH)
    const step = (intent: Intent): number => {
      const had = pig.exertion
      updateLocomotion(legs, FLAT, intent, FRAME_SECONDS)
      tire(pig, legs.effort)
      return pig.exertion - had
    }
    legs.wounded = 1
    expect(step(FORWARD)).toBeCloseTo(2, 9)
    legs.loose = true
    for (let frame = 0; frame < 5; frame++) {
      // exe: movement/walk-speed.md, 0x46C452..0x46C466 — clip 1 is kept over 10
      // points and up to 25 with no madness test, so its tail goes on adding.
      expect(step(FORWARD)).toBeCloseTo(2, 9)
      expect(legs.clip).toBe(ANIM.RUN_WOUNDED)
    }
    // A stand between, and the next forward frame picks: mad, clip 0 at one a frame.
    step(STILL)
    // exe: 0x46C4AF..0x46C4C0, 0x46C4FB — over 25 points or mad, clip 0.
    expect(step(FORWARD)).toBeCloseTo(1, 9)
    expect(legs.clip).toBe(ANIM.RUN)
  })

  test('R2: a band crossed while mad is a pick, and the pick takes clip 0', { tag: '@nodata' }, () => {
    const legs = createLocomotion(FLAT, 0, 0, NORTH)
    legs.wounded = 1
    updateLocomotion(legs, FLAT, FORWARD, FRAME_SECONDS)
    legs.loose = true
    legs.wounded = 2
    updateLocomotion(legs, FLAT, FORWARD, FRAME_SECONDS)
    // exe: 0x46C45F, 0x46C468..0x46C46B — clip 1 does not fit ten points or under
    // and is not clip 2, so it is picked anew (0x46C49A), and mad takes clip 0.
    expect(legs.clip).toBe(ANIM.RUN)
    expect(legs.effort).toBe(Effort.Forward)
  })
})

// ——— the blows ———

/** Two pigs a long way apart on a fresh battle: the first at the origin. */
const twoPigs = (): [Pig, Pig] => {
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['ABLE', 'BAKER'] }],
    spawns: [
      { x: 0, z: 0, y: 0, body: NO_BODY },
      { x: 10_000, z: 0, y: 0, body: NO_BODY }
    ]
  })
  const [one, two] = game.players[0].pigs
  return [one, two]
}

/** A blast of `points` at full strength on the pig's own soles. */
const blastOn = (pig: Pig, points: number, disguises?: Disguises): void =>
  burst(
    { x: pig.position.x, y: pig.position.y, z: pig.position.z },
    { damage: points * DAMAGE_UNIT, reach: blastReach(1024) },
    { pigs: () => [pig], targets: [], present: () => true, training: false, disguises },
    () => {}
  )

test.describe('R1 winded by a blow', () => {
  test('a blast adds twice its damage in 128ths: a point gives 256, more meets 300', { tag: '@nodata' }, () => {
    // exe: weapons/fire/blast-fatigue-retraction.md, 0x477C54..0x477C64 — the
    // blast arm adds `edi + edi` to `[pig+0x1B8]`, `edi` being the points dealt
    // times 128 (0x477C4A..0x477C4D), right after `TakeDamage` (0x477C51).
    expect(blowExertion(1)).toBe(256)
    const [pig] = twoPigs()
    pig.health = 50
    blastOn(pig, 1)
    expect(pig.exertion).toBe(256)
    expect(winded(pig), 'past the idle picker’s 250 (0x47221D)').toBe(true)
    const [other] = twoPigs()
    other.health = 50
    blastOn(other, 30)
    // exe: 0x46DCB2..0x46DCB8 — 7680 held at the clamp's 300.
    expect(other.exertion).toBe(EXERTION_MAX)
  })

  test('a disguised pig is not winded by a blast: its decoy takes the share', { tag: '@nodata' }, () => {
    // exe: weapons/fire/phantom-sweep.md, 0x406A3F — the sweep's candidates
    // skip a body with bit 0 up, which `SetHidden` raises on the pig
    // (weapons/hidden-pig-hit.md, 0x47D3B6), so the pig's blast arm and its
    // winding (0x477C54) are never reached; the decoy's own arm takes the
    // falloff (weapons/espionage.md, 0x48EB2E).
    const [pig] = twoPigs()
    pig.health = 50
    pig.hidden = true
    const soaked: number[] = []
    blastOn(pig, 1, { box: () => pigBoxOn(pig.position), absorb: (_pig, amount) => void soaked.push(amount) })
    expect(soaked, 'the share went to the decoy').toEqual([1])
    expect(pig.exertion).toBe(0)
  })

  test('a round that hits a pig directly winds it to 300', { tag: '@nodata' }, () => {
    // exe: weapons/fire/blast-fatigue-retraction.md, 0x47883E..0x478859 — the
    // first hit adds twice row +0x0C times the multiplier; a rifle round's 2560
    // (lib/game/projectile.ts) makes 5120, held at 300 (0x46DCB8).
    const [shooter, victim] = twoPigs()
    shooter.position = { x: 0, y: 0, z: 0 }
    victim.position = { x: 0, y: 0, z: 512 }
    victim.health = 500
    shooter.holding = 7
    const bullets = createBullets(
      {
        pigs: () => [shooter, victim],
        holds: createLaunchHolds(),
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([]),
        mines: { tread: () => false },
        pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
        random: () => 0.5
      },
      () => {}
    )
    expect(bullets.fire(shooter, 0)).toBe(true)
    for (let step = 0; step < 600 && bullets.busy(); step++) bullets.update(1 / 60)
    expect(victim.health, 'the round landed').toBeLessThan(500)
    expect(victim.exertion).toBe(EXERTION_MAX)
  })

  test('a round into a disguised pig winds nobody: the decoy takes it', { tag: '@nodata' }, () => {
    // exe: weapons/espionage.md, 0x48DB4E — the decoy hands what breaks through
    // to the pig's `TakeDamage` alone, never through `Pig::HitByProjectile`'s
    // write at 0x47883E.
    const [shooter, victim] = twoPigs()
    shooter.position = { x: 0, y: 0, z: 0 }
    victim.position = { x: 0, y: 0, z: 512 }
    victim.health = 500
    victim.hidden = true
    shooter.holding = 7
    let soaked = 0
    const bullets = createBullets(
      {
        pigs: () => [shooter, victim],
        holds: createLaunchHolds(),
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([]),
        mines: { tread: () => false },
        pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
        random: () => 0.5,
        disguises: {
          box: () => pigBoxOn(victim.position),
          absorb: (_pig, amount) => {
            soaked += amount
          }
        }
      },
      () => {}
    )
    expect(bullets.fire(shooter, 0)).toBe(true)
    for (let step = 0; step < 600 && bullets.busy(); step++) bullets.update(1 / 60)
    expect(soaked, 'the round reached the decoy').toBeGreaterThan(0)
    expect(victim.exertion).toBe(0)
  })

  /** One swing of `skill` from the origin, the blade sampled on a victim 200 ahead. */
  const struckBy = (skill: number): Pig => {
    const [swinger, victim] = twoPigs()
    swinger.position = { x: 0, y: 0, z: 0 }
    swinger.heading = 0
    swinger.holding = skill
    swinger.carrying = [{ skill, amount: 99 }]
    victim.position = { x: 0, y: 0, z: 200 }
    victim.health = 500
    const strikes = createStrikes(
      {
        pigs: () => [swinger, victim],
        targets: [],
        present: () => true,
        training: false,
        pose: { boneToWorld: () => ({ x: 0, y: 0, z: 200 }) },
        clips: Array.from({ length: 128 }, () => ({ frameCount: 36 }))
      },
      () => {}
    )
    expect(strikes.begin(swinger)).toBe(true)
    for (let step = 0; step < 600 && strikes.running(); step++) strikes.update(1 / 60, swinger)
    expect(victim.health, 'the blade landed').toBeLessThan(500)
    return victim
  }

  test('a blade adds its knockback, 75 to 200 by weapon', { tag: '@nodata' }, () => {
    // exe: damage/blade-on-corpse.md, 0x478621..0x478631 — `HitByHandToHand`
    // adds the knockback its switch picked (0x4785C0, table 0x4786F4: 100,
    // 125, 75, 150, 200 for weapons 1..5) to `[pig+0x1B8]`.
    const knockbacks = [1, 2, 3, 4, 5].map((skill) => meleeOf(skill)?.knockback)
    expect(knockbacks).toEqual([100, 125, 75, 150, 200])
    for (const skill of [1, 2, 3, 4, 5]) {
      expect(struckBy(skill).exertion, `weapon ${skill}`).toBe(knockbacks[skill - 1])
    }
  })
})
