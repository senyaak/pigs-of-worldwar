// PHASE 002 (domain) — a MINE or an AP MINE (skills 35 and 36, projectile kinds
// 38 and 39) drops from where the hand lets it go, rests on what is under it
// or sinks, and an explosion throws the AP MINE. Pure, no Electron: real lobs
// over real mines on a fixture terrain, the layer's `plant` as the laying
// clip's event calls it.
//
// The reading is in the disasm repo: `weapons/laid-charge-rest.md` for the
// fall and the rest, `weapons/fire/blast-push-projectile.md` § A resting AP
// MINE, TNT or skill 38's charge for the throw, whose worked flights (its
// script, § 7 b) the throws below are held to.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeFrames } from '../src/lib/game/ballistics'
import { LOB_EFFECT_ID } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import type { HurtCrates } from '../src/lib/game/bodyTouch'
import { lobCarrier } from '../src/lib/game/carriers'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { LAID_CHARGE } from '../src/lib/game/gauge'
import { DROPLET, MINE_LAYER, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { laidBirth } from '../src/lib/game/laidCharge'
import { LOB_STEP, createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { ARM_FRAMES, createMines } from '../src/lib/game/mines'
import type { Laid, Mines } from '../src/lib/game/mines'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { NO_POSE } from '../src/lib/game/pose'
import { lobPose, birthPose } from '../src/lib/game/projectilePose'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { TILE_MINE, TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'
import { cratesOf, crateIn } from './roundWorld'
import { CAP, pressFire, twoSappers } from './twoSappers'

const MINE = 35
const AP_MINE = 36

/** The top of a pig's box over its feet (exe: movement/collision-box.md,
 * 0x466F19, 0x479860). */
const PIG_TOP = 320

/** exe: weapons/laid-charge-rest.md § Born with its box in the ground — b = 32
 * for the mines (0x432226), so born with the underside 77.8 − 32 over the
 * layer's feet. */
const BORN_OVER = 45.8

const pigAt = (at: Point, id: number, heading = 0): Pig =>
  ({
    id,
    name: 'SAPPER',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { ...at },
    body: NO_BODY,
    heading,
    pigClass: 5,
    record: 5,
    gone: false,
    drop: null
  }) as unknown as Pig

interface Field {
  lobs: Lobs
  mines: Mines
  pigs: Pig[]
  heard: BattleEvent[]
}

interface FieldOptions {
  /** Up-positive. */
  elevation?: (x: number, z: number) => number
  /** The type byte of the tile with its low corner at (x, z). */
  type?: (x: number, z: number) => number
  crates?: HurtCrates
  boxes?: MapObject[]
}

function field(options: FieldOptions = {}): Field {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const pigs: Pig[] = []
  const typeOf = options.type ?? (() => 0)
  const shared = {
    pigs: () => pigs,
    targets: [],
    present: () => true,
    training: false,
    query: terrain(options.elevation ?? (() => 0), (x, z) => ({ type: typeOf(x, z) })),
    random: () => 0
  }
  const mines = createMines({ ...shared, ...NO_SHELLS }, emit)
  const lobs = createLobs(
    {
      ...shared,
      // The birth point is the exe's measured one: the plant asks no hand.
      pose: NO_POSE,
      obstacles: new ObstacleField(options.boxes ?? []),
      mines,
      ...(options.crates ? { crates: options.crates } : {})
    },
    emit
  )
  return { lobs, mines, pigs, heard }
}

/** `pig` lays `skill`, and the one projectile made. */
function lay(lobs: Lobs, pig: Pig, skill: number): Lobbed {
  pig.holding = skill
  expect(lobs.plant(pig, LAID_CHARGE), 'the lay puts something in the world').toBe(true)
  const made = lobs.all()
  expect(made).toHaveLength(1)
  return made[0]
}

/** One of the exe's frames of the battle: the lobs, then the mines. */
const frame = ({ lobs, mines }: Field): void => {
  lobs.update(FRAME_SECONDS)
  mines.update(FRAME_SECONDS)
}

/** Frames until nothing is in the air, and how many. */
function settle(one: Field, limit = 200): number {
  let frames = 0
  while (one.lobs.live() > 0 && frames < limit) {
    frame(one)
    frames++
  }
  expect(one.lobs.live()).toBe(0)
  return frames
}

/** The one mine at rest. */
function resting({ mines }: Field): Laid {
  expect(mines.laid()).toHaveLength(1)
  return mines.laid()[0]
}

const count = (heard: readonly BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((one) => one.kind === kind).length

/** A box of the map's, its middle on flat ground at (x, z) and its top 200 up. */
const boxAt = (x: number, z: number): MapObject =>
  ({
    id: 1,
    name: 'STW07PWW',
    x,
    y: 0,
    z,
    yaw: 0,
    shape: SHAPE_BOX,
    box: { x: 256, y: 400, z: 256 },
    contents: null
  }) as unknown as MapObject

for (const [name, skill, kind] of [
  ['a MINE', MINE, 38],
  ['an AP MINE', AP_MINE, 39]
] as const) {
  test(`R1: ${name} is born at the charge's point, falls at 10 a frame squared and lies below it`, { tag: '@nodata' }, () => {
    const one = field()
    const { lobs, mines, heard } = one
    // On a ledge 400 up the terrain does not draw, so the fall is long enough
    // to see.
    const heading = 0.7
    const layer = pigAt({ x: 1000, y: -400, z: 1000 }, 1, heading)
    const mine = lay(lobs, layer, skill)
    // exe: 0x47B2C8, 0x431F8A — skill 35 makes id 426, kind 38; 36 makes 427,
    // kind 39
    expect(lobOf(mine.skill)).toMatchObject({ id: kind + 388, kind })
    // exe: 0x47A128 — bone 5 + row 2 of 0x4D0EE0: 181.3 forward, 10.0 to the
    // side, 77.8 over the bottom of the layer's box
    // (weapons/laid-charge-rest.md § The point, laid-charge-birth.py)
    const dx = mine.x - layer.position.x
    const dz = mine.z - layer.position.z
    expect(dx * Math.sin(heading) + dz * Math.cos(heading)).toBeCloseTo(181.3, 6)
    expect(Math.hypot(dx, dz)).toBeCloseTo(Math.hypot(181.3, 10), 6)
    expect(mine.y).toBeCloseTo(-400 - BORN_OVER, 9)
    // exe: 0x47B336, 0x47B33D — a charge and a pitch of 0: no speed at all
    expect(Math.hypot(mine.vx, mine.vy, mine.vz)).toBe(0)
    // exe: 0x432371 — in the air it wears its layer's yaw, level
    expect(lobPose(mine)).toEqual(birthPose(0, heading))
    expect(mines.laid()).toEqual([])

    const born = { x: mine.x, y: mine.y, z: mine.z }
    const fall: number[] = []
    for (let i = 0; i < 5; i++) {
      frame(one)
      fall.push(mine.y - born.y)
    }
    // exe: 0x4A8E55 — gravity 10 a frame squared from its birth, p += v before
    // v −= 10 (0x410F0A, 0x410F12)
    fall.forEach((down, i) => expect(down).toBeCloseTo([0, 10, 30, 60, 100][i], 6))

    const flown = 5 + settle(one)
    // exe: weapons/laid-charge-rest.md § The ground, 0x437FA5..0x438048 — its
    // underside on the ground under the birth point, nothing across: from
    // 445.8 up that is the frame 10·n(n−1)/2 first passes it, the tenth
    expect(flown).toBe(10)
    const lies = resting(one)
    expect([lies.x, lies.z]).toEqual([born.x, born.z])
    expect(lies.y).toBeCloseTo(0, 9)
    expect(lies.skill).toBe(skill)
    // exe: 0x47B31B — the layer's yaw is the mine's own
    expect(lies.heading).toBe(heading)
    // exe: weapons/mines.md § Laying one, 0x436961 → 0x43699D — 25 frames of
    // arming from its BIRTH, the fall among them, then the click, once
    expect(count(heard, 'mineArmed')).toBe(0)
    for (let i = flown; i < ARM_FRAMES - 1; i++) frame(one)
    expect(count(heard, 'mineArmed')).toBe(0)
    for (let i = 0; i < 2; i++) frame(one)
    expect(count(heard, 'mineArmed')).toBe(1)
    for (let i = 0; i < 60; i++) frame(one)
    expect(count(heard, 'mineArmed')).toBe(1)
    expect(count(heard, 'blasted')).toBe(0)
  })
}

test('R1: on flat ground a mine falls the 45.8 to the ground', { tag: '@nodata' }, () => {
  const one = field()
  const mine = lay(one.lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1), MINE)
  // exe: weapons/laid-charge-rest.md § Born with its box in the ground
  expect(mine.y).toBeCloseTo(-BORN_OVER, 9)
  // …0, 10, 30, 60: on the ground in its fourth frame
  expect(settle(one)).toBe(4)
  expect(resting(one).y).toBeCloseTo(0, 9)
})

test('R1: on a slope a mine lies directly below where it was born, and stays', { tag: '@nodata' }, () => {
  // Falling away ahead of the layer, 0.5 down for every unit of z.
  const one = field({ elevation: (_x, z) => -(z - 1000) * 0.5 })
  const mine = lay(one.lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1), MINE)
  const born = { x: mine.x, z: mine.z }
  settle(one)
  const lies = resting(one)
  // exe: 0x437FA5..0x438048 — stilled at the first touch, seated on the ground
  // under it, and off the world's list (0x4A9E50): it does not slide
  expect([lies.x, lies.z]).toEqual([born.x, born.z])
  expect(lies.y).toBeCloseTo((born.z - 1000) * 0.5, 6)
  const at = { x: lies.x, y: lies.y, z: lies.z }
  for (let i = 0; i < 50; i++) frame(one)
  expect({ x: lies.x, y: lies.y, z: lies.z }).toEqual(at)
})

test('R1: laying a mine parks no shot, holds nobody and is no TNT for the camera', { tag: '@nodata' }, () => {
  const one = field()
  const layer = pigAt({ x: 1000, y: -400, z: 1000 }, 1)
  lay(one.lobs, layer, MINE)
  // exe: weapons/airburst.md's and mines/laying.md's 0x47B2C8..0x47B3AC — the
  // arm of 35 and 36 never writes `[pig+0x16C]`, as TNT's does (0x47B41D)
  expect(one.lobs.laid(layer.id)).toBeNull()
  expect(one.lobs.parked(layer.id)).toBe(false)
  expect(one.lobs.thrown()).toBe(0)
  expect(one.lobs.head()).toBeNull()
})

test('R1: a mine out of a hand trails no smoke, where the MINE SHELL\'s own children do', { tag: '@nodata' }, () => {
  const { lobs } = field()
  const mine = lay(lobs, pigAt({ x: 1000, y: -400, z: 1000 }, 1), MINE)
  // exe: weapons/fire/constructor-other-switch.md § The update's once-only
  // effect map — kinds 38 and 39 take the exit (0x436D68), and the lay arm
  // hangs nothing (0x47B2C8..0x47B3AC); 0x14 is the shell's destructor's work
  // (0x434A99, 0x434BBD)
  expect(lobCarrier(mine).trail).toBeNull()
  const child = lobs.drop(MINE_LAYER, { x: 0, y: -4000, z: 0 }, 0, 0, 0)
  if (child === null) throw new Error('the mine shell\'s child has no row')
  expect(lobCarrier(child).trail).not.toBeNull()
})

test('R1: dropped onto a buried mine\'s tile it sets that one off, and lies there', { tag: '@nodata' }, () => {
  const one = field({ type: (x, z) => (x === 1024 && z === 1024 ? TILE_MINE : 0) })
  const layer = pigAt({ x: 1200, y: 0, z: 1000 }, 1)
  const mine = lay(one.lobs, layer, MINE)
  expect(one.mines.buried(mine.x, mine.z)).toBe(true)
  settle(one)
  // exe: 0x437A6E — the landscape handler's first arm asks nothing of the kind
  expect(one.mines.buried(mine.x, mine.z)).toBe(false)
  expect(count(one.heard, 'mineTripped')).toBe(1)
  expect(resting(one).y).toBeCloseTo(0, 9)
})

for (const skill of [MINE, AP_MINE]) {
  test(`R2: ${skill} dropped onto a pig rests on top of it, and stays there when the pig goes`, { tag: '@nodata' }, () => {
    const one = field()
    const layer = pigAt({ x: 1000, y: -600, z: 1000 }, 1)
    const below = laidBirth(layer, 38)
    const under = pigAt({ x: below.x, y: 0, z: below.z }, 2)
    one.pigs.push(layer, under)
    lay(one.lobs, layer, skill)
    settle(one)
    const lies = resting(one)
    // exe: 0x4384DF — stilled where it touched, no height taken: its underside
    // within one step of the top of the pig's box
    expect(lies.y).toBeLessThan(-PIG_TOP + LOB_STEP)
    expect(lies.y).toBeGreaterThan(-PIG_TOP - LOB_STEP)
    expect([lies.x, lies.z]).toEqual([below.x, below.z])
    // …and the touch hurts nobody and sets nothing off (0x4384AD..0x4384DF)
    expect(under.health).toBe(75)
    expect(count(one.heard, 'damaged')).toBe(0)
    expect(count(one.heard, 'blasted')).toBe(0)
    // exe: 0x4A9E50 — off the world's list, so nothing moves it: with the pig
    // walked off it hangs where it was stilled
    const at = { x: lies.x, y: lies.y, z: lies.z }
    under.position.x += 3000
    for (let i = 0; i < 50; i++) frame(one)
    expect({ x: lies.x, y: lies.y, z: lies.z }).toEqual(at)
    // …and off the ground by more than 0x20 it cannot plant: it blows at the
    // turn's end (0x436F25..0x436F4D)
    layer.position.x += 3000
    one.mines.bedAll()
    expect(one.mines.buried(at.x, at.z)).toBe(false)
    expect(one.mines.live()).toBe(1)
  })
}

test('R2: dropped onto a crate it rests on top of it, and the crate is told', { tag: '@nodata' }, () => {
  const layer = pigAt({ x: 1000, y: -300, z: 1000 }, 1)
  const below = laidBirth(layer, 38)
  const top = -100
  const { contact: crates, told } = cratesOf([
    crateIn(7, { x: [below.x - 64, below.x + 64], y: [top, 0], z: [below.z - 64, below.z + 64] })
  ])
  const one = field({ crates })
  lay(one.lobs, layer, MINE)
  settle(one)
  const lies = resting(one)
  // exe: 0x4384DF — a crate is a body like any other
  expect(lies.y).toBeLessThan(top)
  expect(lies.y).toBeGreaterThan(top - 2 * LOB_STEP)
  expect(told).toEqual([7])
})

test('R2: dropped onto a prop it rests on top of it', { tag: '@nodata' }, () => {
  const layer = pigAt({ x: 1000, y: -500, z: 1000 }, 1)
  const below = laidBirth(layer, 39)
  const one = field({ boxes: [boxAt(below.x, below.z)] })
  lay(one.lobs, layer, AP_MINE)
  settle(one)
  const lies = resting(one)
  // exe: 0x4384DF — a prop stills it where it touched: 200 up
  expect(lies.y).toBeLessThanOrEqual(-200)
  expect(lies.y).toBeGreaterThan(-200 - 2 * LOB_STEP)
})

for (const skill of [MINE, AP_MINE]) {
  test(`R3: ${skill} dropped into water is doused, sinks and never arms`, { tag: '@nodata' }, () => {
    const one = field({ type: () => TILE_WATER | 4 })
    const mine = lay(one.lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1), skill)
    for (let i = 0; i < 4; i++) frame(one)
    // exe: 0x437C8C → 0x437CCE — slower than 150 a frame: the douse
    expect(mine.doused).toBe(true)
    expect(count(one.heard, 'splashed')).toBe(1)
    expect(count(one.heard, 'doused')).toBe(1)
    // exe: 0x435F8E..0x43600C — 25 frames of sinking, and its update returns
    // before the state machine that would arm it; then a destructor that skips
    // the blast (0x4328C1 → 0x4357F9)
    for (let i = 0; i < 100; i++) frame(one)
    expect(one.lobs.all()).toEqual([])
    expect(one.mines.laid()).toEqual([])
    expect(count(one.heard, 'mineArmed')).toBe(0)
    expect(count(one.heard, 'blasted')).toBe(0)
    one.mines.bedAll()
    expect(one.mines.buried(mine.x, mine.z)).toBe(false)
  })
}

// --- An explosion and a laid mine -----------------------------------------

/** A GRENADE's blast (`weapons/fire/blast-push-projectile.md` § The push, the
 * rows table): kind 24, R 1024, F 2600. */
const GRENADE_BLAST = { effect: LOB_EFFECT_ID, radius: 1024, force: 2600 }
/** …and it lies with its centre 63 up when it bursts (§ Where the blast is
 * centred). Y-down. */
const GRENADE_BURST_UP = 63

/** A units-a-second velocity as the exe's distance a frame. */
const perFrame = (perSecond: number): number => perSecond * FRAME_SECONDS

/** `skill` laid on flat ground by a pig facing `heading`, down and at rest. */
function atRest(skill: number, heading = 0): { one: Field; lies: Laid } {
  const one = field()
  lay(one.lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1, heading), skill)
  settle(one)
  return { one, lies: resting(one) }
}

