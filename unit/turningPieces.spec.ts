// PHASE 002 (domain) — THE MACHINES THAT TURN: a windmill's sails, a pump's arm and a
// radar dish turn every frame of the battle, their boxes with them, until they are
// woken or broken. Pure, and once in the whole headless engine.
//
// `[exe]` `movement/turned-bodies.md` § A placed prop, in the disasm repo, every number
// cited beside its assertion. lib/game/turningPieces.ts. What is drawn is
// e2e/002/turning-pieces.spec.ts.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { catches } from '../src/lib/game/blastCatch'
import { hidden, sightWorld } from '../src/lib/game/blastSight'
import { NO_BODY } from '../src/lib/game/body'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { setDownGround } from '../src/lib/game/hullSetDown'
import { cellsOf } from '../src/lib/game/mapCells'
import { ObstacleField } from '../src/lib/game/obstacles'
import { PieceHit, takeDamage } from '../src/lib/game/pieceDamage'
import type { Point } from '../src/lib/game/pose'
import { turn } from '../src/lib/game/quaternion'
import { targetsOf } from '../src/lib/game/targets'
import { createTurningPieces } from '../src/lib/game/turningPieces'
import { createWokenPieces } from '../src/lib/game/wokenPieces'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'

/** How high over flat ground at 0 the hub is: every end of a sail clears it. */
const HUB = 1400

/** ROAD's two sails and FINAL's arm, TWIN's dish: their models and their boxes, out
 * of the maps (`movement/turned-bodies.py`). */
const SAIL: Partial<MapObject> = { name: 'WIN_SH', box: { x: 64, y: 256, z: 2048 } }
const ARM: Partial<MapObject> = { name: 'SW2ARM', box: { x: 128, y: 320, z: 1408 } }
const DISH: Partial<MapObject> = { name: 'RADAR', box: { x: 64, y: 128, z: 256 } }

/** A record hung at the hub over (0, 0), turned by nothing: a record's yaw is a quarter
 * ahead (lib/game/recordTurn.ts). */
const record = (id: number, more: Partial<MapObject>): MapObject => ({
  id,
  name: 'WIN_SH',
  type: 0,
  x: 0,
  y: HUB,
  z: 0,
  yaw: Math.PI / 2,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: 64, y: 256, z: 2048 },
  // Placed, and in games of one to four players.
  flags: 0x3f,
  contents: null,
  // 0xFF: the table's health (0x4A6179).
  fields: new Int16Array(31).fill(0xff, 12, 13),
  ...more
})

/** Every frame of the exe's is one call, so a turn is read off whole. What is shown
 * runs from the last frame but one to the last, so one frame is run ahead: `frames(n)`
 * is what is shown n frames on. */
const field = (objects: MapObject[], rolls: number[] = []) => {
  const targets = targetsOf(objects)
  const obstacles = new ObstacleField(objects)
  const turning = createTurningPieces({ targets, objects, obstacles, rand: () => rolls.shift() ?? 0 })
  const frames = (n: number): void => {
    for (let i = 0; i < n; i++) turning.update(FRAME_SECONDS)
  }
  frames(1)
  const drawn = (id = 1) => {
    const one = turning.drawn().find((piece) => piece.id === id)
    if (one === undefined) throw new Error(`the piece ${id} is not turning`)
    return one
  }
  const target = (id = 1) => {
    const one = targets.find((piece) => piece.id === id)
    if (one === undefined) throw new Error(`no target ${id}`)
    return one
  }
  return { targets, obstacles, turning, frames, drawn, target }
}

/** Where a point of the piece's own frame has gone, from its centre. */
const carried = (one: ReturnType<ReturnType<typeof field>['drawn']>, own: Point): Point => turn(one.turn, own)

/** How far its +z end has been lifted, in 4096ths of a circle: y counts down. */
const lifted = (one: Parameters<typeof carried>[0]): number => {
  const end = carried(one, { x: 0, y: 0, z: 1 })
  return (Math.atan2(-end.y, end.z) / (2 * Math.PI)) * 4096
}

const near = (at: Point, x: number, y: number, z: number): void => {
  expect(at.x).toBeCloseTo(x, 9)
  expect(at.y).toBeCloseTo(y, 9)
  expect(at.z).toBeCloseTo(z, 9)
}

