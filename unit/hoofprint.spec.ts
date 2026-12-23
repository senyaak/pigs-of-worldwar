// PHASE 002 (domain) — the print a hoof leaves: which image, where it lies, and
// which steps leave none. Pure, no Electron; the last block runs a whole
// headless engine on flat ground.
//
// Every number is the exe's, read in `effects/hoof-print.md` in the disasm repo:
// the footstep's two builds (0x475284..0x4752FB, 0x475302..0x475374) and the
// mark's type 3 (0x44BC80).

import { test, expect } from '@playwright/test'

import type { TerrainTile } from '../src/lib/formats/pmg'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { GroundMark } from '../src/lib/game/groundMarks'
import { SQUARE_LIFT } from '../src/lib/game/groundSquare'
import { HOOFPRINT_IMAGES, hoofprintLook, hoofprintOf } from '../src/lib/game/hoofprint'
import type { Stepper } from '../src/lib/game/hoofprint'
import { ANIM } from '../src/lib/game/locomotion'
import { headingOfYaw } from '../src/lib/game/targeting'
import { TerrainQuery } from '../src/lib/game/terrain'
import { buildWaterMask } from '../src/lib/game/watermask'
import type { TerrainArt } from '../src/lib/game/watermask'
import { terrain, terrainBlocks } from './fixture'

const FLAT = terrain(() => 0)

/** A pig with its feet here (Y-down: above the ground is a negative y). */
const pigAt = (id: number, y = 0, yaw = 0): Pig =>
  ({ id, position: { x: 100, y, z: 300 }, heading: headingOfYaw(yaw), body: { footOffset: 160 } }) as unknown as Pig

/** The acting pig running over flat ground, unless a case says otherwise. */
const runner = (over: Partial<Stepper> = {}): Stepper => {
  const pig = pigAt(1)
  return { pig, clip: ANIM.RUN, acting: pig, seat: null, ...over }
}

const printAt = (x: number, z: number, by: Stepper = runner(), query = FLAT, foot = 1): GroundMark | null =>
  hoofprintOf({ foot, at: { x, y: 0, z } }, by, query)

const laid = (mark: GroundMark | null): GroundMark => {
  if (mark === null) throw new Error('the step left no print')
  return mark
}

// ——— R1: what it is and where it lies ———

test('R1 one of nine images by how far the pig faces off the x axis', { tag: '@nodata' }, () => {
  // exe: effects/hoof-print.md § Type 3, 0x44BC92..0x44BCAC — trunc(|cos| · 9),
  // never past 8, over entries 18..26, `pcfx003`..`pcfx011` (measured there).
  expect(HOOFPRINT_IMAGES).toEqual([
    'pcfx003', 'pcfx004', 'pcfx005', 'pcfx006', 'pcfx007', 'pcfx008', 'pcfx009', 'pcfx010', 'pcfx011'
  ])
  // The note's table of the bands, degrees off the x axis: one facing inside
  // each, entry 26's down to 18's.
  const inside = [10, 33, 43, 52, 60, 67, 74, 80, 88]
  const yawAt = (degrees: number): number => Math.round((degrees * 4096) / 360)
  inside.forEach((degrees, i) => {
    const image = HOOFPRINT_IMAGES[8 - i]
    for (const facing of [degrees, 180 - degrees, 180 + degrees, 360 - degrees]) {
      expect(hoofprintLook(yawAt(facing)).image, `facing ${facing}`).toBe(image)
    }
  })
  // …and the axes themselves.
  expect(hoofprintLook(0).image).toBe('pcfx011')
  expect(hoofprintLook(0x400).image).toBe('pcfx003')
})

