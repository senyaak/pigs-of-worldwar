// PHASE 002 (domain) — 50 JETPACK on screen: the ride's camera, the exhaust,
// the pack let go and its burst. Pure.
//
// Read in `weapons/jetpack.md`, `weapons/missiles.md` § Camera mode 0x0A and
// `effects/jetpack-exhaust.md` (the disasm repo). Every number asserted here
// says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { JETPACK_EFFECT_ID } from '../src/lib/game/blast'
import { createEffectField } from '../src/lib/game/effectField'
import { BAZOOKA_EFFECT, JETPACK_EFFECT } from '../src/lib/game/effects'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import {
  JET_AHEAD,
  JET_CAMERA_MODE,
  JET_CEILING,
  JET_PITCH,
  JET_RANGE,
  JET_SWING,
  JET_TURN,
  jetView
} from '../src/lib/game/jetCamera'
import { LAUNCH_SPEED, LET_GO_SPEED, PilotPhase, createJetpack } from '../src/lib/game/jetpack'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import {
  EXHAUST_BEHIND,
  EXHAUST_BELOW,
  EXHAUST_SMOKE,
  EXHAUST_SPARK,
  LET_GO_PUFF,
  PUFF_COUNT,
  SMOKE_A_FRAME,
  SPARKS_A_FRAME,
  SPARK_DROP,
  advancePackSmoke,
  beginPackSmoke,
  exhaustAt,
  letGoPuff
} from '../src/lib/game/packSmoke'
import type { PackFrame } from '../src/lib/game/packSmoke'
import { MOTE_DEAD, moteWidth } from '../src/lib/game/motes'
import type { Mote, MoteKind } from '../src/lib/game/motes'
import { moteSprite } from '../src/renderer/src/three/moteSprite'
import { PROJECTILE_MODEL, SPAWNED_MODELS } from '../src/lib/game/ammo'
import { fromExeY } from '../src/lib/game/terrain'
import type { BattleEvent } from '../src/lib/game/events'
import { canopyOver } from './canopyFixture'
import { terrain } from './fixture'
import { carried } from './loneEffect'

const DEG = Math.PI / 180
/** 45° in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
/** No jitter: `rand() % 1024 · j >> 9 − j` at a draw of exactly half is 0. */
const STILL = (): number => 0.5

const commando = (): { pig: Pig; pigs: Pig[] } => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: 4 }]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  return { pig: pigs[0], pigs }
}

const rig = (pigs: Pig[]) => {
  const events: BattleEvent[] = []
  const jetpack = createJetpack(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      mines: { tread: () => false },
      knock: () => {},
      obstacles: NO_OBSTACLES,
      crates: { touching: () => null, touched: () => {} },
      canopy: canopyOver(terrain(() => 0))
    },
    (event) => events.push(event)
  )
  return { jetpack, events, frame: (): void => jetpack.update(FRAME_SECONDS) }
}

test('R1 the ride is mode 0x0A: 5000 out, 45° above, 45° round, looking 1024 ahead', { tag: '@nodata' }, () => {
  // exe: weapons/jetpack.md, 0x47C857..0x47C86D — `SetMode(0x0A, 0)` on the PIG.
  expect(JET_CAMERA_MODE).toBe(0x0a)
  // exe: weapons/missiles.md § Camera mode 0x0A — row 0x0A at 0x4D9564 is
  // 5000, 512, 3584.
  expect([JET_RANGE, JET_CEILING, JET_SWING]).toEqual([5000, 512, 3584])
  // exe: 0x4A0926 — column 1 is the elevation ceiling, 0x400 is level, so
  // (0x400 − 512) of 4096: 45°.
  expect(JET_PITCH / DEG).toBeCloseTo(45, 9)
  // exe: 0x4A457F..0x4A4590 — column 2 plus the subject's yaw is the yaw
  // target: the heading less 512, 45° round (the side: three/chase.ts MELEE_TURN).
  expect(JET_TURN / DEG).toBeCloseTo(45, 9)
  // exe: 0x4A4486 — the look point is 0x400 ahead along the subject's heading.
  expect(JET_AHEAD).toBe(1024)
  const at = { x: 100, y: 2000, z: -300 }
  const heading = 30 * DEG
  const { eye, look } = jetView(at, heading)
  expect(Math.hypot(look.x - at.x, look.z - at.z)).toBeCloseTo(1024, 6)
  expect(Math.atan2(look.x - at.x, look.z - at.z) / DEG).toBeCloseTo(30, 6)
  // The distance spring holds the separation to the look point, height included.
  expect(Math.hypot(eye.x - look.x, eye.y - look.y, eye.z - look.z)).toBeCloseTo(5000, 6)
  // 45° up…
  expect((eye.y - look.y) / Math.hypot(eye.x - look.x, eye.z - look.z)).toBeCloseTo(1, 9)
  // …and behind, 45° round off straight behind.
  expect(Math.atan2(look.x - eye.x, look.z - eye.z) / DEG).toBeCloseTo(75, 6)
})

