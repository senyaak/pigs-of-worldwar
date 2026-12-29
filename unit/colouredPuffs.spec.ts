// A MAD PIG STEAMS RED FROM ITS EARS AND SNORTS RED, AND A FART IS GREEN (#682):
// effects 0x11, 0x12 and 0x24, when a pig lets one go, where, and which way it
// drifts. Pure, no Electron.
//
// The reading is `effects/coloured-puffs.md` in the disasm repo, its tables worked
// out by `effects/coloured-puffs.py` beside it. The doorway's fart is
// unit/doorRows.spec.ts; the canvas is e2e/002/madness-puffs.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { CLIP_FPS } from '../src/lib/game/clips'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import { EARS, RUMP, emitterYaw } from '../src/lib/game/emitter'
import type { BattleEvent } from '../src/lib/game/events'
import { strain } from '../src/lib/game/fart'
import type { Pig } from '../src/lib/game/game'
import { createHide } from '../src/lib/game/hide'
import { PUFF_MOTES, PuffId } from '../src/lib/game/hurtPuff'
import type { HurtPuff } from '../src/lib/game/hurtPuff'
import { createLocomotion } from '../src/lib/game/locomotion'
import { createMadness } from '../src/lib/game/madness'
import { createMadRun } from '../src/lib/game/madRun'
import { moteSize } from '../src/lib/game/motes'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { liveMotes } from '../src/lib/game/particleSlots'
import type { Pose } from '../src/lib/game/pose'
import type { Random } from '../src/lib/game/random'
import { moteSprite } from '../src/renderer/src/three/moteSprite'
import { createStepMemory } from '../src/lib/game/sidestep'
import { terrain } from './fixture'

/** `rand() % 1024 · 5 >> 9 − 5` at a draw of exactly half is no nudge. */
const STILL: Random = () => 0.5
const AT = { x: 100, y: -300, z: 50 }
const AHEAD = { x: 10, y: 0, z: 0 }

/** The puffs of the battle's list of effects. */
const puffsUp = (field: EffectField): HurtPuff[] =>
  field.all().flatMap(({ puff }) => (puff === null ? [] : [puff]))

/** Facing the exe's h = 0x400, the map's +z, and h = 0, its +x
 * (lib/game/targeting.ts, `yawOfHeading`). */
const FACING_Z = 0
const FACING_X = Math.PI / 2

type Puffed = Extract<BattleEvent, { kind: 'puffed' }>
const puffsOf = (heard: BattleEvent[], puff: PuffId): Puffed[] =>
  heard.filter((one): one is Puffed => one.kind === 'puffed' && one.puff === puff)

const pigAt = (x: number, z: number, heading = FACING_Z, id = 1): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading,
    pigClass: 8,
    record: 8,
    exertion: 0,
    steps: createStepMemory(),
    gone: false,
    hidden: false,
    drop: null
  }) as unknown as Pig

/** A posed body that hands back the row it was asked for, a hundred a bone along
 * x, so a point says which bone and row it came off. */
const POSE: Pose = {
  boneToWorld: (_pig, bone, offset) => ({ x: bone * 1000 + offset.x, y: offset.y, z: offset.z })
}

/** A roll that comes out as this `rand() & mask` of a `mask + 1` spread. */
const roll = (value: number, spread: number): number => (value + 0.5) / spread

/** What the arm draws a frame, in its order: the jitter (0x20 is none), the
 * shriek's one in sixteen and, released, the fart's. */
const draws = (shriek: boolean, fart: boolean): number[] => [
  roll(0x20, 0x40),
  roll(shriek ? 0 : 1, 16),
  roll(fart ? 0 : 1, 16)
]

/** Run one pig mad for `frames` exe frames; what it announced, and the pig. */
const runMad = (
  pig: Pig,
  rolls: number[],
  { released = true, aloft = false, frames = 1 } = {}
): BattleEvent[] => {
  const heard: BattleEvent[] = []
  const query = terrain(() => 0)
  const acting = pigAt(-6000, -6000, 0, 99)
  const pigs = [acting, pig]
  const madness = createMadness(() => {})
  let at = 0
  const run = createMadRun({
    pigs: () => pigs,
    query,
    obstacles: NO_OBSTACLES,
    madness,
    riding: () => false,
    outOfPhysics: (pig) => pig.gone,
    tumbles: { has: (one) => aloft && one === pig, adopt: () => {} },
    random: () => rolls[at++ % rolls.length],
    pose: POSE,
    wear: () => {},
    emit: (event) => heard.push(event),
    homeLegs: () => null
  })
  madness.afflict(pig)
  if (released) madness.release(pigs)
  const loco = createLocomotion(query, acting.position.x, acting.position.z, 0)
  for (let i = 0; i < frames; i++) run.update(FRAME_SECONDS, { acting, loco, stepped: () => {} })
  return heard
}

