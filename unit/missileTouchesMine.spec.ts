// PHASE 002 (domain) — 16 GUIDED MISSILE and 34 HOMING MISSILE touch a LAID
// mine. Pure, no Electron, no installation.
//
// `[exe]` `weapons/projectile-contacts.md` § Meeting another projectile (the
// disasm repo): a laid mine is a projectile, and the step pairs any two
// bodies without bit 0 — the one awake, the other filed on the grid near it,
// awake or not, with no test of type, class or bit 1
// (`movement/pairing.md`, 0x416B70, 0x406BB0) — so a missile in flight meets
// a mine lying still. The contact reaches the missile's handler 0x4381F0
// with a projectile toucher (0x4382DE → 0x438401: the mine's kind sends it to
// 0x438462), and the row's a2 of 3 or 4 sets it off in any state (0x438481).
// The mine's own handler, met by a missile (kinds 34 and 35, past the byte
// map's mine and droplet arms), goes to 0x438462 and then nowhere: its a2 is
// not 3 or 4. So the missile bursts on the mine, and the touch does nothing
// to the mine.
//
// The first spec drives the whole headless engine: the list a missile is
// asked to touch is the engine's to gather, and the mines a pig laid are in
// it. The rest pin the touch on the mine's own box for both missiles.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GUIDED_EFFECT_ID, HOMING_EFFECT_ID } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import type { Bodies } from '../src/lib/game/bodyTouch'
import { MINE_HALF, mineBox } from '../src/lib/game/bodyTouch'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { createGuided } from '../src/lib/game/guided'
import { ARMING_FRAMES, createHoming } from '../src/lib/game/homing'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import type { ProjectileBody } from '../src/lib/game/projectileBody'
import { fromExeY } from '../src/lib/game/terrain'
import { terrain, terrainBlocks } from './fixture'

/** Level flight: a pitch of 0 in the aim's own units — a missile the player
 * has steered level (the walk keys turn the pitch, `weapons/missiles.md`). */
const LEVEL = 0
/** 45° up in the aim's own units. */
const AIM_45 = 512
/** Where the missile leaves the hand: 20 over flat ground at the origin, low
 * enough that a level flight passes through a mine's box, whose top is 64
 * exe units — 32 here — over the ground (0x432226). */
const LOW_MUZZLE: Point = { x: 0, y: -20, z: 0 }
/** How far ahead of the muzzle the mine lies. */
const AHEAD = 1500

/** The muzzle the specs' pose hands back for any bone. */
const handAt = (at: Point) => ({ boneToWorld: () => ({ ...at }) })

const burstsOf = (events: BattleEvent[], effect: number): Extract<BattleEvent, { kind: 'blasted' }>[] =>
  events.flatMap((one) => (one.kind === 'blasted' && one.effect === effect ? [one] : []))

test('#628 R1 a guided missile flown into a laid mine goes off on it, and the mine stays', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['FIRER'] },
      { name: 'THEIRS', pigNames: ['FAR'] }
    ],
    spawns: [
      { x: 0, z: 0, body: NO_BODY },
      { x: 8000, z: 8000, body: NO_BODY }
    ]
  })
  const [firer] = game.players[0].pigs
  const flat = (): number => 0
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    pose: handAt(LOW_MUZZLE)
  })

  expect(engine.guided.launch(firer, LEVEL)).toBe(true)
  const born = engine.guided.state().missile
  if (born === null) throw new Error('no missile')
  // Its first frame's move is the launch velocity, level along its yaw: the
  // mine goes on that line, on the ground.
  const length = Math.hypot(born.vx, born.vz)
  const mine = { x: born.x + (born.vx / length) * AHEAD, y: 0, z: born.z + (born.vz / length) * AHEAD }
  expect(engine.mines.put(mine, 0)).toBe(true)

  // Until it has gone off or flown well past the mine.
  const past = (): boolean => {
    const one = engine.guided.state().missile
    return one === null || Math.hypot(one.x - born.x, one.z - born.z) > 2 * AHEAD
  }
  for (let k = 0; k < 200 && !past(); k++) engine.update(STEP_SECONDS)

  // exe: weapons/projectile-contacts.md § Meeting another projectile,
  // 0x438481 — a2 3 sets the missile off on touching any projectile, a laid
  // mine among them (`movement/pairing.md`: a body at rest on the grid is a
  // candidate, 0x416B70).
  expect(engine.guided.state().missile).toBeNull()
  const blast = burstsOf(heard, GUIDED_EFFECT_ID)
  expect(blast).toHaveLength(1)
  // Met where the missile's box reaches the mine's: both are 64 on every
  // side (0x43225C, 0x432226), so the centres are no farther apart along the
  // path than the two half-sides and the corner the missile's turn adds — it
  // bursts AT the mine, not past it.
  const along = Math.hypot(blast[0].at.x - born.x, blast[0].at.z - born.z)
  expect(along).toBeGreaterThan(AHEAD - 2 * MINE_HALF - length)
  expect(along).toBeLessThan(AHEAD)
  // exe: 0x438401 → 0x438462 → 0x438481 — the mine's own handler does
  // nothing for a missile toucher, and the touch takes the mine nowhere: it
  // is still lying where it was.
  expect(engine.mines.laid()).toHaveLength(1)
  expect(engine.mines.laid()[0]).toMatchObject(mine)
})