test('R1 the image is mirrored into the quarter the pig faces', { tag: '@nodata' }, () => {
  // exe: effects/hoof-print.md § Type 3 — u is mirrored for a yaw in 0x401..0xBFF
  // (0x44BCEF..0x44BD02) and v for one below 0x800 (0x44BD0B..0x44BD12).
  const flips = (yaw: number): [boolean, boolean] => {
    const { mirrorU, mirrorV } = hoofprintLook(yaw)
    return [mirrorU, mirrorV]
  }
  expect(flips(0x200)).toEqual([false, true])
  expect(flips(0x600)).toEqual([true, true])
  expect(flips(0xa00)).toEqual([true, false])
  expect(flips(0xe00)).toEqual([false, false])
  // The edges are strict.
  expect(flips(0x400)).toEqual([false, true])
  expect(flips(0x401)).toEqual([true, true])
  expect(flips(0x7ff)).toEqual([true, true])
  expect(flips(0x800)).toEqual([true, false])
  expect(flips(0xbff)).toEqual([true, false])
  expect(flips(0xc00)).toEqual([false, false])
})

test('R1 it lies on the ground at the hoof, 80 across, its image turned as the look says', { tag: '@nodata' }, () => {
  const mark = laid(printAt(200.9, -150.9, runner({ pig: pigAt(1, 0, 0x600) })))
  // exe: the half-side 0x28 (0x4752DD), the point in whole units (0x441077), the
  // life 0x3E8 (0x4752D8) and the top alpha 0x80 (0x44B333).
  expect(mark).toMatchObject({ life: 1000, top: 0x80 })
  expect(mark.laid).toMatchObject({ x: 200, z: -150, r: 40 })
  const [piece] = mark.laid.pieces
  expect(mark.laid.pieces).toHaveLength(1)
  // Facing (−x, +z): both mirrored, so the image's far corner is at (−x, −z)
  // (0x44BEF4..0x44BF37, 0x44BF8B..0x44BFC3).
  expect(piece[0]).toEqual({ x: 160, y: -SQUARE_LIFT, z: -190, u: 1, v: 1 })
  expect(piece[2]).toEqual({ x: 240, y: -SQUARE_LIFT, z: -110, u: 0, v: 0 })
})

test('R1 it folds over a tile\'s edge and tilts with a slope, on the terrain and not a deck', { tag: '@nodata' }, () => {
  // Flat up to x = 1024 and a slope of 100 a tile past it.
  const ridge = terrain((x) => (x > 1024 ? ((x - 1024) / 512) * 100 : 0))
  const mark = laid(printAt(1010, 300, runner(), ridge))
  // exe: effects/hoof-print.md § Type 3 — cut at the 512 line (0x44BD31..0x44BD91),
  // each corner on Map::SampleHeight under it plus 5 (0x44BED3..0x44BEE9). The
  // hoof's own height is not asked for: the constructor takes an x and a z.
  expect(mark.laid.pieces).toHaveLength(2)
  for (const piece of mark.laid.pieces) {
    for (const corner of piece) expect(corner.y).toBeCloseTo(ridge.height(corner.x, corner.z) - SQUARE_LIFT, 6)
  }
  const [near, far] = mark.laid.pieces
  expect(near.every((corner) => corner.y === -SQUARE_LIFT)).toBe(true)
  expect(Math.min(...far.map((corner) => corner.y))).toBeLessThan(-SQUARE_LIFT)
  // …so a hoof on a low deck, its pig's feet within 32 of the ground, prints the
  // ground beneath it.
  const deck = 20
  const onDeck = pigAt(1, -deck)
  const under = laid(hoofprintOf({ foot: 1, at: { x: 100, y: -deck, z: 300 } }, runner({ pig: onDeck, acting: onDeck }), FLAT))
  for (const piece of under.laid.pieces) for (const corner of piece) expect(corner.y).toBe(-SQUARE_LIFT)
})

// ——— R3: the steps that leave none ———

test('R3 a swim and the whole body\'s step leave none; every other clip does', { tag: '@nodata' }, () => {
  // exe: effects/hoof-print.md § Where the footstep makes one — 0x470160 answers
  // for clips 5, 6 and 0x4A alone (0x470171..0x470187, asked at 0x4752A5 and
  // 0x475323); foot 0, a landing's and a scuff's, has no build (0x4751DA..0x47527A).
  for (const clip of [5, 6, 0x4a]) expect(printAt(100, 300, runner({ clip })), `clip ${clip}`).toBeNull()
  for (const clip of [ANIM.RUN, ANIM.TURN, ANIM.SCRAMBLE, 19, 28, 55, 77]) {
    expect(printAt(100, 300, runner({ clip })), `clip ${clip}`).not.toBeNull()
  }
  expect(printAt(100, 300, runner(), FLAT, 0)).toBeNull()
  expect(printAt(100, 300, runner(), FLAT, 2)).not.toBeNull()
})

