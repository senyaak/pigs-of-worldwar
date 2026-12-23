// PHASE 002 (domain) — THE SCORCH A PROJECTILE LEAVES: how big, where, which ends leave
// none, how long it lies, and the exe's two defects in it. Pure, no Electron.
//
// Every number is the exe's, read in `effects/blast-scorch.md` in the disasm repo:
// the tail of `Projectile::Detonate` that lays it (0x4358E5..0x435A4E), its builder
// (0x44C070) and the ground mark's own life (0x44B440).

import { test, expect } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { AIRSHIP_BOMB, BOMBLET, DROPLET, FIRE_BOMB, SUB_SHELL, lobOf } from '../src/lib/game/grenade'
import type { GroundMark } from '../src/lib/game/groundMarks'
import { createLobs } from '../src/lib/game/lobs'
import { ObstacleField, NO_OBSTACLES } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { scorchOf } from '../src/lib/game/scorch'
import { TerrainQuery } from '../src/lib/game/terrain'
import { MineKind, blow } from '../src/lib/game/trippedMine'
import { buildWaterMask } from '../src/lib/game/watermask'
import type { TerrainArt } from '../src/lib/game/watermask'
import { terrain, terrainBlocks } from './fixture'

type Detonated = Extract<BattleEvent, { kind: 'detonated' }>

const FLAT = terrain(() => 0)
/** Points of damage as the rows carry them (`weapons/missiles/rows.md`). */
const POINT = 128
/** A grenade's kind and its thirty points (row 24, `weapons/missiles/rows.md`). */
const GRENADE = { projectile: 24, damage: 30 * POINT }

const scorchAt = (at: Point, query = FLAT, by: Pick<Detonated, 'projectile' | 'damage'> = GRENADE): GroundMark | null =>
  scorchOf({ at, ...by }, query)

const left = (mark: GroundMark | null): GroundMark => {
  if (mark === null) throw new Error('it left no scorch')
  return mark
}

const cornersOf = (mark: GroundMark): GroundMark['laid']['pieces'][number][number][] => mark.laid.pieces.flat()
/** Where the drawn part of it ends, along each axis. */
const extent = (mark: GroundMark): { x: [number, number]; z: [number, number] } => {
  const xs = cornersOf(mark).map((corner) => corner.x)
  const zs = cornersOf(mark).map((corner) => corner.z)
  return { x: [Math.min(...xs), Math.max(...xs)], z: [Math.min(...zs), Math.max(...zs)] }
}

// ——— R1: how big, and where ———

test('R1 twenty across for each whole point of damage, held to 64..3584', { tag: '@nodata' }, () => {
  const side = (damage: number): number => 2 * left(scorchAt({ x: 0, y: 0, z: 0 }, FLAT, { projectile: 24, damage })).laid.r
  // exe: effects/blast-scorch.md § Where Detonate makes one, 0x435A16..0x435A31 —
  // (row +0x0C >> 7) · 20, the shift dropping a part of a point.
  expect(side(30 * POINT)).toBe(600)
  expect(side(30 * POINT + 127)).toBe(600)
  expect(side(100 * POINT)).toBe(2000)
  // exe: § The builder, 0x44C0B0..0x44C0C8 — clamped to 0x40..0xE00.
  expect(side(0)).toBe(64)
  expect(side(3 * POINT)).toBe(64)
  expect(side(4 * POINT)).toBe(80)
  expect(side(179 * POINT)).toBe(3580)
  expect(side(200 * POINT)).toBe(3584)
})

test('R1 centred under where it ended, 15 over the ground, whatever its height within 512', { tag: '@nodata' }, () => {
  // exe: § The builder, 0x44C0CF — x0 = x − side/2; 0x44C260..0x44C273, each corner
  // on Map::SampleHeight plus 0xF, over the print's and the shadow's 5.
  const mark = left(scorchAt({ x: 1000, y: -400, z: -700 }))
  expect(mark.laid).toMatchObject({ x: 1000, z: -700, r: 300 })
  expect(extent(mark)).toEqual({ x: [700, 1300], z: [-1000, -400] })
  for (const corner of cornersOf(mark)) expect(corner.y).toBe(-15)
})

