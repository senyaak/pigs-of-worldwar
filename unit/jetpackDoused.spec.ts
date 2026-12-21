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
import { ARMING_FRAMES, PACK_GRAVITY, THRUST, createJetpack } from '../src/lib/game/jetpack'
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
import { toExeY } from '../src/lib/game/terrain'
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

const sinking = (pack: PackState | null): boolean => pack !== null && pack.doused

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
  if (doused === null || !doused.doused) throw new Error('the pack was not doused')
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
  if (contact === null || contact.sinking !== SINK_FRAMES - 1) throw new Error('the pack was not doused')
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
  if (doused === null || doused.sinking !== SINK_FRAMES - 1 || before === null) throw new Error('the pack let go was not doused')
  // exe: weapons/jetpack-doused.md § A pack let go, then doused — nothing in
  // the douse's test reads the owner (0x437C74..0x437CC8), and the draw flag
  // is 1 since the let-go (0x435DE9).
  expect(doused.cut).toBe(true)
  const pose = flightFacing(before.vx, before.vy, before.vz)
  expect(pose).not.toBeNull()
  for (let k = SINK_FRAMES - 1; k >= 0; k--) {
    const pack = jetpack.state().pack
    if (pack === null) throw new Error(`gone with ${k} frames to go`)
    const look = packLook(pack)
    expect(look.drawn).toBe(true)
    // exe: 0x45E1DD..0x45E1F7 — while `[+0x84]` is set the alpha is
    // `[+0x86]` · 5 in place of 0xFF (0x45E1D2): the douse sets 25
    // (0x437D3B) and its own step's update already counts one off
    // (0x435FA1), so the first picture has 120, five less a step, and the
    // last, S24's with the counter at nought, 0.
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
    expect(pack.y - doused.y).toBe((SINK_FRAMES - 1 - k) * SINK_STEP)
    frame()
  }
  expect(jetpack.state().pack).toBeNull()
  expect([SOLID_ALPHA, (SINK_FRAMES - 1) * SINK_FADE]).toEqual([0xff, 120])
})