/** One pig at the origin on flat ground, far from anything a missile meets. */
const firer = (): Pig =>
  new Game({
    players: [{ name: 'A', pigNames: ['firer'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: 0 }]
  }).players[0].pigs[0]

/** No crate anywhere. */
const NO_CRATES: Bodies['crates'] = { touching: () => null, touched: () => {} }

const world = (pig: Pig, muzzle: Point, shells: () => readonly ProjectileBody[]) => ({
  pigs: () => [pig],
  targets: [],
  present: () => true,
  training: false,
  query: terrain(() => 0),
  obstacles: NO_OBSTACLES,
  crates: NO_CRATES,
  mines: { tread: () => false },
  random: () => 0,
  pose: handAt(muzzle),
  shells
})

test('#628 R1 the mine is touched as its own box: 64 on every side, seated on the ground', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md — kinds 38..41 get the box resized
  // (0, 0x40, 0x40, 0x40) (0x432226), halved by 0x405650; seated with its
  // centre half its height over the ground, unturned (0x437FA5..0x438048,
  // weapons/laid-charge-rest.md).
  expect(MINE_HALF).toBe(32)
  const box = mineBox({ x: 100, y: 0, z: 200 })
  expect(box.half).toEqual([32, 32, 32])
  // In the exe's space, where heights are doubled, Y-down kept
  // (docs/facts/space-and-scale.md, lib/game/projectileBody.ts).
  expect(box.centre).toEqual({ x: 100, y: -32, z: 200 })
  expect(fromExeY(MINE_HALF)).toBe(16)
})

test('#628 R1 a guided missile goes off on a laid mine\'s box', { tag: '@nodata' }, () => {
  // A level flight a little over the ground; the mine on its line, then one
  // just off it.
  for (const [off, touched] of [
    [0, true],
    [2 * MINE_HALF + 40, false]
  ] as const) {
    const pig = firer()
    const events: BattleEvent[] = []
    let mine: Point | null = null
    const guided = createGuided(
      world(pig, LOW_MUZZLE, () => (mine === null ? [] : [{ box: mineBox(mine) }])),
      (event) => events.push(event)
    )
    guided.launch(pig, LEVEL)
    const born = guided.state().missile
    if (born === null) throw new Error('no missile')
    const length = Math.hypot(born.vx, born.vz)
    const [ux, uz] = [born.vx / length, born.vz / length]
    // Across the path, level: (−uz, ux).
    mine = { x: born.x + ux * AHEAD - uz * off, y: 0, z: born.z + uz * AHEAD + ux * off }
    const frames = Math.ceil((2 * AHEAD) / length)
    for (let k = 0; k < frames && guided.state().missile !== null; k++) guided.update(FRAME_SECONDS)
    // exe: 0x438481 — a2 3, state 6, on the touch of any projectile's body.
    expect(burstsOf(events, GUIDED_EFFECT_ID), `a mine ${off} off the path`).toHaveLength(touched ? 1 : 0)
  }
})

test('#628 R1 a homing missile goes off on a laid mine\'s box', { tag: '@nodata' }, () => {
  // Fired at 45° toward a target on the ground far ahead: past its arming
  // fall it seeks it (weapons/missiles/flight.md). The mine lies right where
  // it is a frame on.
  const pig = firer()
  const events: BattleEvent[] = []
  let mine: Point | null = null
  const muzzle: Point = { x: 0, y: -500, z: 0 }
  const homing = createHoming(
    world(pig, muzzle, () => (mine === null ? [] : [{ box: mineBox(mine) }])),
    (event) => events.push(event)
  )
  homing.launch(pig, muzzle, AIM_45, GAUGE_FULL, { x: 0, y: 0, z: 20000 })
  for (let k = 0; k < ARMING_FRAMES + 4; k++) homing.update(FRAME_SECONDS)
  const now = homing.state().missile
  if (now === null) throw new Error('gone')
  expect(burstsOf(events, HOMING_EFFECT_ID)).toHaveLength(0)
  // A mine whose box holds the missile where it is now, its top just over it.
  mine = { x: now.x, y: now.y + fromExeY(MINE_HALF), z: now.z }
  homing.update(FRAME_SECONDS)
  // exe: 0x438481 — row 35's a2 of 4, state 6, with no test of the state.
  expect(homing.state().missile).toBeNull()
  expect(burstsOf(events, HOMING_EFFECT_ID)).toHaveLength(1)
})