test('R1 the take-off hands the camera the pig: the snapshot names it riding', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const { jetpack } = rig(pigs)
  expect(jetpack.state().pilot).toBeNull()
  jetpack.begin(pig, AIM_45)
  // exe: 0x47C857 — the subject is the pig (0x49EC20(pig)), from the take-off.
  expect(jetpack.state().pilot).toEqual({ pig: pig.id, phase: PilotPhase.Riding })
  // …and the pack is not drawn on its own while ridden (0x432557, [+0x30] = 0).
  expect(jetpack.state().pack?.cut).toBe(false)
})

test('R2 the exhaust hangs 150 below and 100 behind the LAUNCH heading', { tag: '@nodata' }, () => {
  // exe: effects/jetpack-exhaust.md — 0x44E620(map, −100, yaw) at 0x432510,
  // y −150 at 0x432547, and the rotate byte 0 (0x4878D5, 0x48A428).
  expect(EXHAUST_BEHIND).toBe(100)
  expect(EXHAUST_BELOW).toBe(fromExeY(150))
  const at = exhaustAt({ x: 0, y: -1000, z: 0 }, 90 * DEG)
  expect(at.x).toBeCloseTo(-100, 9)
  expect(at.z).toBeCloseTo(0, 9)
  // Below is +y in game space (Y-down).
  expect(at.y).toBe(-1000 + fromExeY(150))
})

test('R2 the exhaust lays six grey and four dark a frame, and moves with the pack', { tag: '@nodata' }, () => {
  // exe: effects/jetpack-exhaust.md — type 0x17 (0x486F2D): size 2, growth −2,
  // age step 10, jitter 10, grey; type 0x18 (0x486F16): size 2, growth 4, age
  // step 5, jitter 20, (5,5,5); brightness a10 16 on both.
  expect(EXHAUST_SPARK).toEqual({ type: 0x17, size: 2, growth: -2, ageStep: 10, jitter: 10, gravity: 0, colour: [16, 16, 16], brightness: 16 })
  expect(EXHAUST_SMOKE).toEqual({ type: 0x18, size: 2, growth: 4, ageStep: 5, jitter: 20, gravity: 0, colour: [5, 5, 5], brightness: 16 })
  // exe: 0x48AF3C six, 0x48ADC1 four.
  expect([SPARKS_A_FRAME, SMOKE_A_FRAME]).toEqual([6, 4])
  const smoke = beginPackSmoke()
  const pack = (x: number): PackFrame => ({ at: { x, y: -1000, z: 0 }, launch: 0, velocity: { x: 0, y: 0, z: 0 }, sparking: true, smoking: true })
  // The first frame has nothing to lay along.
  advancePackSmoke(smoke, pack(0), STILL)
  expect([smoke.sparks.length, smoke.smoke.length]).toEqual([0, 0])
  advancePackSmoke(smoke, pack(600), STILL)
  expect([smoke.sparks.length, smoke.smoke.length]).toEqual([6, 4])
  // Laid along the way it came, the last at where the exhaust now is — the
  // grey ones short of it by their own drop (0x48AEFF, `+ 100` on the step).
  expect(smoke.smoke.map((one) => one.x)).toEqual([150, 300, 450, 600])
  expect(smoke.sparks.map((one) => one.x)).toEqual([100, 200, 300, 400, 500, 600])
  // exe: 0x48AF30 — the grey ones are thrown 100 a frame DOWN (+y here); the
  // dark ones stand still (0x48AE1F..0x48AE2F).
  expect(smoke.sparks.every((one) => one.dy === SPARK_DROP)).toBe(true)
  expect(smoke.smoke.every((one) => one.dx === 0 && one.dy === 0 && one.dz === 0)).toBe(true)
  const y = smoke.sparks[0].y
  advancePackSmoke(smoke, pack(600), STILL)
  expect(smoke.sparks[0].y).toBe(y + SPARK_DROP)
  // Ten frames for the grey (age step 10), twenty for the dark (5). Each
  // frame's are aged the frame they are laid (0x48A68F before 0x48A6AB), so
  // after seven more the first frame's six are at 90, the second's at 80; a
  // step more and the first six are dead (age 100), and one more takes the
  // rest.
  for (let n = 0; n < 7; n++) advancePackSmoke(smoke, null, STILL)
  expect(smoke.sparks.map((one) => one.age)).toEqual([90, 90, 90, 90, 90, 90, 80, 80, 80, 80, 80, 80])
  advancePackSmoke(smoke, null, STILL)
  expect(smoke.sparks).toHaveLength(6)
  advancePackSmoke(smoke, null, STILL)
  expect(smoke.sparks).toHaveLength(0)
  expect(smoke.smoke.length).toBeGreaterThan(0)
  for (let n = 0; n < 10; n++) advancePackSmoke(smoke, null, STILL)
  expect(smoke.smoke).toHaveLength(0)
  expect(MOTE_DEAD).toBe(100)
})

