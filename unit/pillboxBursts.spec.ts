// THE PILLBOX'S GUNS FIRE BURSTS — 45 HEAVY M-GUN and 46 FLAME THROWER, the
// two a pig finds sat in a PILLBOX, loose the bursts of the hand guns whose
// arms they take, round by round, for one round of the building's magazine.
//
// The reading is `weapons/fire/burst.md` in the disasm repo: the after-fire
// switch sends 45 and 46 to the burst's arm (byte map 0x46A570, arm 0x4699E4);
// the burst's set-up map gives 45 the arm of 9 and 10 and 46 the flame
// thrower's (0x479F1D, 0x479F1E), and its firing map sends both to the machine
// guns' arm 0x479CC7. And their rounds are on the hand guns' first-hit rule:
// `weapons/fire/hit-by-projectile.md`, the multiplier map 0x478B18, gives kinds
// 0x2C and 0x2D `edi` 5. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import type { Mounted } from '../src/lib/game/barrel'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBullets, SHOT_SHOVE } from '../src/lib/game/bullets'
import type { Bullets, Knock } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { NO_BODY } from '../src/lib/game/body'
import type { Heals } from '../src/lib/game/healing'
import { choosableIn, createIndoors } from '../src/lib/game/indoors'
import type { Building, Indoors } from '../src/lib/game/indoors'
import type { Slot } from '../src/lib/game/inventory'
import type { Lobs } from '../src/lib/game/lobs'
import { createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Sights } from '../src/lib/game/sights'
import type { Strikes } from '../src/lib/game/strikes'
import type { Velocity } from '../src/lib/game/tumble'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

const HEAVY_M_GUN = 45
const FLAME_THROWER = 46

/** Four updates to the exe's frame (lib/game/ballistics.ts `FRAME_SECONDS`),
 * so the frame a round goes off on is read off the update count. */
const STEPS_A_FRAME = 4
const STEP = FRAME_SECONDS / STEPS_A_FRAME

const record = (id: number, name: string): MapObject =>
  ({
    id,
    name,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null
  }) as unknown as MapObject

interface Scene {
  indoors: Indoors
  pillbox: Building
  gunner: Pig
}

/** A map holding one PILLBOX, and a pig with empty trotters sat in it the way
 * the map loader seats one. */
function scene(): Scene {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['gunner'] }],
    spawns: [{ x: 0, z: 0, heading: 0 }]
  })
  const [gunner] = game.players[0].pigs
  gunner.carrying.length = 0
  const indoors = createIndoors([record(1, 'PILLBOX')], () => {}, () => 0)
  const pillbox = indoors.all()[0]
  const query = terrain(() => 0)
  indoors.seat(gunner, pillbox, createLocomotion(query, gunner.position.x, gunner.position.z, gunner.heading))
  return { indoors, pillbox, gunner }
}

/** The barrel a seated pig fires from: level, along +z, out of the box. */
const barrelOf = ({ pillbox }: Scene): Mounted => ({
  from: { x: 0, y: -160, z: 0 },
  heading: 0,
  aim: 0,
  carrier: pillbox.id
})

/** The bullets of a field holding `victims` and nothing else, reporting to
 * `onEvent`, and throwing the bodies it hits through `knock` when given one. */
const fieldBullets = (onEvent: (event: BattleEvent) => void, victims: Pig[] = [], knock?: Knock): Bullets =>
  createBullets(
    {
      pigs: () => victims,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      // The barrel is the building's, handed in; the pig's hand is never asked.
      pose: { boneToWorld: () => null },
      random: () => 0.5,
      knock
    },
    onEvent
  )

/** One press of `skill` from the pillbox's seat, the gun handed the barrel:
 * the exe frame each round left on and the frames the burst made its own
 * noise on, stepped past the longest burst's last frame. */
function burstFrom(skill: number): { frames: number[]; noises: number[]; bursting: boolean } {
  const at = scene()
  at.gunner.holding = skill
  const frames: number[] = []
  const noises: number[] = []
  let step = 0
  const bullets = fieldBullets((event) => {
    if (event.kind === 'fired') frames.push(step / STEPS_A_FRAME)
    if (event.kind === 'burstNoise') noises.push(step / STEPS_A_FRAME)
  })
  expect(bullets.fire(at.gunner, 0, barrelOf(at))).toBe(true)
  for (step = 1; step <= 110 * STEPS_A_FRAME; step++) bullets.update(STEP)
  return { frames, noises, bursting: bullets.bursting() }
}

