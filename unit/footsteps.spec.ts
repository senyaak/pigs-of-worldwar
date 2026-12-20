// PHASE 002 (domain) — which steps the footstep routine makes, and what ground
// it makes them on. Pure.
//
// Every case below is asserted against the reading in the disasm repo's
// `effects/hoof-puff.md` § The call and `anim/audio-events.md` (the footstep
// itself, `Pig::Footstep` 0x475010), not against what the code came to.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { DEFAULT_ARM, createFootsteps, footfallsOf, surfaceUnder } from '../src/lib/game/footsteps'
import type { Pig } from '../src/lib/game/game'
import { throwHoofPuff } from '../src/lib/game/hoofPuff'
import { THUD_SPEED, answerLanding } from '../src/lib/game/landing'
import { ANIM, FEET_DOWN, createLocomotion } from '../src/lib/game/locomotion'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { SURFACE_DEFAULT, stepCue } from '../src/renderer/src/audio/battle'
import { listen } from '../src/renderer/src/three/battle/listeners'
import type { SceneListeners } from '../src/renderer/src/three/battle/listeners'
import type { HoofPuffArt } from '../src/renderer/src/three/hoofPuffs'
import { terrain } from './fixture'

/** Grass of type 1 over the whole map, level at 0. */
const GRASS = terrain(
  () => 0,
  () => ({ type: 1 })
)

const pigAt = (id: number, y = 0): Pig =>
  ({ id, health: 75, exertion: 0, position: { x: 100, y, z: 300 }, body: { height: 0 } }) as unknown as Pig

/** Every clip a second long, so one second is one lap of any of them. */
const CLIPS = Array.from({ length: 12 }, () => ({ frameCount: 25 }))

/** One lap of `clip` on each pig, with `acting` the pig whose turn it is:
 * every step the routine made. */
function lap(pigs: { pig: Pig; clip: number }[], acting: Pig): Extract<BattleEvent, { kind: 'stepped' }>[] {
  const heard: BattleEvent[] = []
  const anim = createAnim(CLIPS)
  const footsteps = createFootsteps(
    { pigs: () => pigs.map((one) => one.pig), anim, clips: CLIPS, query: GRASS, acting: () => acting, pose: NO_POSE },
    (event) => void heard.push(event)
  )
  for (const { pig, clip } of pigs) anim.setClip(pig, clip)
  footsteps.update()
  for (let frame = 0; frame < 25; frame++) {
    anim.update(1 / 25)
    footsteps.update()
  }
  return heard.filter((one): one is Extract<BattleEvent, { kind: 'stepped' }> => one.kind === 'stepped')
}

// ——— R1: a bystander's turn ———

test('R1: a pig that is not acting makes no step while it turns on the spot', { tag: '@nodata' }, () => {
  const acting = pigAt(1)
  const bystander = pigAt(2)
  // exe: effects/hoof-puff.md § The call, 0x47503d..0x475049 — a pig that is not
  // the acting one and wears clip 4 leaves the routine at once (→ 0x4754a0): no
  // sound and no puff.
  const steps = lap([{ pig: bystander, clip: ANIM.TURN }], acting)
  expect(steps).toEqual([])
})

test('R1: the acting pig turning on the spot steps as before, and a bystander running does too', { tag: '@nodata' }, () => {
  const acting = pigAt(1)
  // exe: effects/hoof-puff.md § The call, 0x47503d — the gate passes the acting
  // pig; clip 4's two rows (anim/audio-events.md) each make a step.
  expect(lap([{ pig: acting, clip: ANIM.TURN }], acting)).toHaveLength(2)
  // exe: 0x475042 — the gate is clip 4 alone: a bystander in another clip with
  // footfalls (the run, clip 0) is not stopped by it.
  expect(lap([{ pig: pigAt(2), clip: ANIM.RUN }], acting)).not.toEqual([])
})

// ——— R2: the scuff ———

test('R2: a flying pig scuffing the landscape throws the ground\'s puff at its feet', { tag: '@nodata' }, () => {
  const bus = createBus()
  const thrown: { at: Point; surface: number }[] = []
  const hoofPuffArt = { throw: (at: Point, surface: number) => void thrown.push({ at, surface }) } as HoofPuffArt
  listen({ bus, hoofPuffArt } as unknown as SceneListeners)

  const pig = pigAt(1)
  const state = createLocomotion(GRASS, 0, 0, 0)
  // exe: movement/landing.md, 0x471158 and 0x4711b3 — over 25 with the gate
  // open, a landscape contact (kind 1) calls `Pig::Footstep(0, 0x28, 0, 0)`
  // (0x4711b8); the same routine as a step, so the same puff
  // (effects/hoof-puff.md, 0x475421). Foot 0's point is the body's position less
  // its shape's foot offset (0x4751da..0x475270): the feet, where the remake
  // stands a pig.
  answerLanding(pig, state, { speed: THUD_SPEED, flying: true, onObject: false, surface: 1 }, bus.emit)
  expect(thrown).toEqual([{ at: pig.position, surface: 1 }])
  // …and the cloud is type 1's, dark green (0x0080, effects/hoof-puff.md).
  expect(throwHoofPuff(thrown[0].surface, thrown[0].at, () => 0.5)?.colour).toEqual([0, 4, 0])

  // exe: movement/landing.md, 0x4711b3 — an object's contact (kind 0) has the
  // thud alone: no footstep, so no puff.
  thrown.length = 0
  const again = createLocomotion(GRASS, 0, 0, 0)
  answerLanding(pig, again, { speed: THUD_SPEED, flying: true, onObject: true, surface: 1 }, bus.emit)
  expect(thrown).toEqual([])
})

