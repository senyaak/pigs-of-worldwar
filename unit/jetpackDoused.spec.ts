// PHASE 002 (domain) — 50 JETPACK doused, on screen: what is drawn of a pack
// the water put out, of its smoke, and of the rocket's trail. Pure.
//
// Read in `weapons/jetpack-doused.md` § What is on screen while the pack sinks
// and `weapons/fire/rocket-trail.md` (the disasm repo, senyaak/pigs-disasm#243).
// Every number asserted here says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { flightFacing } from '../src/lib/game/flightFacing'
import { createJetpack } from '../src/lib/game/jetpack'
import type { PackState } from '../src/lib/game/jetpack'
import { MOTE_DEAD } from '../src/lib/game/motes'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { SINK_FADE, SOLID_ALPHA, packLook } from '../src/lib/game/packLook'
import {
  EXHAUST_BEHIND,
  EXHAUST_BELOW,
  EXHAUST_SMOKE,
  SMOKE_A_FRAME,
  advancePackSmoke,
  beginPackSmoke,
  exhaustAt
} from '../src/lib/game/packSmoke'
import type { PackFrame, PackSmoke } from '../src/lib/game/packSmoke'
import { PUFF_14, TRAIL_14, TrailId, advanceTrail, hangTrail, trailSpent } from '../src/lib/game/trail'
import { SINK_FRAMES, SINK_STEP } from '../src/lib/game/waterSink'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { TerrainQuery } from '../src/lib/game/terrain'
import type { BattleEvent } from '../src/lib/game/events'
import { canopyOver } from './canopyFixture'
import { terrain } from './fixture'

/** 45° in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
const COMMANDO = 4
/** No jitter: `rand() % 1024 · j >> 9 − j` at a draw of exactly half is 0. */
const STILL = (): number => 0.5

const commando = (): { pig: Pig; pigs: Pig[] } => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: COMMANDO }]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  return { pig: pigs[0], pigs }
}

const rig = (pigs: Pig[], query: TerrainQuery) => {
  const events: BattleEvent[] = []
  const jetpack = createJetpack(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query,
      mines: { tread: () => false },
      knock: () => {},
      obstacles: NO_OBSTACLES,
      crates: { touching: () => null, touched: () => {} },
      canopy: canopyOver(query)
    },
    (event) => events.push(event)
  )
  return { jetpack, events, frame: (): void => jetpack.update(FRAME_SECONDS) }
}

/** Flat ground at 0 whose far half, z past 6000, is water: the take-off is on
 * dry land and the ride comes down plunging into the water. */
const lake = (): TerrainQuery => terrain(() => 0, (_x, z) => (z > 6000 ? { type: TILE_WATER | 4 } : {}))

/** Water over flat ground at 0, everywhere: a pack let go high up comes back
 * down into it (the take-off, in the water too, climbs away from the surface). */
const sea = (): TerrainQuery => terrain(() => 0, () => ({ type: TILE_WATER | 4 }))

const sinking = (pack: PackState | null): boolean => pack !== null && pack.sinking > 0

/** Ride a pack from (0, 0) until the water puts it out. */
const rideIntoWater = () => {
  const { pig, pigs } = commando()
  const rigged = rig(pigs, lake())
  rigged.jetpack.begin(pig, AIM_45)
  for (let k = 0; k < 2000 && !sinking(rigged.jetpack.state().pack); k++) rigged.frame()
  return { ...rigged, pig }
}

/** Ride a pack up, let go of it high, and step until the water puts it out. */
const letGoIntoWater = () => {
  const { pig, pigs } = commando()
  const rigged = rig(pigs, sea())
  rigged.jetpack.begin(pig, AIM_45)
  while (!(rigged.jetpack.bailable() && pig.position.y < -2000)) rigged.frame()
  expect(rigged.jetpack.bail()).toBe(true)
  let before: PackState | null = rigged.jetpack.state().pack
  for (let k = 0; k < 2000 && !sinking(rigged.jetpack.state().pack); k++) {
    before = rigged.jetpack.state().pack
    rigged.frame()
  }
  return { ...rigged, pig, before }
}