test('R1 every frame a mad pig on the ground steams from each ear, released or not', { tag: '@nodata' }, () => {
  for (const released of [true, false]) {
    const rolls = released ? draws(false, false) : draws(false, false).slice(0, 2)
    const steam = puffsOf(runMad(pigAt(0, 0), rolls, { released, frames: 3 }), PuffId.EarSteam)
    // exe: effects/coloured-puffs.md § When the madness makes them, 0x46D452..0x46D466
    // — 0x4754F0(2, 2, 0) every step, before the test of released at 0x46D46B.
    expect(steam).toHaveLength(6)
    // exe: 0x475644 — bone 2 with row 0xA (60, −90, 70), then row 0xB (60, −90, −70).
    expect(steam.slice(0, 2).map((one) => one.at)).toEqual([
      { x: 2060, y: -90, z: 70 },
      { x: 2060, y: -90, z: -70 }
    ])
  }
})

test('R1 a mad pig off the ground lets nothing go', { tag: '@nodata' }, () => {
  // exe: 0x46D251..0x46D27A — the arm is left for a pig the physics has.
  expect(runMad(pigAt(0, 0), draws(true, true), { aloft: true, frames: 4 })).toEqual([])
})

test('R2 the shriek\'s frame snorts red off the snout, straight ahead at any heading', { tag: '@nodata' }, () => {
  // exe: 0x46D2E4..0x46D2EB — one frame in sixteen; the others snort nothing.
  expect(puffsOf(runMad(pigAt(0, 0), draws(false, false)), PuffId.Snort)).toEqual([])
  for (const [heading, drift] of [
    [FACING_X, { x: 10, y: 0, z: 0 }],
    [FACING_Z, { x: 0, y: 0, z: 10 }]
  ] as const) {
    const heard = runMad(pigAt(0, 0, heading), draws(true, false))
    expect(heard.filter((one) => one.kind === 'madShriek')).toHaveLength(1)
    const snorts = puffsOf(heard, PuffId.Snort)
    expect(snorts).toHaveLength(1)
    // exe: 0x46D3BA..0x46D3F0 — bone 2 plus row 7 of 0x4D0EE0, (150, 0, 0).
    expect(snorts[0].at).toEqual({ x: 2150, y: 0, z: 0 })
    // exe: 0x46D415 — the yaw is the heading as 0x478B40 gives it, not the
    // emitter's `0x1000 − h`: about 10 a frame the way the pig faces.
    expect(snorts[0].drift).toEqual(drift)
  }
})

test('R3 a released pig farts green off its rump on its own one in sixteen', { tag: '@nodata' }, () => {
  expect(puffsOf(runMad(pigAt(0, 0), draws(false, false)), PuffId.Fart)).toEqual([])
  const heard = runMad(pigAt(0, 0), draws(false, true))
  const puffs = puffsOf(heard, PuffId.Fart)
  expect(puffs).toHaveLength(1)
  // exe: 0x46D4A0, 0x475682 — 0x4754F0(4, 0, 6): bone 0 and row 0xC, (−60, 60, 0).
  expect(puffs[0].at).toEqual({ x: -60, y: 60, z: 0 })
  // exe: 0x46D4A5..0x46D533 — the sound at the point the emitter handed back.
  expect(heard.filter((one) => one.kind === 'madFart')).toEqual([{ kind: 'madFart', pig: 1, at: puffs[0].at }])
})

test('R3 a hidden pig farts with no puff', { tag: '@nodata' }, () => {
  const pig = pigAt(0, 0)
  pig.hidden = true
  const heard: BattleEvent[] = []
  strain({ pose: POSE, random: () => 0 }, pig, (event) => heard.push(event))
  // exe: 0x4755EE..0x4755FF — ids 6 and 7 leave the emitter while [pig+0x3B2] is
  // 1; the arm's sound follows all the same (0x474456..0x474497).
  expect(heard.map((one) => one.kind)).toEqual(['strained'])
})

test('R3 the clips\' fart flips a coin off the battle\'s stream, once, and puffs when it comes up', { tag: '@nodata' }, () => {
  const flip = (value: number): { kinds: string[]; drawn: number } => {
    const heard: BattleEvent[] = []
    let drawn = 0
    const random = (): number => {
      drawn++
      return value
    }
    strain({ pose: POSE, random }, pigAt(0, 0), (event) => heard.push(event))
    return { kinds: heard.map((one) => one.kind), drawn }
  }
  // exe: 0x474432..0x474439 — `rand & 1` set leaves the arm; nil, the emitter
  // (0x474451) and then the sound (0x474497).
  expect(flip(0.25)).toEqual({ kinds: ['puffed', 'strained'], drawn: 1 })
  expect(flip(0.75)).toEqual({ kinds: [], drawn: 1 })
})