test.describe('R1 the pillbox\'s guns fire their bursts, round by round', () => {
  test('45 HEAVY M-GUN: a twenty-frame wind-up, then eleven rounds four frames apart', { tag: '@nodata' }, () => {
    const { frames, noises, bursting } = burstFrom(HEAVY_M_GUN)
    // exe: weapons/fire/burst.md — 45 takes the set-up arm of 9 and 10 (map
    // byte 0x479F1D -> 0x479C09: interval 4 at 0x479C1A, last frame 60 at
    // 0x479C1F) and the firing arm 0x479CC7 (a round when the count is a
    // multiple of the interval and at least 20, 0x479CD6): nothing at the
    // press, then 20, 24 .. 60 — the hand machine guns' own cadence.
    expect(frames).toEqual([20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60])
    // exe: weapons/fire/burst.md, 0x479D0C — the burst's own sound is for 14
    // and 46 only.
    expect(noises).toEqual([])
    expect(bursting).toBe(false)
  })

  test('46 FLAME THROWER: a twenty-frame wind-up, then seventeen rounds five frames apart', { tag: '@nodata' }, () => {
    const { frames, noises, bursting } = burstFrom(FLAME_THROWER)
    // exe: weapons/fire/burst.md — 46 takes the flame thrower's set-up arm (map
    // byte 0x479F1E -> 0x479C26: interval 5 at 0x479C53, last frame 100 at
    // 0x479C58) and the firing arm 0x479CC7: 20, 25 .. 100, the hand flame
    // thrower's own cadence.
    expect(frames).toEqual([20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100])
    // exe: weapons/fire/burst.md, 0x479D0C..0x479E3C — the test is for 14 and
    // 46 (`cmp eax, 0x2e` at 0x479D11), so 46's burst plays its sound on frames
    // 20 and 60.
    expect(noises).toEqual([20, 60])
    expect(bursting).toBe(false)
  })
})

/** A pig stood a tile down the barrel's line, with `health` to live through a
 * whole burst. Nothing moves it, so every round lands. */