/** What each projectile's end leaves, by the note's table (§ Kind by kind). */
const LOBS: [skill: number, side: number][] = [
  [19, 600], [20, 600], [21, 1200], [22, 800], [24, 400], [25, 300], [26, 300], [27, 600], [28, 1000], [29, 800], [30, 600],
  [31, 800], [32, 1000], [33, 800], [37, 1000], [38, 3584], [39, 1200], [40, 500], [41, 300], [42, 400], [43, 2000], [44, 300],
  [47, 800], [48, 800], [49, 300], [BOMBLET, 300], [SUB_SHELL, 400], [AIRSHIP_BOMB, 1000], [DROPLET, 500], [FIRE_BOMB, 1000]
]

test('R1 every thrown, fired, laid and dropped thing says it went off, with its own row\'s damage', { tag: '@nodata' }, () => {
  for (const [skill, side] of LOBS) {
    const heard: BattleEvent[] = []
    const lobs = createLobs(
      {
        pigs: () => [],
        targets: [],
        present: () => true,
        training: false,
        query: FLAT,
        obstacles: NO_OBSTACLES,
        mines: { tread: () => false, laid: () => [] } as never,
        pose: NO_POSE,
        random: () => 0
      },
      (event) => void heard.push(event)
    )
    // Let go 100 up, its fuse running out in its first frame.
    const shot = lobs.drop(skill, { x: 200.7, y: -100, z: 300.2 }, 0, 0, 0)
    if (shot === null) throw new Error(`skill ${skill} has no row`)
    shot.fuse = FRAME_SECONDS / 2
    lobs.update(FRAME_SECONDS)
    const [end] = heard.filter((event): event is Detonated => event.kind === 'detonated')
    expect(end, `skill ${skill} went off and nothing said so`).toBeDefined()
    expect(end.projectile, `skill ${skill}`).toBe(lobOf(skill)?.kind)
    // exe: effects/blast-scorch.md § Kind by kind; a gas canister, a medicine ball and
    // a droplet go through the same tail, with no blast of the grenade's sort.
    const mark = left(scorchOf(end, FLAT))
    expect(2 * mark.laid.r, `skill ${skill}`).toBe(side)
    expect(mark.laid).toMatchObject({ x: 200, z: 300 })
  }
})

test('R1 a mine leaves its own, laid or buried, however it was set off', { tag: '@nodata' }, () => {
  // exe: § Kind by kind — 38, 40 and 41 at 400, 39 at 500.
  const mines: [kind: MineKind, side: number][] = [
    [MineKind.Laid, 400],
    [MineKind.LaidAntiPersonnel, 500],
    [MineKind.Buried, 400],
    [MineKind.BuriedAntiPersonnel, 400]
  ]
  for (const [kind, side] of mines) {
    const heard: BattleEvent[] = []
    blow(
      { x: 256, y: 0, z: 256, kind, heading: 0 },
      { pigs: () => [], targets: [], present: () => true, training: false, drop: () => null },
      (event) => void heard.push(event)
    )
    const [end] = heard.filter((event): event is Detonated => event.kind === 'detonated')
    expect(end, `kind ${kind}`).toMatchObject({ projectile: kind })
    expect(2 * left(scorchOf(end, FLAT)).laid.r, `kind ${kind}`).toBe(side)
  }
})

// ——— R2: the ends that leave none ———

/** Loose one round of this gun straight into the ground, or into water. */
const roundEnds = (skill: number, query = FLAT): BattleEvent[] => {
  const heard: BattleEvent[] = []
  const bullets = createBullets(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query,
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: NO_POSE,
      random: () => 0.5
    },
    (event) => void heard.push(event)
  )
  expect(bullets.release(skill, { x: 300, y: -200, z: 300 }, 0, -1000, undefined)).toBe(true)
  for (let frame = 0; frame < 200 && bullets.live().length > 0; frame++) bullets.update(FRAME_SECONDS)
  expect(bullets.live(), `skill ${skill} never came down`).toHaveLength(0)
  return heard
}

