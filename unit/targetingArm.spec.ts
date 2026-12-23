// PHASE 002 (domain) — the computer works the targeting view for 34, 57, 58
// and 59: kind 0x2000's arm 0x4463E0 (`ai/targeting-arm.md`,
// `ai/targeting-arm-after.md`; lib/game/targetingArm.ts). Pure, no Electron.
//
// Two halves: the arm's word frame by frame, and whole computer turns played
// by the GRUNT brain in a headless engine on flat ground, from the think to
// what the press sets going.

import { expect, test } from '@playwright/test'

import type { BattleEvent } from '../src/lib/game/events'
import { createBus } from '../src/lib/game/events'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { SKILL } from '../src/lib/game/skills'
import { createTargeting, turnBearing } from '../src/lib/game/targeting'
import {
  CHARGE_WITHIN,
  LAUNCH_PITCH,
  ON_POINT,
  PITCH_WITHIN,
  SLIDE_MOST,
  WAIT,
  chargeFor,
  freshTargetingMemory,
  strikeBearing,
  targetingStep
} from '../src/lib/game/targetingArm'
import type { TargetingSight } from '../src/lib/game/targetingArm'
import { FIELD_COUNT } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

const HOMING = 34
const { SPECIAL_OPS, AIR_STRIKE, CLUSTER_AIR_STRIKE } = SKILL
/** An exe frame of the battle clock, hundredths. */
const FRAME = 4

const G = { x: 1000, z: -3000, height: 0 }
/** The bearing of G: the far axis is z, below 0. */
const G_BEARING = 0x800

const sight = (over: Partial<TargetingSight> = {}): TargetingSight => ({
  holding: AIR_STRIKE,
  view: { x: G.x, z: G.z, bearing: G_BEARING },
  clock: 0,
  me: { x: 0, z: 0, height: 0 },
  aim: 0x200,
  gauge: 0,
  mayAct: true,
  ...over
})