/** A grenade lying on the ground `away` to the mine's −z side goes off. */
const burstBeside = ({ lobs }: Field, at: Point, away: number): void =>
  lobs.blasted({ ...GRENADE_BLAST, at: { x: at.x, y: -GRENADE_BURST_UP, z: at.z - away } })

for (const [away, across, up, frames, lands] of [
  // exe: weapons/fire/blast-push-projectile.md § A resting AP MINE, TNT or
  // skill 38's charge, the table (blast-push-projectile.py § 7 b), GRENADE on
  // the AP MINE: Δv across and up a frame, the frames of its flight and how
  // far off it comes down
  [256, 69.8, 140.6, 30, 2095],
  [512, 54.1, 108.2, 23, 1243],
  [1024, 21.6, 43.3, 10, 216]
] as const) {
  test(`#396: a GRENADE ${away} from a laid AP MINE throws it ${lands} away, and it is laid there`, { tag: '@nodata' }, () => {
    const { one, lies } = atRest(AP_MINE, 2.5)
    const from = { x: lies.x, y: lies.y, z: lies.z }
    burstBeside(one, from, away)
    expect(one.mines.laid(), 'it is in the air').toEqual([])
    const [thrown] = one.lobs.all()
    expect(Math.abs(perFrame(thrown.vz) - across)).toBeLessThan(0.1)
    expect(Math.abs(perFrame(-thrown.vy) - up)).toBeLessThan(0.1)
    // exe: 0x437FBD — its landing set its turn to none, and the push adds no
    // spin (0x40A3B8): it flies level
    expect(lobPose(thrown)).toEqual({ pitch: 0, yaw: 0 })
    expect(settle(one)).toBe(frames)
    const now = resting(one)
    expect(now.skill).toBe(AP_MINE)
    // …the way its layer faced still its own, for the shells it throws
    // (0x433E45)
    expect(now.heading).toBe(2.5)
    expect(now.y).toBeCloseTo(0, 9)
    expect(now.x).toBeCloseTo(from.x, 6)
    expect(Math.abs(now.z - from.z - lands)).toBeLessThan(lands * 5e-3)
    // exe: weapons/laid-charge-rest.md § After it rests — its state and its
    // timer are not touched: one click, 25 frames from its birth
    for (let i = 0; i < 60; i++) frame(one)
    expect(count(one.heard, 'mineArmed')).toBe(1)
    expect(count(one.heard, 'blasted')).toBe(0)
    // …and it plants where it came down
    one.mines.bedAll()
    expect(one.mines.buried(from.x, from.z)).toBe(false)
    expect(one.mines.buried(now.x, now.z)).toBe(true)
  })
}