// ——— R3: a bridge ———

test('R3: a step on a bridge over type-1 grass is the tile\'s: its sound and its dark green puff', { tag: '@nodata' }, () => {
  // A deck a little over the grass — game space is Y-down, so above is negative
  // — with the feet within 32 of the landscape (locomotion.ts `FEET_DOWN`).
  const onDeck = pigAt(1, -FEET_DOWN / 2)
  // exe: effects/hoof-puff.md § The call — nothing between the switch and
  // 0x475421 tests the surface again, and anim/audio-events.md: the routine reads
  // the TILE (0x4750d6..0x4750dd) and no object under the hoof.
  expect(surfaceUnder(GRASS, onDeck)).toBe(1)
  const [step] = lap([{ pig: onDeck, clip: ANIM.RUN }], onDeck)
  expect(step.surface).toBe(1)
  // exe: anim/audio-events.md — type 1's arm plays 0x0E FT_GRASS…
  expect(stepCue(step.surface, step.foot, step.soft).sound).toBe('FT_GRASS')
  // …and builds effect 0x28, whose records are 0x0080, dark green (0, 4, 0)
  // (effects/hoof-puff.md, 0x4892e5..0x48934d).
  expect(throwHoofPuff(step.surface, step.at, () => 0.5)?.colour).toEqual([0, 4, 0])
})

test('R3: a deck that holds the feet more than 32 over the grass takes the default arm', { tag: '@nodata' }, () => {
  const upOnTheSpan = pigAt(1, -(FEET_DOWN + 200))
  // exe: anim/audio-events.md and effects/hoof-puff.md — the feet not down
  // (`[pig+0x382] != 1`, 0x4750e0) take the default arm: FT_STONE and effect
  // 0x2D, which has no cloud (0x489276).
  expect(surfaceUnder(GRASS, upOnTheSpan)).toBe(DEFAULT_ARM)
  const [step] = lap([{ pig: upOnTheSpan, clip: ANIM.RUN }], upOnTheSpan)
  expect(step.surface).toBe(DEFAULT_ARM)
  expect(stepCue(step.surface, step.foot, step.soft).sound).toBe(SURFACE_DEFAULT)
  expect(SURFACE_DEFAULT).toBe('FT_STONE')
  expect(throwHoofPuff(step.surface, step.at, () => 0.5)).toBeNull()
})

// ——— #710 R9: the bare steps, ids 11 and 12 ———

test('#710 R9: the scramble steps twice a pass, foot 2 then foot 1, at 45 with no sand under them', { tag: '@nodata' }, () => {
  const pig = pigAt(1)
  // anim/clip-event-sounds.md § Which clips carry them — "Clip 11's row at frame 2 is
  // events 52 + 12 and at frame 6 events 53 + 11"; exe: 0x47381F, 0x473842 —
  // `Pig::Footstep(1 or 2, 45, 0, 1)`, the fourth argument suppressing the FT_SAND
  // layer (anim/audio-events.md § The mix, 0x4753C5)
  const steps = lap([{ pig, clip: ANIM.SCRAMBLE }], pig)
  expect(steps.map(({ foot, soft, bare }) => ({ foot, soft, bare }))).toEqual([
    { foot: 2, soft: false, bare: true },
    { foot: 1, soft: false, bare: true }
  ])
  // …and every other footstep id passes 0: the run's two steps keep their sand
  expect(lap([{ pig, clip: ANIM.RUN }], pig).every(({ bare }) => !bare)).toBe(true)
})

test('#710 R9: clip 55 and clip 28 carry the bare steps too', { tag: '@nodata' }, () => {
  // anim/audio-events.md § Where the events are — "clip 55 the same pair at frames 5
  // and 8, and clip 28 a 12 at frame 23.8 besides its 2" (phases 455, 728; 2376, 3465)
  expect(footfallsOf(55)).toEqual([
    { phase: 455, foot: 2, soft: false, bare: true },
    { phase: 728, foot: 1, soft: false, bare: true }
  ])
  expect(footfallsOf(28)).toEqual([
    { phase: 2376, foot: 2, soft: false, bare: true },
    { phase: 3465, foot: 2, soft: false, bare: false }
  ])
})