test('R4 the arms lay before the particle loop: a puff laid this frame is aged this frame', { tag: '@nodata' }, () => {
  // exe: effects/fuse.md § The frame — Effect::Update 0x48A570 calls the
  // update arm 0x48A990 at 0x48A68F, and only then runs the particle loop
  // 0x48A6AB..0x48A788 (jitter, gravity, move, age). The remake stepped the
  // particles first and laid after, so a fresh puff ended its frame at age 0.
  const smoke = beginPackSmoke()
  const pack = (x: number): PackFrame => ({ at: { x, y: -1000, z: 0 }, launch: 0, velocity: { x: 0, y: 0, z: 0 }, sparking: true, smoking: true })
  advancePackSmoke(smoke, pack(0), STILL)
  advancePackSmoke(smoke, pack(600), STILL)
  // Type 0x17's age step 10 (0x486F2D), type 0x18's 5 (0x486F16).
  expect(smoke.sparks.map((one) => one.age)).toEqual([10, 10, 10, 10, 10, 10])
  expect(smoke.smoke.map((one) => one.age)).toEqual([5, 5, 5, 5])
})

test('R3 letting go puffs where the pack was, and the pack flies the other way at half speed', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const { jetpack, events, frame } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  for (let n = 0; n < 10; n++) frame()
  const before = jetpack.state().pack
  if (before === null) throw new Error('no pack up')
  expect(jetpack.bail()).toBe(true)
  // exe: 0x435C7F — effect 6 at the pack, before the turn round.
  expect(events.filter((event) => event.kind === 'packLetGo')).toEqual([
    { kind: 'packLetGo', pig: pig.id, at: { x: before.x, y: before.y, z: before.z } }
  ])
  const after = jetpack.state().pack
  if (after === null) throw new Error('the pack went')
  // exe: 0x435DE9 — drawn on its own from now ([+0x30] = 1).
  expect(after.cut).toBe(true)
  // exe: 0x435CD3 — round; 0x435DAB — SET going at 34 / 2.
  expect(LET_GO_SPEED).toBe(Math.trunc(LAUNCH_SPEED / 2))
  expect(Math.cos(after.heading - before.heading)).toBeCloseTo(-1, 9)
  expect(Math.hypot(after.vx, after.vy, after.vz)).toBeCloseTo(LET_GO_SPEED, 9)
  expect(after.vx * before.vx + after.vz * before.vz).toBeLessThan(0)
  // The exhaust's offset was taken off the LAUNCH heading, which the turn
  // does not move (0x4324F7; the rotate byte is 0).
  expect(after.launch).toBe(before.launch)
})

test('R3 the let-go finishes the grey jet, the dark smoke stays on the pack, and the puff rises', { tag: '@nodata' }, () => {
  const smoke = beginPackSmoke()
  const pack = (x: number, sparking: boolean): PackFrame => ({
    at: { x, y: -1000, z: 0 },
    launch: 0,
    velocity: { x: 0, y: 0, z: 0 },
    sparking,
    smoking: true
  })
  advancePackSmoke(smoke, pack(0, true), STILL)
  advancePackSmoke(smoke, pack(300, true), STILL)
  expect(smoke.sparks).toHaveLength(6)
  // exe: effects/jetpack-exhaust.md, 0x435DF8..0x435E16 — 0x48CC80 on the
  // FIRST effect parented to the pack, 0x21: its particles go with it.
  advancePackSmoke(smoke, pack(0, false), STILL)
  expect(smoke.sparks).toHaveLength(0)
  // …and 0x22, appended after it (0x487CE5..0x487D0D, built at 0x488D58),
  // goes on laying four a frame after the pack.
  expect(smoke.smoke).toHaveLength(8)
  // exe: 0x4885A7 — effect 6 is five type-8 particles (the count table's 5),
  // and type 8 (0x486D41): size 3, growth 4, age step 5, jitter 20, gravity
  // the signed −5, (5,5,5), brightness 16.
  expect(LET_GO_PUFF).toEqual({ type: 8, size: 3, growth: 4, ageStep: 5, jitter: 20, gravity: -5, colour: [5, 5, 5], brightness: 16 })
  expect(PUFF_COUNT).toBe(5)
  letGoPuff(smoke, { x: 0, y: -1000, z: 0 })
  expect(smoke.puffs).toHaveLength(5)
  advancePackSmoke(smoke, null, STILL)
  advancePackSmoke(smoke, null, STILL)
  // Rising (up is −y here), faster each frame: −5 then −10.
  expect(smoke.puffs[0].y).toBe(-1000 - fromExeY(5) - fromExeY(10))
  for (let n = 0; n < 18; n++) advancePackSmoke(smoke, null, STILL)
  expect(smoke.puffs).toHaveLength(0)
})