test.describe('R1: a sail goes round its own level axis', () => {
  // exe: movement/turned-bodies.md, 0x48D1E6 — 0x10 a frame for the big windmill's two.
  // exe: 0x48D1DA — 0x60 for the small one's.
  for (const [name, rate] of [['WIN_SH', 0x10], ['WIN_SV', 0x10], ['WIND2H', 0x60], ['WIND2V', 0x60]] as const) {
    test(`${name} turns ${rate} a frame, its +z end up first`, { tag: '@nodata' }, () => {
      const one = field([record(1, { name })])
      expect(lifted(one.drawn())).toBeCloseTo(0, 9)
      one.frames(1)
      // exe: 0x48E4E3..0x48E50A — Ry(yaw)·Rx(−turn), y up: +z goes toward up.
      expect(lifted(one.drawn())).toBeCloseTo(rate, 6)
      one.frames(9)
      expect(lifted(one.drawn())).toBeCloseTo(10 * rate, 6)
      // Its own x, the axle, does not move, and neither does its hub.
      near(carried(one.drawn(), { x: 1, y: 0, z: 0 }), 1, 0, 0)
      near(one.drawn(), 0, -HUB, 0)
    })
  }

  test('it goes all the way round and on', { tag: '@nodata' }, () => {
    const one = field([record(1, SAIL)])
    // 4096 / 16 = 256 frames a round (0x48E4D1..0x48E4DD).
    one.frames(256)
    expect(lifted(one.drawn())).toBeCloseTo(0, 6)
    one.frames(1)
    expect(lifted(one.drawn())).toBeCloseTo(0x10, 6)
  })

  test('the axle is the record\'s own, level at any yaw', { tag: '@nodata' }, () => {
    const yaw = (2544 / 4096) * 2 * Math.PI
    const one = field([record(1, { name: 'WIND2V', yaw })])
    one.frames(7)
    // exe: 0x48E4F7..0x48E500 — the turn is about x inside the yaw less a quarter.
    near(carried(one.drawn(), { x: 1, y: 0, z: 0 }), Math.cos(yaw - Math.PI / 2), 0, -Math.sin(yaw - Math.PI / 2))
  })

  test('between two frames it is drawn between them', { tag: '@nodata' }, () => {
    const one = field([record(1, SAIL)])
    one.turning.update(FRAME_SECONDS / 2)
    expect(lifted(one.drawn())).toBeCloseTo(0x08, 6)
  })
})

test.describe('R1: a pump\'s arm rocks about the same axis', () => {
  test('faster by 4 a frame, stopped dead at 0x180, and back', { tag: '@nodata' }, () => {
    // exe: 0x48D1C7..0x48D1D2 — it sets off at 2 + (rand & 3); 0x48E233, 0x48E23F — the
    // turn takes the rate, then the rate takes 4; 0x48E26F..0x48E294 — past 0x180 it is
    // put at 0x180 and sent back at −2 − (rand & 3).
    const one = field([record(1, ARM)], [4, 1])
    const seen: number[] = []
    for (let i = 0; i < 18; i++) {
      one.frames(1)
      seen.push(Math.round(lifted(one.drawn())))
    }
    expect(seen).toEqual([2, 8, 18, 32, 50, 72, 98, 128, 162, 200, 242, 288, 338, 384, 381, 374, 363, 348])
  })

  test('never more than 0x40 a frame nor past 0x180 either way', { tag: '@nodata' }, () => {
    const one = field([record(1, ARM)])
    const seen = [0]
    for (let i = 0; i < 400; i++) {
      one.frames(1)
      seen.push(lifted(one.drawn()))
    }
    // exe: 0x48E242..0x48E256, 0x48E26F, 0x48E323.
    expect(Math.max(...seen)).toBeCloseTo(0x180, 6)
    expect(Math.min(...seen)).toBeCloseTo(-0x180, 6)
    const steps = seen.slice(1).map((at, i) => Math.abs(at - seen[i]))
    expect(Math.max(...steps)).toBeCloseTo(0x40, 6)
  })
})

test('R2: the dish turns 0x80 a frame about the vertical', { tag: '@nodata' }, () => {
  const one = field([record(1, DISH)])
  one.frames(1)
  // exe: 0x48D1AF, 0x48DC86..0x48DCC8 — the yaw takes 0x80, and an ordinary prop's own
  // turn is made of it: +x at (cos, −sin) in (x, z).
  const angle = (0x80 / 4096) * 2 * Math.PI
  near(carried(one.drawn(), { x: 1, y: 0, z: 0 }), Math.cos(angle), 0, -Math.sin(angle))
  near(carried(one.drawn(), { x: 0, y: 1, z: 0 }), 0, 1, 0)
  // 32 frames a round.
  one.frames(31)
  near(carried(one.drawn(), { x: 1, y: 0, z: 0 }), 1, 0, 0)
})