/** What a frame of the pack hands its exhaust, as the renderer hands it. */
const frameOf = (pack: PackState | null): PackFrame | null => {
  if (pack === null) return null
  const look = packLook(pack)
  return {
    at: { x: pack.x, y: pack.y, z: pack.z },
    launch: pack.launch,
    velocity: { x: pack.vx, y: pack.vy, z: pack.vz },
    sparking: look.sparking,
    smoking: look.smoking
  }
}

test('R1 a ridden pack the water puts out is not drawn while it sinks', { tag: '@nodata' }, () => {
  const { jetpack, frame } = rideIntoWater()
  const doused = jetpack.state().pack
  if (doused === null || doused.sinking === 0) throw new Error('the pack was not doused')
  // exe: weapons/jetpack-doused.md, 0x432557 — kind 47's constructor arm
  // clears the draw flag `[obj+0x30]`, and the douse arm 0x437CCE..0x437E58
  // never writes it: the only store that sets it again is the let-go's
  // (0x435DE9). So a pack ridden into the water is never drawn on its own.
  expect(doused.cut, 'the douse is not a let-go').toBe(false)
  while (jetpack.state().pack !== null) {
    const pack = jetpack.state().pack
    if (pack === null) break
    const look = packLook(pack)
    expect(look.drawn).toBe(false)
    // exe: 0x45E343..0x45E34B — no shadow while doused; and 0x435E1B, the
    // let-go alone, hangs the rocket's trail: a ridden pack has none.
    expect(look.shadow).toBe(false)
    expect(look.trailing).toBe(false)
    frame()
  }
})

test('R1 the ridden pack doused: its grey jet stops, its dark smoke follows it down 25 frames from 150 below the contact, then fades in 20', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const { jetpack, frame } = rig(pigs, lake())
  jetpack.begin(pig, AIM_45)
  const smoke: PackSmoke = beginPackSmoke()
  // The ride: both effects on the pack lay theirs.
  for (let k = 0; k < 2000 && !sinking(jetpack.state().pack); k++) {
    advancePackSmoke(smoke, frameOf(jetpack.state().pack), STILL)
    frame()
  }
  const contact = jetpack.state().pack
  if (contact === null || contact.sinking !== SINK_FRAMES) throw new Error('the pack was not doused')
  expect(smoke.sparks.length).toBeGreaterThan(0)
  // exe: 0x437E0B..0x437E29 — the douse finishes the first effect parented to
  // the pack; on a ridden pack that is 0x21, the grey jet (0x488D58 builds
  // 0x22 inside 0x21's Init, and Init appends to the chain's end,
  // 0x487CEF..0x487D0D). Its particles go with it (0x48CC80).
  const look = packLook(contact)
  expect([look.sparking, look.smoking]).toEqual([false, true])
  // exe: 0x48A5E1..0x48A62D — 0x22 stays parented, placed at the pack plus
  // its fixed offset every frame: 150 below (0x432547) and 100 off along the
  // launch heading (0x432510), from the pack's point at the contact.
  const start = exhaustAt({ x: contact.x, y: contact.y, z: contact.z }, contact.launch)
  expect(start.y - contact.y).toBe(EXHAUST_BELOW)
  expect(Math.hypot(start.x - contact.x, start.z - contact.z)).toBeCloseTo(EXHAUST_BEHIND, 9)
  advancePackSmoke(smoke, frameOf(contact), STILL)
  expect(smoke.sparks).toEqual([])
  // exe: 0x48AD9D — four type-0x18 a frame along the way it came; the sink
  // lowers the pack 0x20 a frame (0x435FCA) for its 25 frames (0x437D34), so
  // they go down a vertical line under the contact.
  for (let k = 1; k < SINK_FRAMES; k++) {
    frame()
    const pack = jetpack.state().pack
    if (pack === null) throw new Error(`gone after ${k} frames`)
    advancePackSmoke(smoke, frameOf(pack), STILL)
    // Laid this frame: the ones aged once — the arm lays before the particle
    // loop ages them (0x48A68F, 0x48A6AB), so a fresh one ends its frame at
    // type 0x18's age step.
    const fresh = smoke.smoke.filter((one) => one.age === EXHAUST_SMOKE.ageStep)
    expect(fresh).toHaveLength(SMOKE_A_FRAME)
    expect(fresh.every((one) => one.kind === EXHAUST_SMOKE)).toBe(true)
    expect(fresh.at(-1)).toMatchObject({ x: start.x, y: start.y + k * SINK_STEP, z: start.z })
    expect(smoke.sparks).toEqual([])
  }
  // exe: 0x435FF0, 0x43614C — the pack is gone; 0x48A607 parks 0x22 (`[+0xA0]`
  // = 3), and the update returns on 3 (0x48A9A4): nothing more is laid.
  frame()
  expect(jetpack.state().pack).toBeNull()
  const left = smoke.smoke.length
  advancePackSmoke(smoke, frameOf(jetpack.state().pack), STILL)
  expect(smoke.smoke.length).toBeLessThanOrEqual(left)
  // exe: 0x48A780..0x48A791 — type 0x18 ages 5 a frame: twenty frames, and
  // the last one laid is gone.
  expect(MOTE_DEAD / EXHAUST_SMOKE.ageStep).toBe(20)
  for (let k = 1; k < 20; k++) advancePackSmoke(smoke, null, STILL)
  expect(smoke.smoke).toEqual([])
})