test('R2 R3 the exhaust and the puff are drawn the exe size, in their shade, fading out', { tag: '@nodata' }, () => {
  const mote = (kind: MoteKind, age: number): Mote => ({ x: 10, y: -20, z: 30, dx: 0, dy: 0, dz: 0, age, kind })
  // exe: 0x489D01..0x489D16 — `(a1·10 + a2·age/10) × 6000`, in the size unit,
  // a 480th of a world unit (library/notes.md, § The SIZE unit): 12.5 world
  // units for each of the law's. Type 0x18 (a1 2, a2 4) is 250 across at birth
  // and 725 at its last frame, age 95, against a pig of 320.
  expect(moteWidth(mote(EXHAUST_SMOKE, 0))).toBe(250)
  expect(moteWidth(mote(EXHAUST_SMOKE, 95))).toBe(725)
  // Type 0x17 (a1 2, a2 −2) shrinks: 250 at birth, 25 at age 90, its last.
  expect(moteWidth(mote(EXHAUST_SPARK, 0))).toBe(250)
  expect(moteWidth(mote(EXHAUST_SPARK, 90))).toBe(25)
  // Type 8 (a1 3, a2 4): 375 at birth.
  expect(moteWidth(mote(LET_GO_PUFF, 0))).toBe(375)
  // exe: 0x489CD7..0x489D90 — each channel `c × a10 × (100 − age) / 256`, a10
  // 16: the grey (16) is 100 of 255 at birth, the dark (5) 31. Held at birth's
  // and the linear fade put onto the opacity, as a smoke jet's is
  // (docs/facts/effects.md, the bazooka's row 1).
  const grey = moteSprite(mote(EXHAUST_SPARK, 50))
  grey.colour.forEach((channel) => expect(channel).toBeCloseTo(100 / 255, 9))
  expect(grey.opacity).toBeCloseTo(0.5, 9)
  const dark = moteSprite(mote(EXHAUST_SMOKE, 0))
  dark.colour.forEach((channel) => expect(channel).toBeCloseTo(31 / 255, 9))
  expect(dark.opacity).toBe(1)
  expect(dark.width).toBe(250)
  // Drawn where it is: the effect is on the pack, no model scale on it.
  expect([dark.x, dark.y, dark.z]).toEqual([10, -20, 30])
})

test('R3 the pack let go flies as row 435, RPACK, off the map', { tag: '@nodata' }, () => {
  // exe: weapons/emplaced.md, the rows table — 50 JETPACK is object 435, `RPACK`.
  expect(PROJECTILE_MODEL[50]).toBe('RPACK')
  expect(SPAWNED_MODELS).toContain('RPACK')
})

test('R4 the burst is effect 0x52 on parameter row 1, the bazooka\'s, not a grenade\'s', { tag: '@nodata' }, () => {
  // exe: weapons/jetpack.md, 0x434F91 — 0x487AD0(x, z, 0x52, …).
  expect(JETPACK_EFFECT_ID).toBe(0x52)
  // exe: effects/parameters.md § Which ids read which row — 0x52 reads row 1.
  expect(JETPACK_EFFECT).toEqual({ ...BAZOOKA_EFFECT, id: 0x52 })
  expect(JETPACK_EFFECT.kind).toBe(1)
  const field = createEffectField(() => 0)
  field.blast({ x: 0, y: 0, z: 0 }, JETPACK_EFFECT_ID)
  field.update(FRAME_SECONDS)
  // exe: effects/rows.md § Row 1 — frame 1 is A's seventy and K's ten, no red
  // fireball's 140 (row 0's B and A).
  expect(field.fire()).toBe(70)
  expect(field.smoke()).toBe(10)
  field.update(2 * FRAME_SECONDS)
  // …and D's five jets on frame 3.
  expect(carried(field.all()).jets.length).toBeGreaterThan(0)
})