test('#396: an AP MINE already armed does not click again when it is thrown', { tag: '@nodata' }, () => {
  const { one, lies } = atRest(AP_MINE)
  for (let i = 0; i < 60; i++) frame(one)
  expect(count(one.heard, 'mineArmed')).toBe(1)
  burstBeside(one, lies, 512)
  settle(one)
  expect(resting(one).arming).toBe(0)
  for (let i = 0; i < 60; i++) frame(one)
  expect(count(one.heard, 'mineArmed')).toBe(1)
})

test('#396: the same blast does not move a laid plain MINE', { tag: '@nodata' }, () => {
  const { one, lies } = atRest(MINE)
  const at = { x: lies.x, y: lies.y, z: lies.z }
  burstBeside(one, at, 256)
  // exe: 0x432307, 0x40A11B — kind 38 carries the bit the sweep skips
  expect(one.lobs.all()).toEqual([])
  frame(one)
  expect(resting(one)).toMatchObject(at)
})

test('an AP MINE a fire-rain droplet meets in the air throws out its four shells', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  const mine = lay(lobs, pigAt({ x: 1000, y: -2000, z: 1000 }, 1), AP_MINE)
  lobs.drop(DROPLET, { x: mine.x, y: mine.y, z: mine.z }, 0, 0, 0)
  lobs.update(FRAME_SECONDS)
  lobs.update(FRAME_SECONDS)
  // exe: 0x43841E → 0x43845C — kind 21 sends it to state 6; its destructor is
  // entry 39 of 0x435A6C, 0x433D1F: four of kind 11, id 399 (0x433E45,
  // 0x433F66), and its row's own blast, F 3900 (0x4C2650)
  expect(heard.filter((one) => one.kind === 'blasted')).toMatchObject([{ force: 3900 }])
  expect(lobs.all().map((one) => lobOf(one.skill)?.id)).toEqual([399, 399, 399, 399])
})

