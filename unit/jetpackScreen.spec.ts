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
  ExhaustId,
  SMOKE_A_FRAME,
  SMOKE_ROOM,
  SPARKS_A_FRAME,
  SPARK_DROP,
  SPARK_ROOM,
  advanceExhaust,
  exhaustAt,
  hangExhaust
} from '../src/lib/game/packSmoke'
import type { Exhaust } from '../src/lib/game/packSmoke'
import { DARK_MOTE, DARK_MOTES, DARK_PUFF_ID } from '../src/lib/game/darkPuff'
import { MOTE_DEAD, moteWidth } from '../src/lib/game/motes'
import type { Mote, MoteKind } from '../src/lib/game/motes'
import { liveCount, liveMotes } from '../src/lib/game/particleSlots'
import { PUFF_14 } from '../src/lib/game/trail'
import { moteSprite } from '../src/renderer/src/three/moteSprite'
import { PROJECTILE_MODEL, SPAWNED_MODELS } from '../src/lib/game/ammo'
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
  expect(EXHAUST_BELOW).toBe(150)
  const at = exhaustAt({ x: 0, y: -1000, z: 0 }, 90 * DEG)
  expect(at.x).toBeCloseTo(-100, 9)
  expect(at.z).toBeCloseTo(0, 9)
  // Below is +y in game space (Y-down).
  expect(at.y).toBe(-1000 + 150)
})

/** A pack standing still with its exhaust at `x`. */
const still = (x: number) => ({ at: { x, y: -1000, z: 0 }, velocity: { x: 0, y: 0, z: 0 } })

/** How often a stream is drawn from while `run` has it. */
const rolls = (run: (random: () => number) => void): number => {
  let n = 0
  run(() => {
    n++
    return 0.5
  })
  return n
}

test('R2 the exhaust lays six grey and four dark a frame, and moves with the pack', { tag: '@nodata' }, () => {
  // exe: effects/jetpack-exhaust.md — type 0x17 (0x486F2D): size 2, growth −2,
  // age step 10, jitter 10, grey; type 0x18 (0x486F16): size 2, growth 4, age
  // step 5, jitter 20, (5,5,5); brightness a10 16 on both.
  expect(EXHAUST_SPARK).toEqual({ type: 0x17, size: 2, growth: -2, ageStep: 10, jitter: 10, gravity: 0, colour: [16, 16, 16], brightness: 16 })
  expect(EXHAUST_SMOKE).toEqual({ type: 0x18, size: 2, growth: 4, ageStep: 5, jitter: 20, gravity: 0, colour: [5, 5, 5], brightness: 16 })
  // exe: 0x48AF3C six, 0x48ADC1 four.
  expect([SPARKS_A_FRAME, SMOKE_A_FRAME]).toEqual([6, 4])
  const jet = hangExhaust(ExhaustId.Jet, still(0).at, STILL)
  const smoke = hangExhaust(ExhaustId.Smoke, still(0).at, STILL)
  // exe: 0x488CE6, 0x488CCC — Init lays one where it is born: 0x21's of its own type,
  // 0x22's of the rocket trail's 0x14.
  expect(jet.slots.map(({ x, y, z, kind }) => [x, y, z, kind])).toEqual([[0, -1000, 0, EXHAUST_SPARK]])
  expect(smoke.slots.map(({ x, y, z, kind }) => [x, y, z, kind])).toEqual([[0, -1000, 0, PUFF_14]])
  advanceExhaust(jet, still(600), STILL)
  advanceExhaust(smoke, still(600), STILL)
  // Laid along the way it came, the last at where the exhaust now is — the grey ones
  // short of it by their own drop (0x48AEFF, `+ 100` on the step), −100/6 cut to −16 a
  // piece, and gone 100 down since (0x48A756): 4 past it.
  expect(smoke.slots.slice(1).map((one) => [one.x, one.y])).toEqual([150, 300, 450, 600].map((x) => [x, -1000]))
  expect(jet.slots.slice(1).map((one) => one.x)).toEqual([100, 200, 300, 400, 500, 600])
  expect(jet.slots.slice(1).map((one) => one.y)).toEqual([84, 68, 52, 36, 20, 4].map((down) => -1000 + down))
  // exe: 0x48AF30 — the grey ones are thrown 100 a frame DOWN (+y here); the
  // dark ones stand still (0x48AE1F..0x48AE2F).
  expect(jet.slots.slice(1).every((one) => one.dy === SPARK_DROP)).toBe(true)
  expect(smoke.slots.every((one) => one.dx === 0 && one.dy === 0 && one.dz === 0)).toBe(true)
  // exe: 0x48A68F before 0x48A6AB — the arm lays before the particle loop, so the new
  // ones are aged the frame they are laid.
  expect(jet.slots.slice(1).map((one) => one.age)).toEqual(Array(SPARKS_A_FRAME).fill(10))
  expect(smoke.slots.slice(1).map((one) => one.age)).toEqual(Array(SMOKE_A_FRAME).fill(5))
  // The pack gone: nothing more is laid (0x48A9A4). Ten frames for the grey (age step
  // 10), twenty for the dark (5), the one they were laid in counted.
  const lives = (exhaust: Exhaust): number => {
    let frames = 1
    for (; liveCount(exhaust.slots) > 0; frames++) advanceExhaust(exhaust, null, STILL)
    return frames
  }
  expect([lives(jet), lives(smoke)]).toEqual([MOTE_DEAD / 10, MOTE_DEAD / 5])
})