test('R3 the disguise\'s gesture farts green at its strain', { tag: '@nodata' }, () => {
  const pig = pigAt(0, 0)
  // Clip 81 at its own length, 51 frames here; the rest are filler.
  const clips = Array.from({ length: 82 }, () => ({ frameCount: 51 }))
  const heard: BattleEvent[] = []
  const hides = createHide(
    { pigs: () => [pig], objects: [], pickups: () => [], clips, claimId: () => 1, pose: POSE, random: () => 0, training: false },
    (event) => heard.push(event)
  )
  hides.begin(pig)
  for (let i = 0; i < 60; i++) hides.update(1 / CLIP_FPS, pig)
  // exe: effects/coloured-puffs.md — event 43 on clip 81, before the pig hides.
  expect(heard.map((one) => one.kind)).toEqual(['clip', 'puffed', 'strained', 'hid'])
  expect(puffsOf(heard, PuffId.Fart)).toHaveLength(1)
})

test('R4 the fart drifts back from a pig facing along x, and forward through one facing along z', { tag: '@nodata' }, () => {
  // exe: 0x47552B..0x475535 — the emitter's yaw is add − h, the defect: 0x800 for
  // h = 0, and for h = 0x400 the 0x400 the pig itself faces.
  expect(emitterYaw(0, RUMP.add)).toBe(0x800)
  expect(emitterYaw(0x400, RUMP.add)).toBe(0x400)
  const driftAt = (heading: number) => puffsOf(runMad(pigAt(0, 0, heading), draws(false, true)), PuffId.Fart)[0].drift
  expect(driftAt(FACING_X)).toEqual({ x: -10, y: 0, z: 0 })
  expect(driftAt(FACING_Z)).toEqual({ x: 0, y: 0, z: 10 })
})

test('R4 the ears\' streams cross over the head along x, go outward along z, fore and aft between', { tag: '@nodata' }, () => {
  // exe: 0x475644 — the ear at +70, on the pig's h + 0x400 side, adds 0xC00; the
  // one at −70 adds 0x400 (§ The drift is mirrored).
  const drifts = (heading: number) =>
    puffsOf(runMad(pigAt(0, 0, heading), draws(false, false)), PuffId.EarSteam).map((one) => one.drift)
  expect(EARS.map((ear) => ear.row.z)).toEqual([70, -70])
  // Facing +x, the +70 ear is on the +z side and its steam leaves along −z, past
  // the other ear.
  expect(drifts(FACING_X)).toEqual([
    { x: 0, y: 0, z: -10 },
    { x: 0, y: 0, z: 10 }
  ])
  // Facing +z, the +70 ear is on the −x side (h + 0x400 = 0x800) and its steam
  // leaves along −x, its own side.
  expect(drifts(FACING_Z)).toEqual([
    { x: -10, y: 0, z: 0 },
    { x: 10, y: 0, z: 0 }
  ])
  // At h = 0x200 the first leaves at 0xA00, straight back, and the second at
  // 0x200, straight ahead.
  expect(drifts(Math.PI / 4)).toEqual([
    { x: -7, y: 0, z: -7 },
    { x: 7, y: 0, z: 7 }
  ])
})

test('R4 the yaw is the one this frame\'s jitter leaves', { tag: '@nodata' }, () => {
  // exe: 0x46D2CD turns the pig before 0x46D2E1 asks its yaw; `Pig::Turn` takes its
  // argument off the yaw (ai/fire.md, 0x46AFA2..0x46AFB4). So −32 leaves a pig at
  // h = 0 on 0x20, and its snort goes there.
  const [jittered] = puffsOf(runMad(pigAt(0, 0, FACING_X), [roll(0, 0x40), roll(0, 16), roll(1, 16)]), PuffId.Snort)
  // 128·sin(0x20) is 6, and 6·20/256 cuts to nothing; its cosine's word is 127,
  // and 127·20/256 cuts to 9.
  expect(jittered.drift).toEqual({ x: 9, y: 0, z: 0 })
})