test('R2 a pack let go, then doused: drawn, sliding straight down unturned, fading from half to nothing, no shadow', { tag: '@nodata' }, () => {
  const { jetpack, frame, before } = letGoIntoWater()
  const doused = jetpack.state().pack
  if (doused === null || doused.sinking !== SINK_FRAMES || before === null) throw new Error('the pack let go was not doused')
  // exe: weapons/jetpack-doused.md § A pack let go, then doused — nothing in
  // the douse's test reads the owner (0x437C74..0x437CC8), and the draw flag
  // is 1 since the let-go (0x435DE9).
  expect(doused.cut).toBe(true)
  const pose = flightFacing(before.vx, before.vy, before.vz)
  expect(pose).not.toBeNull()
  for (let k = SINK_FRAMES; k > 0; k--) {
    const pack = jetpack.state().pack
    if (pack === null) throw new Error(`gone with ${k} frames to go`)
    const look = packLook(pack)
    expect(look.drawn).toBe(true)
    // exe: 0x45E1DD..0x45E1F7 — while `[+0x84]` is set the alpha is
    // `[+0x86]` · 5 in place of 0xFF (0x45E1D2): 125 at the douse, five less
    // a frame.
    expect(look.alpha).toBe(k * SINK_FADE)
    // exe: 0x45E343..0x45E34B — no shadow.
    expect(look.shadow).toBe(false)
    // exe: 0x4A9EE0 stills it at the douse and the sinking frames return
    // before kind 47's turn to its movement (0x435FEA, 0x435FFA): no move to
    // turn it by, so it keeps the pose of its last move before the water
    // (three/noseAlong.ts keeps a pose on no movement)…
    expect(flightFacing(pack.vx, pack.vy, pack.vz)).toBeNull()
    // …and slides straight down (0x435FCA).
    expect([pack.x, pack.z]).toEqual([doused.x, doused.z])
    expect(pack.y - doused.y).toBe((SINK_FRAMES - k) * SINK_STEP)
    frame()
  }
  expect(jetpack.state().pack).toBeNull()
  expect([SOLID_ALPHA, SINK_FRAMES * SINK_FADE]).toEqual([0xff, 125])
})