test('R2 a bullet and a tranquilliser dart leave none; a rocket, a flame and a medic\'s dart do', { tag: '@nodata' }, () => {
  // exe: § Where Detonate makes one, 0x435980..0x4359A0 — kinds 12..19, 0x2C and 0x36.
  const sides: [skill: number, side: number | null][] = [
    [6, null], [7, null], [8, null], [9, null], [10, null], [11, null], [12, null], [13, null], [45, null], [18, null],
    // …and by the same tail: the ROCKET's 1000; a flame's 120 and the pillbox's 80,
    // which burst with nothing; 17's 64, whose row deals nothing.
    [15, 1000], [14, 120], [46, 80], [17, 64]
  ]
  for (const [skill, side] of sides) {
    const ends = roundEnds(skill).filter((event): event is Detonated => event.kind === 'detonated')
    expect(ends, `skill ${skill}`).toHaveLength(1)
    const mark = scorchOf(ends[0], FLAT)
    expect(mark === null ? null : 2 * mark.laid.r, `skill ${skill}`).toBe(side)
  }
})

test('R2 none from 512 up, and none 512 under', { tag: '@nodata' }, () => {
  // exe: 0x435943..0x43597A — |ground − height| of 0x200 or more goes past it.
  expect(scorchAt({ x: 0, y: -511, z: 0 })).not.toBeNull()
  expect(scorchAt({ x: 0, y: -512, z: 0 })).toBeNull()
  expect(scorchAt({ x: 0, y: 511, z: 0 })).not.toBeNull()
  expect(scorchAt({ x: 0, y: 512, z: 0 })).toBeNull()
  // It is over the ground under it and not over the sea: an end on a hill marks it.
  const hill = terrain(() => 2000)
  expect(scorchAt({ x: 0, y: -2100, z: 0 }, hill)).not.toBeNull()
  expect(scorchAt({ x: 0, y: 0, z: 0 }, hill)).toBeNull()
})

test('R2 one wet point of the grid takes the whole of it, and the middle is not asked', { tag: '@nodata' }, () => {
  /** Water on the tile whose low corner is here. */
  const pond = (px: number, pz: number, type = TILE_WATER | 4): TerrainQuery =>
    terrain(() => 0, (x, z) => (x === px && z === pz ? { type } : {}))
  // A grenade at (256, 256) reaches -44..556: its points are -44, 0, 512, 556.
  // exe: § The builder, 0x44C28D, 0x44C36A..0x44C376 — IsInWater of every point.
  const at = { x: 256, y: 0, z: 256 }
  expect(scorchAt(at)).not.toBeNull()
  expect(scorchAt(at, pond(512, 512)), 'a corner of it in water').toBeNull()
  expect(scorchAt(at, pond(1024, 0)), 'the next tile but one').not.toBeNull()
  // A puddle of 100 round its middle holds none of those points.
  const puddle = new TerrainQuery(terrainBlocks(() => 0, () => ({ type: TILE_WATER | 4 })), {
    watery: (x, z) => Math.hypot(x - 256, z - 256) < 100
  })
  expect(scorchAt(at, puddle)).not.toBeNull()
  // exe: `IsInWater` (0x4A6FA0) reads the water bit and the art, and no tile type;
  // no shipped map has such a tile (`weapons/fire/water-arm-types.md`).
  expect(scorchAt(at, pond(512, 512, TILE_WATER | 1)), 'a wet tile of another type').toBeNull()
})