const art = (colours: number[], texels = [0, 0, 0, 0]): TerrainArt => ({
  width: 2,
  height: 2,
  rgba: new Uint8Array(2 * 2 * 4),
  palette: Uint16Array.from(colours),
  indices: Uint8Array.from(texels)
})
/** Texture 0 is dry, 1 all water, 2 water on its low-x half. */
const ART = [art([0x1234]), art([0x9234]), art([0x9234, 0x1234], [0, 1, 0, 1])]

const painted = (tile: Partial<TerrainTile>): TerrainQuery => {
  const blocks = terrainBlocks(
    () => 0,
    () => tile
  )
  return new TerrainQuery(blocks, buildWaterMask(blocks, ART))
}

test('R3 the water is the art\'s under the hoof, whatever the tile is', { tag: '@nodata' }, () => {
  // exe: effects/hoof-print.md § Type 3, 0x44BCB9 — `afIsPointWatery` alone, with
  // neither the tile's water bit nor its type in front of it (water/mask.md).
  expect(printAt(100, 300, runner(), painted({ type: 0x24, texture: 1 })), 'open water').toBeNull()
  // TRENCH's shore: water art on a tile with no water bit. A pig walks there.
  expect(printAt(100, 300, runner(), painted({ type: 4, texture: 1 })), 'water art, no bit').toBeNull()
  expect(painted({ type: 4, texture: 1 }).isWater(100, 300), 'which is not swum').toBe(false)
  // A water tile's painted bank is dry ground, and takes a print.
  const shore = painted({ type: 0x24, texture: 2 })
  expect(printAt(100, 300, runner(), shore), 'the wet half').toBeNull()
  expect(printAt(400, 300, runner(), shore), 'the bank').not.toBeNull()
  // Nothing asks the type: stone (3) takes one, where it throws no puff.
  expect(printAt(100, 300, runner(), painted({ type: 3, texture: 0 })), 'stone').not.toBeNull()
})

test('R3 none while the pig whose turn it is has its feet up, whoever stepped', { tag: '@nodata' }, () => {
  // exe: effects/hoof-print.md § Type 3, 0x44BCD9 — the flag `[+0x382]` of the
  // turn's pig, 1 while its feet are less than 32 over the ground
  // (movement/walls.md, 0x479B9F..0x479BAC).
  const low = pigAt(1, -31)
  const high = pigAt(1, -32)
  const other = pigAt(2)
  expect(printAt(100, 300, runner({ pig: low, acting: low }))).not.toBeNull()
  expect(printAt(100, 300, runner({ pig: high, acting: high }))).toBeNull()
  // The exe's defect, built as it is: the mark is not told who stepped. Another
  // pig's step on the ground is refused while the acting one is in the air…
  expect(printAt(100, 300, runner({ pig: other, acting: high }))).toBeNull()
  // …and another pig's in the air is taken while the acting one stands.
  expect(printAt(100, 300, runner({ pig: pigAt(2, -400), acting: low }))).not.toBeNull()
  // Inside, the acting pig's body is the mount's (damage/dying-inside.md § Where
  // the body is: the feet are down while the seat is less than 192 over the
  // ground): a tank's, 96 up, lets the others print, a tower's does not.
  const seated = (up: number): Stepper => runner({ pig: other, acting: low, seat: { x: 0, y: -up, z: 0 } })
  expect(printAt(100, 300, seated(96)), 'a tank').not.toBeNull()
  expect(printAt(100, 300, seated(160 + 32)), 'a tower').toBeNull()
})

// ——— the engine: a walk leaves a trail, and the turn's change keeps it ———