test('R1 R2 R3 five particles each, red or green, of twenty frames or seven', { tag: '@nodata' }, () => {
  // exe: effects/coloured-puffs.md § The particle — 0x3C03, 0x3C00 and 0x01E0 of
  // 0x48AC3A, and 0x11's age step 5 (0x48ACB6) against the type's 15.
  expect(PUFF_MOTES[PuffId.EarSteam].colour).toEqual([15, 0, 3])
  expect(PUFF_MOTES[PuffId.Snort].colour).toEqual([15, 0, 0])
  expect(PUFF_MOTES[PuffId.Fart].colour).toEqual([0, 15, 0])
  for (const { puff, life, effect } of [
    { puff: PuffId.EarSteam, life: 20, effect: 23 },
    { puff: PuffId.Snort, life: 7, effect: 10 },
    { puff: PuffId.Fart, life: 7, effect: 10 }
  ]) {
    const field = createEffectField(STILL)
    field.puff(puff, AT, AHEAD)
    const first = puffsUp(field)[0].slots[0]
    const counts: number[] = []
    let lived = 0
    let updates = 0
    while (field.all().length > 0) {
      field.update(FRAME_SECONDS)
      updates++
      const up = puffsUp(field).flatMap((one) => liveMotes(one.slots))
      if (up.includes(first)) lived = updates
      counts.push(up.length)
      expect(updates).toBeLessThan(40)
    }
    // exe: 0x488CA8 lays one, 0x48ABC3 one more at each of ticks 1..4, and the
    // first two come in the step that made it.
    expect(counts.slice(0, 4)).toEqual([2, 3, 4, 5])
    // exe: 0x48A783 — retired at 100, on its twentieth update or its seventh.
    expect(lived).toBe(life - 1)
    // exe: § The particle — "a 0x12 or 0x24 effect lasts about ten steps, and a
    // 0x11 about 23": the fifth is laid on tick 4.
    expect(updates).toBe(effect)
  }
})

test('R1 R2 R3 out 10 a frame, up faster and faster, swelling to 237.5 or 225', { tag: '@nodata' }, () => {
  // exe: effects/coloured-puffs.md § The particle, the table "out, up, size" of a
  // particle that does not jitter, at 640x480.
  const tables = [
    { puff: PuffId.EarSteam, rows: [[1, 10, 2, 12.5], [3, 30, 12, 37.5], [6, 60, 42, 75], [10, 100, 110, 125], [19, 190, 380, 237.5]] },
    { puff: PuffId.Snort, rows: [[1, 10, 2, 37.5], [3, 30, 12, 112.5], [6, 60, 42, 225]] },
    { puff: PuffId.Fart, rows: [[1, 10, 2, 37.5], [3, 30, 12, 112.5], [6, 60, 42, 225]] }
  ]
  for (const { puff, rows } of tables) {
    const field = createEffectField(STILL)
    field.puff(puff, AT, AHEAD)
    const first = puffsUp(field)[0].slots[0]
    let updates = 0
    for (const [update, out, up, size] of rows) {
      for (; updates < update; updates++) field.update(FRAME_SECONDS)
      expect([first.x - AT.x, AT.y - first.y, moteSprite(first, 480).width], `update ${update}`).toEqual([out, up, size])
    }
    // …and no bigger after: the next update is its last.
    expect(moteSize(first)).toBe(puff === PuffId.EarSteam ? 19 : 18)
  }
})

test('R1 R2 R3 it is added to the picture, dim from the first and fading to nothing', { tag: '@nodata' }, () => {
  // exe: effects/coloured-puffs.md § The particle, "at its first update" — each
  // channel × 8·(100 − age) >> 4, over 16, of 255.
  const shades: [PuffId, number[]][] = [
    [PuffId.EarSteam, [44, 0, 8]],
    [PuffId.Snort, [39, 0, 0]],
    [PuffId.Fart, [0, 39, 0]]
  ]
  for (const [puff, shade] of shades) {
    const field = createEffectField(STILL)
    field.puff(puff, AT, AHEAD)
    const first = puffsUp(field)[0].slots[0]
    field.update(FRAME_SECONDS)
    const sprite = moteSprite(first, 480)
    expect(sprite.colour.map((c) => Math.round(c * 255))).toEqual(shade)
  }
})

test('each particle jitters −5..+4 on every axis, three draws of the stream a frame', { tag: '@nodata' }, () => {
  for (const [draw, by] of [
    [0, -5],
    [1023 / 1024, 4]
  ]) {
    let drawn = 0
    const field = createEffectField(() => {
      drawn++
      return draw
    })
    field.puff(PuffId.Fart, AT, { x: 0, y: 0, z: 0 })
    const first = puffsUp(field)[0].slots[0]
    field.update(FRAME_SECONDS)
    // exe: 0x48A6D6..0x48A735 — `rand() % 1024 · 5 >> 9 − 5` an axis, +y up, and the
    // climb's 2 on top, every height whole (terrain/height.md).
    expect([first.x - AT.x, AT.y - first.y, first.z - AT.z]).toEqual([by, by + 2, by])
    // Init's particle and tick 1's, each stepped in the step that made the effect.
    expect(drawn).toBe(6)
  }
})