// --- The whole battle -------------------------------------------------------

test('R1: a sapper\'s lay in the battle puts one mine in the air, then on the ground', { tag: '@nodata' }, () => {
  const battle = twoSappers()
  const { engine, able } = battle
  pressFire(battle, MINE)
  let aloft = 0
  for (let i = 0; i < CAP && engine.mines.laid().length === 0; i++) {
    engine.update(STEP_SECONDS)
    if (engine.grenades.live() > 0) aloft++
  }
  // exe: weapons/laid-charge-rest.md — born 45.8 over flat ground, down in its
  // fourth frame: seen in the air for the frames between
  expect(aloft).toBeGreaterThan(0)
  const [mine] = engine.mines.laid()
  const born = laidBirth(able, 38)
  expect(mine.x).toBeCloseTo(born.x, 6)
  expect(mine.z).toBeCloseTo(born.z, 6)
  expect(mine.y).toBeCloseTo(0, 9)
  expect(engine.grenades.live()).toBe(0)
})

test('a mine that comes down after the turn has ended is bedded in that same wait', { tag: '@nodata' }, () => {
  const { engine, game } = twoSappers()
  const before = game.currentPig
  // One still falling as the clock runs out.
  while (game.timeLeft > 3 * STEP_SECONDS) game.tick(STEP_SECONDS)
  for (let i = 0; engine.battle.view().walkAway === null; i++) {
    if (i > CAP) throw new Error('the clock never ran the turn out')
    engine.update(STEP_SECONDS)
  }
  const mine = engine.grenades.drop(MINE, { x: 3000, y: -1500, z: 3000 }, 0, 0, 0)
  expect(mine).not.toBeNull()
  for (let i = 0; i < CAP && game.currentPig === before; i++) engine.update(STEP_SECONDS)
  expect(game.currentPig).not.toBe(before)
  // exe: 0x4952B7 → 0x436E40 — the plant pass runs in mode 13's wait once every
  // projectile is at rest, so what came down in the wait is planted in it
  expect(engine.mines.laid()).toEqual([])
  expect(engine.mines.buried(3000, 3000)).toBe(true)
})

test('a mine come to rest is the same projectile it fell as', { tag: '@nodata' }, () => {
  // exe: 0x437FA5 — a mine coming to rest is stilled, not deleted, and only a
  // deleted projectile lowers the cower box on every pig (0x432822,
  // lib/game/cowerBox.ts): what tells one from another goes through with it.
  const one = field()
  const mine = lay(one.lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1), MINE)
  settle(one)
  expect(resting(one).id).toBe(mine.id)
  expect(fromExeFrames(ARM_FRAMES)).toBeGreaterThan(resting(one).arming)
})