test('nothing else on the map turns', { tag: '@nodata' }, () => {
  // exe: 0x48DC4E..0x48DDE9 — the masts, the piston and the pump's body are other arms.
  const still = ['WINDM', 'WIND2', 'SWILL1', 'SWILL2', 'RADAR1', 'PIST', 'TREEG']
  const one = field(still.map((name, i) => record(i + 1, { name })))
  one.frames(3)
  expect(one.turning.drawn()).toEqual([])
  expect(one.obstacles.changes().moved).toEqual([])
})

test.describe('its box turns with it', () => {
  /** A quarter round: 64 frames of 0x10. */
  const QUARTER = 64

  test('a shot meets the sail where it is, not where it was', { tag: '@nodata' }, () => {
    const one = field([record(1, SAIL)])
    const level = { x: 0, y: -HUB, z: 900 }
    const above = { x: 0, y: -HUB - 900, z: 0 }
    expect(one.obstacles.stopper(level.x, level.y, level.z)).toBe(1)
    expect(one.obstacles.stopper(above.x, above.y, above.z)).toBeNull()
    one.frames(QUARTER)
    expect(one.obstacles.stopper(level.x, level.y, level.z)).toBeNull()
    expect(one.obstacles.stopper(above.x, above.y, above.z)).toBe(1)
  })

  test('a pig in the air meets it there, and is not held up past its end', { tag: '@nodata' }, () => {
    const one = field([record(1, SAIL)])
    // Not quite half way up: 30 frames of 0x10, 42 degrees.
    one.frames(30)
    const lift = ((30 * 0x10) / 4096) * 2 * Math.PI
    const out = 1024 * Math.cos(lift)
    const up = 1024 * Math.sin(lift)
    expect(one.obstacles.blocks(0, out - 100, -HUB - up + 100, 0)).toBe(true)
    expect(one.obstacles.blocks(0, 1000, -HUB, 0)).toBe(false)
    // Its upper face ends at the end of the sail: a body 300 past it falls by, and one
    // over it comes down on it.
    expect(one.obstacles.roof(0, out + 300, -HUB - 2000)).toBeNull()
    const top = one.obstacles.roof(0, 400, -HUB - 2000)
    // The face is 128 off the sail's middle line, square to it.
    expect(top?.top).toBeCloseTo(-HUB - 400 * Math.tan(lift) - 128 / Math.cos(lift), 6)
  })

  test('a blast catches the end of a sail half way up, and not where it lay', { tag: '@nodata' }, () => {
    const one = field([record(1, SAIL)])
    const reach = (at: Point): boolean => {
      const { box } = one.target()
      if (box === null) throw new Error('the sail has no box')
      return catches({ at, radius: 200 }, { box })
    }
    const lay = { x: 0, y: -HUB, z: 1000 }
    const end = { x: 0, y: -HUB - 700, z: 700 }
    expect(reach(lay)).toBe(true)
    expect(reach(end)).toBe(false)
    one.frames(QUARTER / 2)
    expect(reach(lay)).toBe(false)
    expect(reach(end)).toBe(true)
  })

  test('a small blast on the end of a leaning sail catches it too', { tag: '@nodata' }, () => {
    const one = field([record(1, SAIL)])
    one.frames(30)
    const lift = ((30 * 0x10) / 4096) * 2 * Math.PI
    const { box } = one.target()
    if (box === null) throw new Error('the sail has no box')
    // On its middle line, 24 short of the end: the box in the exe's space, heights
    // doubled (docs/facts/space-and-scale.md), is still the box of this sail.
    const at = { x: 0, y: -HUB - 1000 * Math.sin(lift), z: 1000 * Math.cos(lift) }
    expect(catches({ at, radius: 64 }, { box })).toBe(true)
    // exe: movement/collision-box.md — its three faces are square to one another.
    const [a, b, c] = box.axes
    for (const [one, other] of [[a, b], [b, c], [c, a]]) {
      expect(one.x * other.x + one.y * other.y + one.z * other.z).toBeCloseTo(0, 9)
    }
  })

  test('a blast\'s line is cut where the arm is now', { tag: '@nodata' }, () => {
    const query = terrain(() => 0)
    const objects = [record(1, ARM)]
    const one = field(objects)
    const world = sightWorld(query, one.obstacles, objects, () => [])
    // Across the arm's end, level with the hub: 600 along it.
    const blast = { at: { x: -300, y: -HUB + 64, z: 600 }, effect: 1, radius: 900 }
    const behind = { x: 300, y: -HUB + 32, z: 600 }
    expect(hidden(blast, behind, world)).toBe(true)
    // At the top of its rock the end is 333 higher (0x48E26F, 0x180).
    one.frames(14)
    expect(lifted(one.drawn())).toBeCloseTo(0x180, 6)
    expect(hidden(blast, behind, world)).toBe(false)
  })
})