test('R2 a round the water puts out leaves none', { tag: '@nodata' }, () => {
  const sea = terrain(() => 0, () => ({ type: TILE_WATER | 4 }))
  // exe: § Where Detonate makes one — the douse's quiet flag (0x4328C1), and it
  // has sunk 800 under the ground there, past the 512 (0x435975).
  for (const skill of [14, 15, 17]) {
    const heard = roundEnds(skill, sea)
    expect(heard.some((event) => event.kind === 'shotLanded' && event.hit === 'water'), `skill ${skill}`).toBe(true)
    expect(heard.some((event) => event.kind === 'detonated'), `skill ${skill}`).toBe(false)
  }
})

// ——— R3: how it looks and how long ———

test('R3 one image, laid once over the square, never turned, 74 of 255 strong', { tag: '@nodata' }, () => {
  const mark = left(scorchAt({ x: 256, y: 0, z: 256 }))
  // exe: § The builder and § The image — entry 16, `pcfx013` (0x44B30C), life 0x7D0
  // (0x435A22) and top alpha 0x4A (0x44B361).
  expect(mark).toMatchObject({ image: 'pcfx013', life: 2000, top: 74 })
  // exe: § The builder, 0x44C2A2..0x44C325 — u along +x and v along +z.
  for (const corner of cornersOf(mark)) {
    expect(corner.u).toBeCloseTo((corner.x + 44) / 600, 9)
    expect(corner.v).toBeCloseTo((corner.z + 44) / 600, 9)
  }
})

test('R3 it is cut at every tile line it crosses and folds there', { tag: '@nodata' }, () => {
  // A ridge along x = 512, 100 a tile up to it and level past it.
  const ridge = terrain((x) => (x < 512 ? (x / 512) * 100 : 100))
  const mark = left(scorchAt({ x: 400, y: -80, z: 256 }, ridge, { projectile: 42, damage: 50 * POINT }))
  // exe: § The builder, 0x44C0EB..0x44C1AF — -100, 0, 512, 900 by -244, 0, 512, 756.
  expect([...new Set(cornersOf(mark).map((corner) => corner.x))]).toEqual([-100, 0, 512, 900])
  expect([...new Set(cornersOf(mark).map((corner) => corner.z))]).toEqual([-244, 0, 512, 756])
  expect(mark.laid.pieces).toHaveLength(9)
  for (const corner of cornersOf(mark)) expect(corner.y).toBeCloseTo(ridge.height(corner.x, corner.z) - 15, 6)
  // One that lies inside one tile is one piece.
  expect(left(scorchAt({ x: 256, y: 0, z: 256 }, FLAT, { projectile: 27, damage: 15 * POINT })).laid.pieces).toHaveLength(1)
})

// ——— R4: SUPER TNT's, the exe's defect ———

const SUPER_TNT = { projectile: 52, damage: 200 * POINT }

test('R4 SUPER TNT\'s stops at its eighth point, a strip of its far sides missing', { tag: '@nodata' }, () => {
  // exe: § The builder, "At most eight points a side", 0x44C122 and 0x44C186: its
  // near edge at 1000 − 1792 = −792, then the seven lines −512..2560, where 2792 is
  // its far edge. It is short by x0 mod 512 = 232, and by 432 along z.
  const mark = left(scorchAt({ x: 1000, y: 0, z: 1200 }, FLAT, SUPER_TNT))
  expect(extent(mark)).toEqual({ x: [-792, 2792 - 232], z: [-592, 2992 - 432] })
  expect(mark.laid.pieces).toHaveLength(49)
  // …and the image is not squeezed into what is left: its far edge is off it.
  expect(Math.max(...cornersOf(mark).map((corner) => corner.u))).toBeCloseTo((3584 - 232) / 3584, 9)
  // Whole only where its near edge lies on a line.
  const whole = left(scorchAt({ x: 1792, y: 0, z: 1792 }, FLAT, SUPER_TNT))
  expect(extent(whole)).toEqual({ x: [0, 3584], z: [0, 3584] })
  // The next one down, the 1000 LBS SHELL's 2000, never needs the eighth.
  for (let x = 0; x < 512; x += 37) {
    expect(extent(left(scorchAt({ x, y: 0, z: 0 }, FLAT, { projectile: 9, damage: 100 * POINT }))).x).toEqual([x - 1000, x + 1000])
  }
})

