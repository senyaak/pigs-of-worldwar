// THE PILLBOX'S GUNS FIRE BURSTS — 45 HEAVY M-GUN and 46 FLAME THROWER, the
// two a pig finds sat in a PILLBOX, loose the bursts of the hand guns whose
// arms they take, round by round, for one round of the building's magazine.
//
// The reading is `weapons/fire/burst.md` in the disasm repo: the after-fire
// switch sends 45 and 46 to the burst's arm (byte map 0x46A570, arm 0x4699E4);
// the burst's set-up map gives 45 the arm of 9 and 10 and 46 the flame
// thrower's (0x479F1D, 0x479F1E), and its firing map sends both to the machine
// guns' arm 0x479CC7. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import type { Mounted } from '../src/lib/game/barrel'
import { createBullets } from '../src/lib/game/bullets'
import type { Bullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Heals } from '../src/lib/game/healing'
import { choosableIn, createIndoors } from '../src/lib/game/indoors'
import type { Building, Indoors } from '../src/lib/game/indoors'
import type { Slot } from '../src/lib/game/inventory'
import type { Lobs } from '../src/lib/game/lobs'
import { createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Sights } from '../src/lib/game/sights'
import type { Strikes } from '../src/lib/game/strikes'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

const HEAVY_M_GUN = 45
const FLAME_THROWER = 46

/** The engine's step, a quarter of the exe's frame (lib/game/engine.ts
 * `STEP_SECONDS`, lib/game/ballistics.ts `FRAME_SECONDS`). */
const STEPS_A_FRAME = 4
const STEP = 1 / (15 * STEPS_A_FRAME)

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

/** The bullets of a field with nothing in it, reporting to `onEvent`. */
const fieldBullets = (onEvent: (event: BattleEvent) => void): Bullets =>
  createBullets(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      // The barrel is the building's, handed in; the pig's hand is never asked.
      pose: { boneToWorld: () => null },
      random: () => 0.5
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
    grenades: { thrown: () => 0, live: () => 0, throwOne: () => false } as unknown as Lobs,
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