/** The run's own length (exe: anim/key-events.js, clip 0: 17 frames). */
const RUN_FRAMES = 17

const field = (): { game: Game; engine: Engine; heard: BattleEvent[]; step: (seconds: number) => void } => {
  const spot = (x: number, z: number) => ({ x, z, body: NO_BODY, pigClass: 0, record: 0 })
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [spot(0, 0), spot(3072, 0), spot(4096, 4096), spot(6144, 4096)]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => void heard.push(event))
  const clips = Array.from({ length: 128 }, () => ({
    frameCount: RUN_FRAMES,
    rotations: new Float32Array(RUN_FRAMES * 15 * 3)
  }))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(() => 0), terrainArt: [], objects: [], clips, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: FLAT
  })
  return {
    game,
    engine,
    heard,
    step: (seconds) => {
      for (let at = 0; at < Math.round(seconds / STEP_SECONDS); at++) engine.update(STEP_SECONDS)
    }
  }
}

/** The steps of this pig that a hoof made. */
const hooves = (heard: BattleEvent[], pig: Pig): Extract<BattleEvent, { kind: 'stepped' }>[] =>
  heard.filter(
    (one): one is Extract<BattleEvent, { kind: 'stepped' }> => one.kind === 'stepped' && one.pig === pig.id && one.foot !== 0
  )

test('R1 R2 a walk leaves a print at every hoof, and ten seconds later there is none', { tag: '@nodata' }, () => {
  const { game, engine, heard, step } = field()
  const walker = game.currentPig
  engine.battle.setIntent(1, 0, true)
  step(3)
  engine.battle.setIntent(0, 0, false)
  step(0.5)
  const steps = hooves(heard, walker)
  // exe: effects/hoof-print.md § What the player sees — two a stride of clip 0.
  expect(steps.length).toBeGreaterThanOrEqual(6)
  const down = engine.snapshot().groundMarks
  const spots = down.map(({ laid }) => `${laid.x},${laid.z}`)
  for (const { at } of steps) expect(spots).toContain(`${Math.trunc(at.x)},${Math.trunc(at.z)}`)
  // …and each lies the way the walker faces, z: entry 18.
  expect(new Set(down.map((one) => one.image))).toEqual(new Set([HOOFPRINT_IMAGES[0]]))
  step(10)
  const after = engine.snapshot().groundMarks.map(({ laid }) => `${laid.x},${laid.z}`)
  for (const spot of spots) expect(after).not.toContain(spot)
})

test('R2 the turn\'s change restarts the clock a print lives by', { tag: '@nodata' }, () => {
  const { game, engine, heard, step } = field()
  const walker = game.currentPig
  step(20)
  engine.battle.setIntent(1, 0, true)
  step(1)
  engine.battle.setIntent(0, 0, false)
  step(0.5)
  const steps = hooves(heard, walker)
  expect(steps.length).toBeGreaterThan(0)
  const { at } = steps[steps.length - 1]
  const print = engine
    .snapshot()
    .groundMarks.find(({ laid }) => laid.x === Math.trunc(at.x) && laid.z === Math.trunc(at.z))
  if (print === undefined) throw new Error('the last step left no print')
  // That one print and not the spot: an idle the walker rolls as it stands there sets
  // a hoof down on it again.
  const lies = (): boolean => engine.snapshot().groundMarks.some(({ id }) => id === print.id)
  // The turn runs out at once, some 21 s of battle clock after it began.
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  const turned = (): boolean => heard.some((one) => one.kind === 'nextTurn')
  for (let at = 0; at < 9 / STEP_SECONDS && !turned(); at++) step(STEP_SECONDS)
  expect(turned(), 'the turn never changed within the print\'s ten seconds').toBe(true)
  // exe: effects/hoof-print.md § A print outlives its turn, 0x48F4E5 against
  // 0x44B2F2 and 0x44B440 — born at about 21 s, it is still down 30 s into the
  // next turn and gone a little after.
  step(29)
  expect(lies()).toBe(true)
  step(3.5)
  expect(lies()).toBe(false)
})