test.describe('the arm, a frame at a time', () => {
  test('#687: it asks for the weapon, and waits for the view', { tag: '@nodata' }, () => {
    // exe: ai/targeting-arm.md, 0x446659..0x446676 — the request until
    // `[game+0x458]` is the skill.
    expect(targetingStep(AIR_STRIKE, G, sight({ holding: null, view: null }), freshTargetingMemory())).toEqual({ kind: 'take' })
    expect(targetingStep(AIR_STRIKE, G, sight({ view: null }), freshTargetingMemory())).toEqual({ kind: 'wait' })
  })

  test('#687: the cursor closes the gap, at most 256 an axis, until the view is within √512 of the point', { tag: '@nodata' }, () => {
    // exe: 0x4466B9 (0x200), 0x4467BD..0x44681F (±0x100).
    expect([ON_POINT, SLIDE_MOST]).toEqual([0x200, 0x100])
    const at = (x: number, z: number): unknown =>
      targetingStep(AIR_STRIKE, G, sight({ view: { x, z, bearing: G_BEARING } }), { pressed: false, stamp: 0 })
    expect(at(0, 0)).toEqual({ kind: 'slide', x: 256, z: -256 })
    expect(at(1100, -3000)).toEqual({ kind: 'slide', x: -100, z: 0 })
    // 16² + 16² is 0x200: on the point.
    expect(at(1016, -2984)).toEqual({ kind: 'wait' })
    expect(at(1017, -2984)).toEqual({ kind: 'slide', x: -17, z: -16 })
  })

  test('#687 R2: the bearing is the quarter-turn that brings the airship in over the middle', { tag: '@nodata' }, () => {
    // exe: 0x4466D0..0x446759, the note's table; ties go to z, 0 counts above.
    expect(strikeBearing({ x: 100, z: 5000 })).toBe(0)
    expect(strikeBearing({ x: 5000, z: 100 })).toBe(0x400)
    expect(strikeBearing({ x: 100, z: -5000 })).toBe(0x800)
    expect(strikeBearing({ x: -5000, z: 100 })).toBe(0xc00)
    expect(strikeBearing({ x: -700, z: 700 })).toBe(0)
    expect(strikeBearing({ x: 700, z: -700 })).toBe(0x800)
    expect(strikeBearing({ x: 0, z: 0 })).toBe(0)
  })

  test('#687 R2: the PAGE keys turn it the shorter way, and land on it exactly', { tag: '@nodata' }, () => {
    // exe: 0x44675D..0x4467A0 — D < 0: 0x800 from −0x800 up, else 0x400;
    // D > 0: 0x400 to 0x800, else 0x800.
    const key = (bearing: number, x: number, z: number): unknown =>
      targetingStep(AIR_STRIKE, { x, z, height: 0 }, sight({ view: { x, z, bearing } }), freshTargetingMemory())
    expect(key(0, 5000, 0)).toEqual({ kind: 'page', key: 1 })
    expect(key(0, 0, -5000)).toEqual({ kind: 'page', key: 1 })
    expect(key(0, -5000, 0)).toEqual({ kind: 'page', key: -1 })
    expect(key(0x402, 5000, 0)).toEqual({ kind: 'page', key: -1 })
    expect(key(0x801, 0, 5000)).toEqual({ kind: 'page', key: 1 })
    // On the view's own ramp (0x4962A7, 0x49637B..0x49639D) it comes to rest.
    for (const [x, z] of [[5000, 0], [0, -5000], [-5000, 0]]) {
      const view = createTargeting()
      const memory = freshTargetingMemory()
      let frames = 0
      for (; frames < 400; frames++) {
        const word = targetingStep(AIR_STRIKE, { x, z, height: 0 }, sight({ view: { x, z, bearing: view.bearing } }), memory)
        if (word.kind !== 'page') break
        turnBearing(view, word.key)
      }
      expect(view.bearing, `${x},${z} after ${frames}`).toBe(strikeBearing({ x, z }))
    }
    // 34 has no bearing to turn (0x4466C6).
    expect(targetingStep(HOMING, G, sight({ holding: HOMING, view: { x: G.x, z: G.z, bearing: 0 } }), { pressed: false, stamp: 0 })).toEqual({ kind: 'wait' })
  })

  test('#687: more than a second after the view first stands on the point, one press', { tag: '@nodata' }, () => {
    // exe: 0x4467B1..0x4467BD — the first such frame stamps the clock and
    // still moves the cursor by what is left; 0x446830 — `> 100`.
    expect(WAIT).toBe(100)
    const memory = freshTargetingMemory()
    const near = { view: { x: G.x - 5, z: G.z, bearing: G_BEARING } }
    expect(targetingStep(AIR_STRIKE, G, sight({ ...near, clock: 40 }), memory)).toEqual({ kind: 'slide', x: 5, z: 0 })
    expect(memory).toEqual({ pressed: false, stamp: 40 })
    // Off the point and back: the stamp is kept.
    targetingStep(AIR_STRIKE, G, sight({ view: { x: 0, z: 0, bearing: G_BEARING }, clock: 60 }), memory)
    expect(targetingStep(AIR_STRIKE, G, sight({ clock: 140 }), memory)).toEqual({ kind: 'wait' })
    expect(targetingStep(AIR_STRIKE, G, sight({ clock: 141 }), memory)).toEqual({ kind: 'press' })
    expect(memory).toEqual({ pressed: true, stamp: null })
    // exe: 0x44654D → 0x446824 — 58 and 59 answer 0 at every step after it.
    for (const skill of [SPECIAL_OPS, AIR_STRIKE, CLUSTER_AIR_STRIKE]) {
      expect(targetingStep(skill, G, sight({ holding: skill, view: null, clock: 900 }), memory)).toEqual({ kind: 'wait' })
    }
  })

  test('#687 R1: 34 past its press raises the launcher to 0x2D6, waits a second, and charges to half the distance', { tag: '@nodata' }, () => {
    // exe: 0x446572 (0x6D6), 0x4465A1 (0x10), 0x4465C2..0x4465E9 (100),
    // 0x4465EF..0x446613 (half the 3-D distance, at most 0xFFF), 0x44663A (0x4F).
    expect([LAUNCH_PITCH - 0x400, PITCH_WITHIN, CHARGE_WITHIN]).toEqual([0x2d6, 0x10, 0x4f])
    const memory = { pressed: true, stamp: null }
    const past = (over: Partial<TargetingSight>): unknown => targetingStep(HOMING, G, sight({ holding: HOMING, view: null, ...over }), memory)
    expect(past({ aim: 0x200 })).toEqual({ kind: 'page', key: 1 })
    expect(past({ aim: 0x2d6 + 0x11 })).toEqual({ kind: 'page', key: -1 })
    expect(past({ aim: -0x10 })).toEqual({ kind: 'page', key: 1 })
    const up = { aim: 0x2d6 - 0x10 }
    expect(past({ ...up, clock: 200 })).toEqual({ kind: 'wait' })
    expect(past({ ...up, clock: 299 })).toEqual({ kind: 'wait' })
    const charge = chargeFor({ x: 0, z: 0, height: 0 }, G)
    expect(charge).toBe(Math.trunc(Math.trunc(Math.hypot(1000, 3000)) / 2))
    expect(past({ ...up, clock: 300, gauge: charge - 0x50 })).toEqual({ kind: 'charge' })
    expect(past({ ...up, clock: 300, gauge: charge - 0x4f })).toEqual({ kind: 'release' })
    expect(past({ ...up, clock: 300, mayAct: false })).toEqual({ kind: 'wait' })
    expect(chargeFor({ x: -8000, z: 0, height: 0 }, { x: 8000, z: 0, height: 0 })).toBe(0xfff)
    // Height counts: 3, 4 by 12 makes 13.
    expect(chargeFor({ x: 0, z: 0, height: 0 }, { x: 300, z: 400, height: 1200 })).toBe(650)
  })
})