test('R4 the strip it lacks is not asked about water either', { tag: '@nodata' }, () => {
  // Its last point along x is 2560 and its far edge 2792.
  const far = (from: number): TerrainQuery =>
    new TerrainQuery(terrainBlocks(() => 0, () => ({ type: TILE_WATER | 4 })), { watery: (x) => x > from })
  expect(scorchAt({ x: 1000, y: 0, z: 1200 }, far(2560), SUPER_TNT)).not.toBeNull()
  expect(scorchAt({ x: 1000, y: 0, z: 1200 }, far(2559), SUPER_TNT)).toBeNull()
})

test('R1 past the map\'s end a corner lies at the height the end has', { tag: '@nodata' }, () => {
  // exe: terrain/boundary.md — Map::SampleHeight clamps to ±0x3DFF.
  const rising = terrain((x) => x / 100)
  const mark = left(scorchAt({ x: 15800, y: -158, z: 0 }, rising, SUPER_TNT))
  const past = cornersOf(mark).filter((corner) => corner.x > 0x3dff)
  expect(past.length).toBeGreaterThan(0)
  for (const corner of past) expect(corner.y).toBeCloseTo(rising.height(0x3dff, corner.z) - 15, 6)
})

test('R2 past the map\'s end the bit is the far side\'s and the art the near edge\'s, but the west\'s past the east', { tag: '@nodata' }, () => {
  const art = (palette: number[]): TerrainArt => ({
    width: 1,
    height: 1,
    rgba: new Uint8Array(4),
    palette: Uint16Array.from(palette),
    indices: Uint8Array.from([0])
  })
  /** The 1000 LBS SHELL's, 488 past an end from 512 inside it, with water on the
   * tiles `bit` says and wet art on those `wet` does. */
  const shell = (x: number, z: number, bit: (x: number, z: number) => boolean, wet: (x: number, z: number) => boolean) => {
    const blocks = terrainBlocks(() => 0, (tx, tz) => ({ type: bit(tx, tz) ? TILE_WATER | 4 : 0, texture: wet(tx, tz) ? 0 : 1 }))
    const query = new TerrainQuery(blocks, buildWaterMask(blocks, [art([0x8000]), art([0x7fff])]))
    return scorchAt({ x, y: 0, z }, query, { projectile: 9, damage: 100 * POINT })
  }
  const [low, high] = [-16384, 15872]
  // exe: § Past the map's end — the bit through & 0x3F (0x4A6FC1, 0x4A6FC4); the art
  // by dll 0x10010227..0x1001024D off the table 0x100025F8..0x10002614 fills. Each
  // row: where, the far edge, the edge whose art answers.
  const ends = [
    { name: 'west', at: [-15872, 0], far: (x: number) => x === high, near: (x: number) => x === low },
    { name: 'south', at: [0, -15872], far: (_x: number, z: number) => z === high, near: (_x: number, z: number) => z === low },
    { name: 'north', at: [0, 15872], far: (_x: number, z: number) => z === low, near: (_x: number, z: number) => z === high }
  ] as const
  for (const { name, at, far, near } of ends) {
    const [x, z] = at
    expect(shell(x, z, far, near), `${name}: both`).toBeNull()
    expect(shell(x, z, far, (tx, tz) => !near(tx, tz)), `${name}: the art of the near edge dry`).not.toBeNull()
    expect(shell(x, z, () => false, near), `${name}: no bit`).not.toBeNull()
  }
  // Past the east end both are the west edge's, however the east edge itself is.
  const [west, east] = [(x: number) => x === low, (x: number) => x === high]
  expect(shell(15872, 0, west, west), 'east: the west edge wet, the east dry').toBeNull()
  expect(shell(15872, 0, west, east), 'east: the east edge wet, the west dry').not.toBeNull()
  // …and the art's is one row further south: the points past the end lie at
  // z −1000..1000, the art asked at −1536..0 and the bit at −1024..512.
  const row = (from: number) => (x: number, z: number) => x === low && z === from
  expect(shell(15872, 0, row(-1024), row(-1536)), 'east: the row south').toBeNull()
  expect(shell(15872, 0, row(-1024), row(-1024)), 'east: its own row').not.toBeNull()
  // At the southmost row the table is held to its last tile, the south-east corner's.
  const corner = (cx: number) => (x: number, z: number) => x === cx && z === low
  expect(shell(15872, -15872, corner(low), corner(high)), 'the south-east corner').toBeNull()
  expect(shell(15872, -15872, corner(low), corner(low)), 'and not the south-west one').not.toBeNull()
})