test.describe('R3: a piece woken stops turning', () => {
  test('its body wakes turned as it was, and it turns no more', { tag: '@nodata' }, () => {
    const objects = [record(1, SAIL)]
    const one = field(objects)
    const query = terrain(() => 0)
    const woken = createWokenPieces(
      {
        targets: one.targets,
        objects,
        obstacles: one.obstacles,
        turned: one.turning.poseOf,
        ground: {
          height: setDownGround(cellsOf(query)),
          normal: (x, z) => query.normal(x, z),
          tileType: (x, z) => query.tileType(x, z)
        },
        crates: () => [],
        vehicles: () => new Set(),
        buildings: () => new Set()
      },
      () => {}
    )
    one.frames(20)
    const was = one.drawn()
    // exe: 0x48DC39..0x48DC48 — the arms run only while `[obj+0x89]` is 1; the wake
    // clears it (0x4A97EC) and leaves the 3×3 as it stands.
    const body = woken.wake(1)
    expect(body?.turn).toEqual(was.turn)
    one.frames(5)
    expect(one.turning.drawn()).toEqual([])
    expect(body?.turn).toEqual(was.turn)
  })

  test('a hit that does not break it does not stop it; a broken one is gone', { tag: '@nodata' }, () => {
    const one = field([record(1, SAIL)])
    // exe: 0x48DBAE — these kinds get no heal-back, whose arm is TakeDamage's one store
    // to `[obj+0x89]` (0x48DBE7).
    expect(takeDamage(one.target(), 60)).not.toBe(PieceHit.Broke)
    one.frames(2)
    expect(lifted(one.drawn())).toBeCloseTo(0x20, 6)
    one.targets.splice(0, 1)
    one.frames(1)
    expect(one.turning.drawn()).toEqual([])
  })
})

test.describe('in the whole battle', () => {
  const battle = (): Engine => {
    const flat = (): number => 0
    return createEngine({
      world: {
        game: new Game({
          players: [
            { name: 'OURS', pigNames: ['ABLE'] },
            { name: 'THEIRS', pigNames: ['CHARLIE'] }
          ],
          spawns: [
            { x: 4096, z: 4096, body: NO_BODY },
            { x: -4096, z: -4096, body: NO_BODY }
          ]
        }),
        blocks: terrainBlocks(flat),
        terrainArt: [],
        objects: [record(1, SAIL), record(2, { ...ARM, x: 3000 }), record(3, { ...DISH, x: -3000 })],
        clips: [],
        skeleton: [],
        map: 'SPEC',
        parachutes: false
      },
      bus: createBus(),
      onChanged: () => {},
      query: terrain(flat)
    })
  }

  test('they turn on the battle\'s clock, 25 frames a second', { tag: '@nodata' }, () => {
    const engine = battle()
    // exe: scale/frame-rate.md, 0x48F02B — 40 ms a frame. 61 of the engine's steps are
    // past the 25th frame, and the picture is up to a frame behind it.
    engine.advance(61)
    const [sail] = engine.snapshot().turning
    expect(sail.id).toBe(1)
    expect(lifted(sail)).toBeGreaterThan(24 * 0x10)
    expect(lifted(sail)).toBeLessThan(25 * 0x10)
  })

  test('two machines on one seed have them turned alike, however their screens run', { tag: '@nodata' }, () => {
    const [one, other] = [battle(), battle()]
    one.advance(600)
    let steps = 0
    const uneven = [1 / 144, 1 / 30, 1 / 61, 1 / 90]
    for (let i = 0; steps < 600; i++) steps += other.update(uneven[i % uneven.length])
    other.advance(0)
    one.advance(steps - 600)
    expect(other.snapshot().turning).toHaveLength(3)
    expect(other.snapshot().turning).toEqual(one.snapshot().turning)
  })
})