const CLIP_FRAMES = 20
const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * 45)
}))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

interface Turn {
  game: Game
  engine: Engine
  pig: Pig
  foes: Pig[]
  heard: BattleEvent[]
  step: (count?: number) => void
  until: (done: () => boolean, what: string) => void
  /** The computer's turn begun and its view up. */
  viewUp: () => void
}

interface Scene {
  /** What the pig carries; nothing for one that has to pick it up. */
  skill: number | null
  foes: readonly { x: number; z: number }[]
  objects: readonly MapObject[]
  /** The pig opens the turn inside the building it stands at. */
  inside: boolean
  /** The rounds already played, the exe's round: the handovers over the
   * sides (lib/game/battle/machineFacts.ts). */
  round: number
  /** The walk patch on, for a pig that has to walk first (lib/game/walkPatch.ts). */
  walks: boolean
}

/** A .POG record of the shipped shape, `over` what the scene needs of it. */
const record = (over: Partial<MapObject> & Pick<MapObject, 'name' | 'id' | 'type'>): MapObject => ({
  x: 0,
  y: 128,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: 512, y: 256, z: 512 },
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(FIELD_COUNT),
  ...over
})

/** A computer turn on flat ground: side 0's pig at the middle of the map with
 * one slot, the foes where the test puts them. */
const turn = (over: Partial<Scene> & Pick<Scene, 'skill' | 'foes'>): Turn => {
  const { skill, foes: foesAt, objects = [], inside = false, round = 0, walks = false } = over
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: foesAt.map((_, index) => `foe ${index}`) }
    ],
    spawns: [{ x: 0, z: 0 }, ...foesAt].map((spot, at) => ({ ...spot, heading: 0, body: NO_BODY, startsInside: inside && at === 0 }))
  })
  for (let k = 0; k < round * game.players.length; k++) game.endTurn()
  const [pig] = game.players[0].pigs
  pig.carrying = skill === null ? [] : [{ skill, amount: 1 }]
  const flat = (): number => 0
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [...objects],
      clips: STILL,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => side === 0,
    patches: { ...SHIPPED_PATCHES, walk: walks }
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (done: () => boolean, what: string): void => {
    for (let k = 0; !done(); k++) {
      if (k >= 3600) throw new Error(`not in a minute: ${what}`)
      step()
    }
  }
  return {
    game,
    engine,
    pig,
    foes: game.players[1].pigs,
    heard,
    step,
    until,
    viewUp: () => until(() => engine.battle.view().target !== null, 'the targeting view up')
  }
}

type Placed = Extract<BattleEvent, { kind: 'targetPlaced' }>
const placedBy = (on: Turn): Placed => {
  on.until(() => on.heard.some((one) => one.kind === 'targetPlaced'), 'the press')
  const placed = on.heard.find((one): one is Placed => one.kind === 'targetPlaced')
  if (placed === undefined) throw new Error('no press was announced')
  return placed
}

/** The press leaves the target marker at the point it announced, stepped once already in
 * the press's own step (exe: effects/marker.md, 0x493A4F and 0x494009; #807). */