// ——— R3 and R5 in a battle ———

const battle = (): { game: Game; engine: Engine; bus: BattleBus; heard: BattleEvent[]; step: (seconds: number) => void } => {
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
  const clips = Array.from({ length: 128 }, () => ({ frameCount: 17, rotations: new Float32Array(17 * 15 * 3) }))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(() => 0), terrainArt: [], objects: [], clips, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: FLAT
  })
  return {
    game,
    engine,
    bus,
    heard,
    step: (seconds) => {
      for (let at = 0; at < Math.round(seconds / STEP_SECONDS); at++) engine.update(STEP_SECONDS)
    }
  }
}

/** The scorches' alpha bytes, the oldest first. */
const scorches = (engine: Engine): number[] =>
  engine.snapshot().groundMarks.flatMap((one) => (one.image === 'pcfx013' ? [one.alpha] : []))

test('R3 it lies at full strength for 19.26 s, fades over 0.74 s and is gone at 20', { tag: '@nodata' }, () => {
  const { engine, bus, step } = battle()
  bus.emit({ kind: 'detonated', at: { x: 9000, y: -40, z: 9000 }, ...GRENADE })
  // exe: § The draw, 0x44B440 — min(birth + 2000 − clock, 0x4A).
  expect(scorches(engine)).toEqual([74])
  step(19.2)
  expect(scorches(engine)).toEqual([74])
  step(0.3)
  expect(scorches(engine)).toEqual([50])
  step(0.4)
  expect(scorches(engine)).toEqual([10])
  step(0.1)
  expect(scorches(engine)).toEqual([])
})

test('R3 they pile up, each on its own time', { tag: '@nodata' }, () => {
  const { engine, bus, step } = battle()
  // exe: § The draw — no cap, each freed on its own.
  for (let shot = 0; shot < 200; shot++) bus.emit({ kind: 'detonated', at: { x: 9000, y: 0, z: 9000 }, ...GRENADE })
  step(10)
  bus.emit({ kind: 'detonated', at: { x: 9000, y: 0, z: 9000 }, ...GRENADE })
  expect(scorches(engine)).toHaveLength(201)
  step(10)
  expect(scorches(engine)).toEqual([74])
})

test('R5 one made in a turn\'s last twenty seconds lasts into the next at full strength', { tag: '@nodata' }, () => {
  const { game, engine, bus, heard, step } = battle()
  step(30)
  bus.emit({ kind: 'detonated', at: { x: 9000, y: 0, z: 9000 }, ...GRENADE })
  expect(scorches(engine)).toEqual([74])
  // The turn runs out at once, some 30 s of battle clock after it began.
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  const turned = (): boolean => heard.some((one) => one.kind === 'nextTurn')
  for (let at = 0; at < 19 / STEP_SECONDS && !turned(); at++) step(STEP_SECONDS)
  expect(turned(), 'the turn never changed within the scorch\'s twenty seconds').toBe(true)
  // exe: § The draw — born at 30 s (0x44B2F2), the clock back at 0 (0x48F4E5), its
  // life left is 30 + 20 − clock (0x44B440): up 49 s into the next turn, gone at 50.
  step(49)
  expect(scorches(engine)).toEqual([74])
  step(1.1)
  expect(scorches(engine)).toEqual([])
})