const victimAt = (health: number): Pig =>
  ({
    id: 2,
    name: 'GRUNT',
    index: 0,
    health,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z: 512 },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/** A body at rest: the speed the knock adds onto (lib/game/bullets.ts `Knock`). */
const STILL: Velocity = { vx: 0, vy: 0, vz: 0 }

/** One press of `skill` from the pillbox's seat into a pig a tile away: what
 * each round took off it, in the order they landed, the health it is left
 * with, what each round raised its smoke to (lib/game/hurtSmoke.ts), and the
 * velocity each knock threw it with — the victim is never moved by them, so
 * every round lands. With `cutAfter`, the gunner is hurt once that many
 * rounds have landed: the burst is over, and the rounds it still owes never
 * leave (`Bullets.cut`). */
function hitsFrom(
  skill: number,
  health: number,
  cutAfter = Infinity
): { amounts: number[]; landed: number; left: number; scorched: number[]; flung: Velocity[] } {
  const at = scene()
  at.gunner.holding = skill
  const victim = victimAt(health)
  const amounts: number[] = []
  let landed = 0
  const scorched: number[] = []
  const flung: Velocity[] = []
  const bullets = fieldBullets(
    (event) => {
      if (event.kind === 'damaged') amounts.push(event.amount)
      if (event.kind === 'hit') landed++
      if (event.kind === 'scorched') scorched.push(event.frames)
    },
    [victim],
    { moving: () => STILL, fling: (_pig, velocity) => flung.push(velocity) }
  )
  expect(bullets.fire(at.gunner, 0, barrelOf(at))).toBe(true)
  let cut = false
  for (let step = 0; step < 600 && bullets.busy(); step++) {
    bullets.update(STEP)
    if (!cut && landed >= cutAfter) {
      bullets.cut(at.gunner.id)
      cut = true
    }
  }
  expect(bullets.busy()).toBe(false)
  return { amounts, landed, left: victim.health, scorched, flung }
}

test.describe('R1 a pillbox burst runs on one hit counter, the first round ×5', () => {
  test('45 HEAVY M-GUN: the first round 40, rounds 2..5 absorbed, the sixth on 8 each', { tag: '@nodata' }, () => {
    const { amounts, landed, left } = hitsFrom(HEAVY_M_GUN, 100)
    // exe: weapons/fire/hit-by-projectile.md — byte 0x478B34 of the map 0x478B18
    // (kind 0x2C) is case 3 -> 0x47878F `mov edi,5`, on one hit counter: the
    // first round the row's 8 (+0x0C 1024 at 0x4C271C) × 5 (0x47882F), rounds
    // 2..5 absorbed (0x478893), from the sixth on the row's 8 each (0x4788AC).
    expect(amounts).toEqual([40, 8, 8, 8, 8, 8, 8])
    // exe: weapons/fire/hit-by-projectile.md, 0x47896A — the absorbed rounds still
    // land and count; eleven rounds, 88 in all.
    expect(landed).toBe(11)
    expect(left).toBe(100 - 88)
  })

  test('46 FLAME THROWER: the first round 20, rounds 2..5 absorbed, the sixth on 4 each', { tag: '@nodata' }, () => {
    const { amounts, landed, left } = hitsFrom(FLAME_THROWER, 100)
    // exe: weapons/fire/hit-by-projectile.md — byte 0x478B35 of the map 0x478B18
    // (kind 0x2D) is case 4 -> 0x478773, which ends in `mov edi,5` (0x478788): the
    // first round the row's 4 (+0x0C 512 at 0x4C2744) × 5 (0x47882F), rounds 2..5
    // absorbed (0x478893), from the sixth on the row's 4 each (0x4788AC).
    expect(amounts).toEqual([20, ...Array<number>(12).fill(4)])
    // exe: weapons/fire/hit-by-projectile.md, 0x47896A — seventeen rounds, 68 in all.
    expect(landed).toBe(17)
    expect(left).toBe(100 - 68)
  })

  test('(#463) a burst cut after two landed rounds has paid the first round\'s whole ×5', { tag: '@nodata' }, () => {
    // exe: weapons/fire/hit-by-projectile.md, 0x478B18 — kind 0x2C is on the multiplier 5:
    // the first round pays 8 × 5 (0x47882F), the second is absorbed (0x478893);
    // the hurt on the gunner ends the burst (`Pig::TakeDamage` clears its flag,
    // 0x467BD6, damage/hit-cancels-attack.md), so nothing more leaves.
    const heavy = hitsFrom(HEAVY_M_GUN, 100, 2)
    expect(heavy.landed).toBe(2)
    expect(heavy.amounts).toEqual([40])
    expect(heavy.left).toBe(100 - 40)
    // exe: the same map, kind 0x2D case 4 (0x478773, the multiplier 5 at 0x478788):
    // the row's 4 × 5, the second absorbed — and both rounds raise the smoke.
    const flame = hitsFrom(FLAME_THROWER, 100, 2)
    expect(flame.landed).toBe(2)
    expect(flame.amounts).toEqual([20])
    expect(flame.left).toBe(100 - 20)
    expect(flame.scorched).toEqual([125, 125])
  })
})

test.describe('(#463) R2 a pillbox round knocks the pig it hits', () => {
  for (const [skill, rounds] of [
    [HEAVY_M_GUN, 11],
    [FLAME_THROWER, 17]
  ] as const) {
    test(`every round of ${skill} that lands adds the 0x30 along its own line`, { tag: '@nodata' }, () => {
      const { flung, landed } = hitsFrom(skill, 100)
      // exe: weapons/fire/hit-by-projectile.md — kinds 0x2C and 0x2D pass the
      // routine's filter (0x478744, 0x478749), nothing between the damage and
      // 0x478AA1 leaves it, and the knock's figure is the literal 0x30
      // (0x478A9D) for every kind but 0x12 (0x478A92): no row field gates it.
      // The absorbed rounds are knocked too (0x478893 jumps to the tail).
      expect(landed).toBe(rounds)
      expect(flung).toHaveLength(rounds)
      // exe: 0x478AA1 — along the round's own pitch and bearing; the barrel is
      // level down +z, so each knock is SHOT_SHOVE down +z onto a body at rest.
      for (const velocity of flung) {
        expect(velocity.vz).toBeCloseTo(SHOT_SHOVE, 5)
        expect(velocity.vy).toBeCloseTo(0, 5)
        expect(velocity.vx).toBeCloseTo(0, 5)
      }
    })
  }
})

test.describe('R2 (#332) a pillbox flame round leaves its pig smoking', () => {
  test('every round of 46 that lands raises the smoke to 125, and none of 45', { tag: '@nodata' }, () => {
    // exe: weapons/fire/hit-by-projectile.md — byte 0x478B35 of the map 0x478B18
    // (kind 0x2D) is case 4, the same 0x478773 as 14's kind 0x17, which raises
    // `[pig+0x1B4]` to 125 (0x478781) ahead of the hit counter: all seventeen
    // rounds, the absorbed ones included (effects/hurt-smoke.md).
    expect(hitsFrom(FLAME_THROWER, 100).scorched).toEqual(Array<number>(17).fill(125))
    // …and byte 0x478B34 (kind 0x2C) is case 3, 0x47878F, `mov edi,5` alone.
    expect(hitsFrom(HEAVY_M_GUN, 100).scorched).toEqual([])
  })
})

/** The menu `pig` is shown where it sits. */
function menuOf({ indoors }: Scene, pig: Pig): Slot[] {
  const inside = indoors.inside(pig)
  expect(inside).not.toBeNull()
  return choosableIn(pig.carrying, inside, inside === null ? 0 : indoors.aboard(inside.id).length)
}

/** One press of `skill` from the seat, through the real attack and the real
 * bullets — the press, the fuse and the whole burst — counting the rounds. */
function pressFrom(at: Scene, skill: number): number {
  const { gunner, indoors } = at
  gunner.holding = skill
  const events: BattleEvent[] = []
  const bullets = fieldBullets((event) => events.push(event))
  const attack = createAttack({
    shots: bullets,
    grenades: { parked: () => false, thrown: () => 0, live: () => 0, throwOne: () => false } as unknown as Lobs,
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
    sights: { refuse: () => {}, angle: () => 0 } as unknown as Sights,
    mount: () => barrelOf(at),
    magazine: (who) => indoors.inside(who)?.magazine ?? null,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  attack.press()
  attack.hold(true)
  expect(attack.begin(gunner, skill)).toBe('used')
  // The fuse's ten frames and the longest burst's hundred, with room over.
  for (let step = 0; step < 130 * STEPS_A_FRAME; step++) {
    attack.update(STEP, gunner, skill)
    bullets.update(STEP)
  }
  expect(bullets.bursting()).toBe(false)
  return events.filter((one) => one.kind === 'fired').length
}

test.describe('UNCHANGED: the magazine pays once a press', () => {
  test('a whole burst of 45 and one of 46 each take one round off the pillbox', { tag: '@nodata' }, () => {
    const at = scene()
    // exe: weapons/fire/burst.md — eleven rounds for 45, seventeen for 46
    // (0x479C09, 0x479C26, 0x479CC7)…
    expect(pressFrom(at, HEAVY_M_GUN)).toBe(11)
    // …and the press spends one round of the slot (0x469795, in the building's
    // arm of `Pig::Attack`'s spend 0x469857..0x4698B5), while the burst's rounds
    // spend none: 0x479BD0 never goes back there (weapons/fire/burst.md, "What
    // the player sees"). Three in the cell (0x43F439), two left.
    expect(menuOf(at, at.gunner)).toEqual([
      { skill: HEAVY_M_GUN, amount: 2 },
      { skill: FLAME_THROWER, amount: 3 }
    ])
    expect(pressFrom(at, FLAME_THROWER)).toBe(17)
    expect(menuOf(at, at.gunner)).toEqual([
      { skill: HEAVY_M_GUN, amount: 2 },
      { skill: FLAME_THROWER, amount: 2 }
    ])
  })
})