test('R2 a pack let go, then doused: its dark smoke is finished and the rocket trail rides it down', { tag: '@nodata' }, () => {
  const { jetpack, frame } = letGoIntoWater()
  const doused = jetpack.state().pack
  if (doused === null || !doused.doused) throw new Error('the pack let go was not doused')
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

// ——— #675: the doused jetpack as the exe draws it
// (`weapons/jetpack-doused.md`, senyaak/pigs-disasm#308 and #411). ———

/** The aim's range for 50, 0x200..0x3FF (0x46A840..0x46A88A). */
const AIM_TOP = 0x3ff

test('#675 R1 a let-go pack that comes down on water is always doused, never skims', { tag: '@nodata' }, () => {
  // exe: weapons/jetpack-doused.md § A pack let go always douses — every
  // let-go age from 6 to 199 at the aim's pitches 0x200..0x3FF: the let-go's
  // 17 a frame, the thrust to age 59 and gravity never bring the speed of 150
  // flat that the skim needs (0x437C8C / 0x437C92 → 0x437CCE), so the skim
  // arm 0x437E5D is never its path.
  const query = sea()
  let doused = 0
  /** Every flight that broke the rule, said; plain checks inside the sweep,
   * one assertion over them at the end. */
  const faults: string[] = []
  for (let aim = AIM_45; aim <= AIM_TOP; aim += 0x20) {
    for (let age = ARMING_FRAMES + 1; age < 200; age++) {
      const { pig, pigs } = commando()
      const { jetpack, frame } = rig(pigs, query)
      jetpack.begin(pig, aim)
      const flying = (): boolean => {
        const pack = jetpack.state().pack
        return pack !== null && !pack.doused && pack.age < age
      }
      while (flying()) frame()
      // The ride came down before this age: no later one is let go either.
      if (!jetpack.bail()) break
      let last = jetpack.state().pack as PackState
      for (let k = 0; k < 2000; k++) {
        frame()
        const now = jetpack.state().pack
        if (now === null) {
          // It ended on dry ground: off the map's water (past its edge).
          if (query.isWater(last.x, last.z)) faults.push(`aim ${aim}, let go at ${age}: ended on water undoused`)
          break
        }
        if (now.doused) {
          doused++
          break
        }
        // A skim kicks it straight up by a fifth of its speed (0x437EEA), at
        // least 30 against the most the thrust takes off a frame's gravity.
        if (now.vy - last.vy < PACK_GRAVITY - THRUST) faults.push(`aim ${aim}, let go at ${age}: skimmed at age ${now.age}`)
        last = now
      }
    }
  }
  expect(faults).toEqual([])
  expect(doused).toBeGreaterThan(0)
})

test('#675 the water catches the pack with its deepest corner at the water line: a ridden pack 62 to 71.2 over it', { tag: '@nodata' }, () => {
  // exe: weapons/jetpack-doused.md § Where the pack stands at the douse — the
  // physics step's landscape phase hands the pack's box, 64 × 128 × 64 along
  // its last move (0x4322A2), to the heightfield's 0x40E6D0, which lifts it
  // straight up by its deepest corner's depth less 1 (0x40E875..0x40E8C2):
  // that corner 1 to 2 under the surface, the centre 62.5 to 71.2 over it on
  // the exe's ride angles, down to 64 − 2 for a fall straight down, whatever
  // the speed. Here every pitch of the aim, taken back by the first sink
  // frame the douse's step runs (0x435FCA).
  const query = sea()
  for (let aim = AIM_45; aim <= AIM_TOP; aim += 0x10) {
    const { pig, pigs } = commando()
    const { jetpack, frame } = rig(pigs, query)
    jetpack.begin(pig, aim)
    for (let k = 0; k < 2000 && !sinking(jetpack.state().pack); k++) frame()
    const pack = jetpack.state().pack
    if (pack === null || !pack.doused) throw new Error(`aim ${aim}: not doused`)
    const over = toExeY(query.surface(pack.x, pack.z) - (pack.y - SINK_STEP))
    expect(over, `aim ${aim}`).toBeGreaterThanOrEqual(64 - 2)
    expect(over, `aim ${aim}`).toBeLessThanOrEqual(71.2)
  }
})

/** The puffs 0x22 lays a step, for a pack ridden into the lake: the step's
 * fresh ones, aged once (the arm lays before the loop ages, 0x48A68F), from
 * the douse's step S0 on; and the step the last of them is gone. */
const columnOfRide = () => {
  const { pig, pigs } = commando()
  const query = lake()
  const { jetpack, frame } = rig(pigs, query)
  jetpack.begin(pig, AIM_45)
  const smoke: PackSmoke = beginPackSmoke()
  for (let k = 0; k < 2000 && !sinking(jetpack.state().pack); k++) {
    advancePackSmoke(smoke, frameOf(jetpack.state().pack), STILL)
    frame()
  }
  const contact = jetpack.state().pack
  if (contact === null) throw new Error('the pack was not doused')
  const surface = query.surface(contact.x, contact.z)
  const laid: number[][] = []
  let gone = -1
  for (let step = 0; step < 80; step++) {
    if (step > 0) frame()
    const pack = jetpack.state().pack
    advancePackSmoke(smoke, frameOf(pack), STILL)
    if (pack !== null) {
      // Depth under the surface, in the exe's doubled units.
      laid.push(smoke.smoke.filter((one) => one.age === EXHAUST_SMOKE.ageStep).map((one) => toExeY(one.y - surface)))
    }
    if (pack === null && smoke.smoke.length === 0) {
      gone = step
      break
    }
  }
  return { laid, gone }
}

test('#675 R2 the ridden pack doused: its dark smoke 0x22 is gone 43 steps after the douse', { tag: '@nodata' }, () => {
  const { laid, gone } = columnOfRide()
  // exe: weapons/jetpack-doused.md § When 0x22 is deleted, step by step — the
  // pack is up and sinking S0..S24, so 0x22 lays its four a step through S24
  // (0x48AD9D); S25 deletes the pack and 0x22 parks (0x48A5FB, 0x48A607);
  // the S24 puffs, aged 5 a step from 5, reach 100 at S43 (0x48A77F..0x48A788)
  // and the last one's death finishes 0x22 (0x48CB6E → 0x48CC80).
  expect(laid).toHaveLength(SINK_FRAMES)
  expect(laid.every((step) => step.length === SMOKE_A_FRAME)).toBe(true)
  expect(gone).toBe(43)
})

test('#675 R4 the dark column starts about 120 under the water, and its first 10 frames lie over a grid 384 down, 6 over one 256 down', { tag: '@nodata' }, () => {
  const { laid } = columnOfRide()
  // exe: weapons/jetpack-doused.md § Where the dark column lies — 0x22 at the
  // pack plus (dx, −150, dz) (0x48A3D0), the pack caught 62.5..71.2 over the
  // surface and sunk its first 32 in S0: S0's puffs run down to 111..120
  // under the surface, S1's from 119..128, 8 apart, and S24's last at 879..888.
  // (The exe's numbers for the ride's 1°..28°; a fall straight down, as here,
  // sits at their shallow end.)
  const s0 = laid[0].at(-1) as number
  expect(s0).toBeGreaterThanOrEqual(111)
  expect(s0).toBeLessThanOrEqual(120)
  expect(laid[1][0]).toBeGreaterThanOrEqual(119)
  expect(laid[1][0]).toBeLessThanOrEqual(128)
  expect(laid[1][1] - laid[1][0]).toBe(8)
  expect(laid[SINK_FRAMES - 1].at(-1) as number).toBeGreaterThanOrEqual(879)
  expect(laid[SINK_FRAMES - 1].at(-1) as number).toBeLessThanOrEqual(888)
  // exe: § How much of that line the water shows — a puff is drawn at its own
  // depth, z-tested, after the depth-writing grid (dll 0x10003505, 0x489DA4):
  // over a grid 384 under the surface (most maps' open water) the first 37 or
  // 38 of the 100 puffs, laid at S0..S9; over one 256 under, 21 or 22, S0..S5.
  const over = (grid: number): number[] => laid.flatMap((step) => step).filter((depth) => depth < grid)
  /** The last step any of whose puffs lies over the grid. */
  const lastOver = (grid: number): number => {
    let last = -1
    laid.forEach((step, k) => {
      if (step.some((depth) => depth < grid)) last = k
    })
    return last
  }
  expect([37, 38]).toContain(over(384).length)
  expect(lastOver(384)).toBe(9)
  expect([21, 22]).toContain(over(256).length)
  expect(lastOver(256)).toBe(5)
})

test('#675 R3 a pack let go, then doused: its dark trail goes in the splash step, its 0x14 trail 36 steps later', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const { jetpack, frame } = rig(pigs, sea())
  jetpack.begin(pig, AIM_45)
  const smoke: PackSmoke = beginPackSmoke()
  while (!(jetpack.bailable() && pig.position.y < -2000)) {
    advancePackSmoke(smoke, frameOf(jetpack.state().pack), STILL)
    frame()
  }
  expect(jetpack.bail()).toBe(true)
  const trail = hangTrail(TRAIL_14, jetpack.state().pack as PackState)
  for (let k = 0; k < 2000 && !sinking(jetpack.state().pack); k++) {
    advancePackSmoke(smoke, frameOf(jetpack.state().pack), STILL)
    advanceTrail(trail, jetpack.state().pack, STILL)
    frame()
  }
  expect(smoke.smoke.length, 'the dark trail laid along the flight').toBeGreaterThan(0)
  // S0, the douse's step: exe: weapons/jetpack-doused.md § A pack let go, then
  // doused — the douse finishes 0x22 from the pump, before the walk
  // (0x437E0B..0x437E29 → 0x48CC80), and the walk deletes it that same step
  // (0x4A8985..0x4A899F): its whole trail vanishes with the splash.
  advancePackSmoke(smoke, frameOf(jetpack.state().pack), STILL)
  advanceTrail(trail, jetpack.state().pack, STILL)
  expect(smoke.smoke).toEqual([])
  // exe: the same § — 0x14 rides the pack down S0..S24 (0x48ACFE), parks at
  // S25 with it, and its S24 particles, aged 8 a step from 8, reach 100 at
  // S36: deleted 36 steps after the douse.
  for (let step = 1; step < 36; step++) {
    frame()
    advanceTrail(trail, jetpack.state().pack, STILL)
    expect(trailSpent(trail), `S${step}`).toBe(false)
  }
  frame()
  advanceTrail(trail, jetpack.state().pack, STILL)
  expect(trailSpent(trail)).toBe(true)
})