test('#807: a grey particle takes a 256th of the pack\'s velocity with it, cut to a whole number', { tag: '@nodata' }, () => {
  // exe: 0x48AE44..0x48AEC1 — `int(v / 256)` an axis, onto the particle's own speed and
  // off the way it is laid along.
  const jet = hangExhaust(ExhaustId.Jet, still(0).at, STILL)
  advanceExhaust(jet, { at: still(612).at, velocity: { x: 600, y: -300, z: 100 } }, STILL)
  const [, first] = jet.slots
  expect([first.dx, first.dy, first.dz]).toEqual([2, SPARK_DROP - 1, 0])
  expect(first.x).toBe(Math.trunc((612 - 2) / SPARKS_A_FRAME) + 2)
})

test('#807: the exhaust\'s rolls: one for each grey and dark particle laid, three for each it shakes', { tag: '@nodata' }, () => {
  // exe: 0x486F48..0x486F54 — the setter of 0x17 and 0x18 rolls once; 0x14's does not
  // (0x486F07). 0x48A6D6..0x48A735 — the shake, once an axis, of every particle up.
  const jet = hangExhaust(ExhaustId.Jet, still(0).at, STILL)
  const smoke = hangExhaust(ExhaustId.Smoke, still(0).at, STILL)
  expect(rolls((random) => hangExhaust(ExhaustId.Jet, still(0).at, random))).toBe(1)
  expect(rolls((random) => hangExhaust(ExhaustId.Smoke, still(0).at, random))).toBe(0)
  expect(rolls((random) => advanceExhaust(jet, still(600), random))).toBe(6 + 7 * 3)
  expect(rolls((random) => advanceExhaust(smoke, still(600), random))).toBe(4 + 5 * 3)
  expect(rolls((random) => advanceExhaust(smoke, null, random))).toBe(5 * 3)
})

test('#807: the exhaust has room for all it lays: 54 grey at most and 76 dark', { tag: '@nodata' }, () => {
  // exe: effects/system.md, the count table 0x487D34..0x488088 — 120 for 0x21, 90 for
  // 0x22. At six a frame for ten frames and four for twenty neither fills it.
  expect([SPARK_ROOM, SMOKE_ROOM]).toEqual([120, 90])
  const jet = hangExhaust(ExhaustId.Jet, still(0).at, STILL)
  const smoke = hangExhaust(ExhaustId.Smoke, still(0).at, STILL)
  for (let n = 1; n <= 40; n++) for (const one of [jet, smoke]) advanceExhaust(one, still(n * 100), STILL)
  // …each frame's own with those of the nine, or nineteen, before it still up, the
  // oldest of them gone at its hundredth of age.
  expect([liveMotes(jet.slots).length, liveMotes(smoke.slots).length]).toEqual([6 * 9, 4 * 19])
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

test('R3 the puff of a let-go is five dark particles that rise together and are gone in twenty frames', { tag: '@nodata' }, () => {
  // exe: 0x4885A7 — effect 6 is five type-8 particles (the count table's 5),
  // and type 8 (0x486D41): size 3, growth 4, age step 5, jitter 20, gravity
  // the signed −5, (5,5,5), brightness 16.
  expect(DARK_PUFF_ID).toBe(6)
  expect(DARK_MOTE).toEqual({ type: 8, size: 3, growth: 4, ageStep: 5, jitter: 20, gravity: -5, colour: [5, 5, 5], brightness: 16 })
  expect(DARK_MOTES).toBe(5)
  const field = createEffectField(STILL)
  // exe: 0x4885A7, 0x486D5E — Init rolls nothing.
  expect(rolls((random) => createEffectField(random).dark({ x: 0, y: -1000, z: 0 }))).toBe(0)
  field.dark({ x: 0, y: -1000, z: 0 })
  const [puff] = field.all()
  expect(puff.dark.map(({ x, y, z, age }) => [x, y, z, age])).toEqual(Array(5).fill([0, -1000, 0, 0]))
  field.update(FRAME_SECONDS)
  field.update(FRAME_SECONDS)
  // Rising (up is −y here), faster each frame: −5 then −10.
  expect(puff.dark.map((one) => one.y)).toEqual(Array(5).fill(-1000 - 5 - 10))
  // exe: 0x48A783 — age step 5: the twentieth frame takes them all, and the effect.
  for (let n = 3; n < 20; n++) field.update(FRAME_SECONDS)
  expect(field.all()).toHaveLength(1)
  field.update(FRAME_SECONDS)
  expect(field.all()).toHaveLength(0)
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
  expect(moteWidth(mote(DARK_MOTE, 0))).toBe(375)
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