const marked = (on: Turn, { at }: Placed): void => {
  const rings = on.engine.snapshot().effects.filter((one) => one.marker !== null)
  const point = { x: Math.trunc(at.x), y: Math.trunc(at.y), z: Math.trunc(at.z) }
  expect(rings.map((one) => [one.at, one.frame])).toEqual(Array(5).fill([point, 1]))
}

/** Two foes together far out on −x. */
const WEST = [{ x: -6000, z: 500 }, { x: -6400, z: 900 }]

const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)

test.describe('a whole computer turn', () => {
  test('#687 R1, R4: 34 — the view to the middle of the group, the snap, the launcher up, the gauge let go, the missile', { tag: '@nodata' }, () => {
    const on = turn({ skill: HOMING, foes: [{ x: 0, z: 6000 }, { x: 1200, z: 6000 }] })
    on.viewUp()
    expect(on.pig.holding).toBe(HOMING)
    const placed = placedBy(on)
    marked(on, placed)
    // exe: 0x4478E0..0x447914 — G is the middle of the two, (600, 6000); the
    // press snaps it onto the nearest pig within 1024 (0x497B40).
    expect(on.foes.map((foe) => foe.id)).toContain(placed.pig)
    // The pig faces it (0x493A2E..0x493A47), and the view is down.
    expect(on.engine.battle.view().target).toBeNull()
    expect(on.pig.heading).toBeCloseTo(Math.atan2(placed.at.x, placed.at.z), 2)
    // The launcher goes up to 0x2D6 within 0x10 (0x446572..0x4465BF)…
    let charged = 0
    on.until(() => {
      charged = Math.max(charged, on.engine.battle.charging() ?? 0)
      return on.engine.homing.state().missile !== null
    }, 'the missile away')
    expect(Math.abs((on.engine.battle.aim() ?? 0) - 0x2d6)).toBeLessThanOrEqual(0x10)
    // …and the gauge is let go within 0x4F of half the distance to G, not to
    // the pig the target snapped onto (0x4465EF..0x446638).
    const wanted = Math.trunc(Math.hypot(600, 6000) / 2)
    expect(Math.round(charged * 0xfff)).toBeGreaterThanOrEqual(wanted - CHARGE_WITHIN)
    expect(Math.round(charged * 0xfff)).toBeLessThanOrEqual(wanted + 1)
    // exe: ai/targeting-arm-after.md § 34 after the release — it neither walks
    // nor turns, and the turn passes once everything is still.
    const stood = { ...on.pig.position, heading: on.pig.heading }
    on.until(() => on.game.currentPig !== on.pig, 'the turn passed')
    expect({ ...on.pig.position, heading: on.pig.heading }).toEqual(stood)
  })

  for (const skill of [AIR_STRIKE, CLUSTER_AIR_STRIKE]) {
    test(`#687 R2, R4: ${skill} — the view glides onto the target, the bearing turns, one press, the pig stays put`, { tag: '@nodata' }, () => {
      // Two foes together, so that the strike is priced from round 1
      // (0x44385F..0x443885), both out on the −x side: the bearing 0xC00.
      const on = turn({ skill, foes: WEST })
      on.viewUp()
      const placed = placedBy(on)
      marked(on, placed)
      // exe: 0x4463E0's G for 58 and 59 is the target pig itself, the press
      // taking the bare point the view looks at, within √0x200 of it.
      expect(Math.min(...on.foes.map((foe) => flat(foe.position, placed.at)))).toBeLessThanOrEqual(Math.sqrt(ON_POINT))
      expect(placed.pig).toBeNull()
      expect(on.heard.filter((one) => one.kind === 'strikeCalled')).toHaveLength(1)
      const stood = { ...on.pig.position }
      on.until(() => on.engine.airships.all().length > 0, 'the airship sent')
      // exe: 0x470430 — from 0x4000 out on the far side of the middle: here +x
      // of the point, flying toward −x over it.
      const [ship] = on.engine.airships.all()
      expect(ship.x).toBeGreaterThan(placed.at.x + 0x3000)
      expect(Math.abs(ship.z - placed.at.z)).toBeLessThan(200)
      on.until(() => on.game.currentPig !== on.pig, 'the turn passed')
      expect(on.heard.filter((one) => one.kind === 'strikeCalled')).toHaveLength(1)
      expect(flat(on.pig.position, stood)).toBeLessThan(1)
    })
  }

  test('#687 R3, R4: 57 past round 20 — the view to the spot search’s gun, the pig aboard and dropped over it', { tag: '@nodata' }, () => {
    const gun = record({ name: 'BIG_GUN', id: 40, type: 1, x: 9000, z: -3000 })
    const on = turn({ skill: SPECIAL_OPS, foes: WEST, objects: [gun], round: 21 })
    on.viewUp()
    const placed = placedBy(on)
    // exe: ai/targeting-arm.md § The point the arm aims at — 57's packed point
    // is the spot search's (0x443916..0x443DA6), here the empty BIG_GUN.
    expect(flat(placed.at, gun)).toBeLessThanOrEqual(Math.sqrt(ON_POINT))
    // exe: 0x469B61 — aboard on the press.
    on.until(() => on.heard.some((one) => one.kind === 'airlifted'), 'the pig aboard')
    expect(on.engine.airships.carrying(on.pig)).toBe(true)
    on.until(() => on.heard.some((one) => one.kind === 'pigDropped'), 'the pig let go')
    const drop = on.heard.find((one): one is Extract<BattleEvent, { kind: 'pigDropped' }> => one.kind === 'pigDropped')
    if (drop === undefined) throw new Error('nobody was dropped')
    // exe: 0x49D314 — the airship stops within max(speed + 8, 0x88) of it.
    expect(flat(drop.at, placed.at)).toBeLessThan(0x100)
    on.until(() => on.game.currentPig !== on.pig, 'the turn passed')
    expect(on.heard.filter((one) => one.kind === 'airlifted')).toHaveLength(1)
  })

  test('#687 R3: 57 up to round 20, just picked up — the spot is the target itself', { tag: '@nodata' }, () => {
    // exe: ai/scorer-kind-2000.md § Case 2 — unpriced up to round 20
    // (0x443916) but for the 5000 of a skill just picked up (0x443E0F), and the
    // record keeps no point.
    const crate = record({
      name: 'CRATE1',
      id: 41,
      type: 67,
      z: 1500,
      y: 96,
      box: { x: 128, y: 128, z: 128 },
      contents: { weapon: SPECIAL_OPS, amount: 1 }
    })
    const on = turn({ skill: null, foes: [{ x: -6000, z: 500 }], objects: [crate], walks: true })
    const placed = placedBy(on)
    expect(flat(placed.at, on.foes[0].position)).toBeLessThanOrEqual(Math.sqrt(ON_POINT))
    on.until(() => on.heard.some((one) => one.kind === 'pigDropped'), 'the pig let go')
  })

  test('#687 R5: from inside a building 57 leaves it as it boards, and 58 and 59 stay in', { tag: '@nodata' }, () => {
    const box = record({ name: 'PILLBOX', id: 42, type: 4 })
    for (const skill of [SPECIAL_OPS, AIR_STRIKE, CLUSTER_AIR_STRIKE]) {
      const gun = record({ name: 'BIG_GUN', id: 40, type: 1, x: 9000, z: -3000 })
      const on = turn({ skill, foes: WEST, objects: skill === SPECIAL_OPS ? [box, gun] : [box], inside: true, round: 21 })
      expect(on.engine.indoors.inside(on.pig)?.id, `${skill} in`).toBe(42)
      placedBy(on)
      if (skill === SPECIAL_OPS) {
        // exe: 0x469B7F..0x469BAC — taken off the building's list, no door.
        on.until(() => on.engine.airships.carrying(on.pig), 'the pig aboard')
        expect(on.engine.indoors.inside(on.pig)).toBeNull()
      } else {
        // exe: ai/targeting-arm-after.md § 58 and 59 from inside.
        on.until(() => on.engine.airships.all().length > 0, 'the airship sent')
        expect(on.engine.indoors.inside(on.pig)?.id, `${skill} still in`).toBe(42)
      }
      on.until(() => on.game.currentPig !== on.pig, `${skill}: the turn passed`)
      expect(on.heard.some((one) => one.kind === 'cameOut'), `${skill} by no door`).toBe(false)
      if (skill !== SPECIAL_OPS) expect(on.engine.indoors.inside(on.pig)?.id, `${skill} in at the end`).toBe(42)
    }
  })
})