test('R2 a pack let go, then doused: its dark smoke is finished and the rocket trail rides it down', { tag: '@nodata' }, () => {
  const { jetpack, frame } = letGoIntoWater()
  const doused = jetpack.state().pack
  if (doused === null || doused.sinking === 0) throw new Error('the pack let go was not doused')
  // exe: 0x435DF8 finished 0x21 at the let-go and 0x435E1B hung 0x14 after
  // 0x22, so the douse's 0x437E0B finishes 0x22; 0x14 stays on the pack.
  const look = packLook(doused)
  expect([look.sparking, look.smoking, look.trailing]).toEqual([false, false, true])
  const at = frameOf(doused)
  if (at === null) throw new Error('no frame for the doused pack')
  const smoke = beginPackSmoke()
  advancePackSmoke(smoke, { ...at, at: { x: doused.x, y: doused.y - 100, z: doused.z }, smoking: true }, STILL)
  advancePackSmoke(smoke, { ...at, smoking: true }, STILL)
  expect(smoke.smoke.length).toBeGreaterThan(0)
  // 0x48CC80: a finished effect is deleted, its particles with it, and lays
  // nothing more.
  advancePackSmoke(smoke, at, STILL)
  expect(smoke.smoke).toEqual([])
  // exe: 0x48ACFE — the trail lays two a frame down the pack's way.
  const trail = hangTrail(TRAIL_14, doused)
  for (let k = 1; k < SINK_FRAMES; k++) {
    frame()
    const pack = jetpack.state().pack
    if (pack === null) throw new Error(`gone after ${k} frames`)
    advanceTrail(trail, pack, STILL)
    // The two this frame: halfway down the 0x20 the sink took (0x435FCA), and
    // where the pack is now.
    expect(trail.motes.slice(-TRAIL_14.count).map((one) => [one.x, one.y, one.z])).toEqual([
      [doused.x, doused.y + (k - 0.5) * SINK_STEP, doused.z],
      [doused.x, doused.y + k * SINK_STEP, doused.z]
    ])
  }
})

test('R3 the 0x14 trail lays two grey type-0x14 puffs a frame, halfway and where it is now', { tag: '@nodata' }, () => {
  // exe: weapons/fire/rocket-trail.md — the update indexes its map from id 2
  // (0x48A9BD): id 0x14 → slot 9 → 0x48ACFE.
  expect(TRAIL_14.id).toBe(TrailId.Rocket)
  expect(TrailId.Rocket).toBe(0x14)
  expect(TRAIL_14.count).toBe(2)
  // exe: 0x486EEB — type 0x14: grey 0x4210, size 2, growth 6, age step 8,
  // jitter 30, no gravity, brightness 16 (0x486EEB..0x486F07).
  expect(TRAIL_14.puff).toBe(PUFF_14)
  expect(PUFF_14).toEqual({ type: 0x14, size: 2, growth: 6, ageStep: 8, jitter: 30, gravity: 0, colour: [16, 16, 16], brightness: 16 })
  // The frame it is hung there is no way come yet: only Init's one type-0x14
  // particle where it is born (0x488CCC).
  const trail = hangTrail(TRAIL_14, { x: 0, y: 0, z: 0 })
  expect(trail.motes.map((one) => [one.x, one.y, one.z, one.kind.type])).toEqual([[0, 0, 0, 0x14]])
  advanceTrail(trail, { x: 600, y: -300, z: 40 }, STILL)
  // exe: 0x48AD19..0x48AD72 — one at (last + now) / 2; 0x48AD93 — one at now.
  expect(trail.motes.slice(1).map((one) => [one.x, one.y, one.z])).toEqual([
    [300, -150, 20],
    [600, -300, 40]
  ])
  // Still: type 0x14 carries no velocity; the arm runs before the particle
  // loop (0x48A68F, 0x48A6AB), so a puff is aged the frame it is laid.
  expect(trail.motes.slice(1).map((one) => [one.dx, one.dy, one.dz, one.age])).toEqual([
    [0, 0, 0, 8],
    [0, 0, 0, 8]
  ])
  advanceTrail(trail, { x: 1200, y: -600, z: 80 }, STILL)
  expect(trail.motes).toHaveLength(5)
  // Gone: nothing more laid, and the last ones age out — age step 8 against
  // the 100 a particle dies at (0x48A783): drawn at 8, 16 … 96, twelve frames.
  for (let k = 0; k < 11; k++) advanceTrail(trail, null, STILL)
  expect(trailSpent(trail)).toBe(false)
  advanceTrail(trail, null, STILL)
  expect(trailSpent(trail)).toBe(true)
})

test('R3 the 0x14 trail shakes 30 a frame on each axis', { tag: '@nodata' }, () => {
  // exe: 0x48A6D6 — `rand() % 1024 · j >> 9 − j` on each axis: a draw of 0 is
  // −30, of the top is +29.
  const trail = hangTrail(TRAIL_14, { x: 0, y: 0, z: 0 })
  advanceTrail(trail, { x: 600, y: 0, z: 0 }, () => 0)
  expect(trail.motes.slice(1).map((one) => [one.x, one.z])).toEqual([
    [270, -30],
    [570, -30]
  ])
})
