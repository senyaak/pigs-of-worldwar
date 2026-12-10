// PHASE 002 (domain) — the computer's fire, 0x448A60 (`ai/fire.md`). Pure, no
// Electron.
//
// The word a frame is lib/game/fireStep.ts; the hands carry it out as the
// `shoot` order (lib/game/actuator.ts). The bench below is a toy pig that
// answers the hands the way the exe's input handler does, a frame at a time:
// the turn at the share it is given, the aim keys on their own accumulator
// (2 on a fresh key, 2 more a frame, to 32), the gauge 0x50 a frame from the
// press, the release adding nothing.

import { test, expect } from '@playwright/test'

import { createActuator } from '../src/lib/game/actuator'
import type { Order } from '../src/lib/game/orders'
import { TURN_SPEED } from '../src/lib/game/locomotion'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GAUGE_FULL, GAUGE_STEP, leavesWith } from '../src/lib/game/gauge'
import { fireStep } from '../src/lib/game/fireStep'
import type { FireAim, FireMemory, FireSight } from '../src/lib/game/fireStep'
import { TurnBit } from '../src/lib/game/stepBack'
import { SKILL } from '../src/lib/game/skills'

/** An exe yaw as the engine's heading (lib/game/targeting.ts, `headingOfYaw`). */
const headingOf = (yaw: number): number => Math.PI / 2 - (yaw * 2 * Math.PI) / 4096

/** …and back, unrounded, 0..4096. */
const yawOf = (heading: number): number => {
  const yaw = ((Math.PI / 2 - heading) * 4096) / (2 * Math.PI)
  return ((yaw % 4096) + 4096) % 4096
}

/** The aim keys' accumulator `[game+0x308]`: 2 on a fresh key and 2 more a
 * frame, to 0x20 (exe: ai/fire.md § 4, 0x492C90..0x492D30). */
const AIM_RAMP = 2
const AIM_TOP = 0x20

interface BenchOptions {
  yaw: number
  aim?: number
  holding?: number | null
  /** The weapon in hand charges a gauge (lib/game/gauge.ts). */
  gauge?: boolean
  /** The engine's step: an exe frame unless a test says otherwise. */
  step?: number
}

function bench(options: BenchOptions) {
  const step = options.step ?? FRAME_SECONDS
  const pig = { x: 0, z: 0, heading: headingOf(options.yaw) }
  let aim = options.aim ?? 0
  let holding: number | null = options.holding ?? null
  /** The gauge in exe units, null while nothing charges. */
  let gauge: number | null = null
  /** What the gauge read when FIRE came up. */
  let left: number | null = null
  let turn = 0
  let aimKey = 0
  let aimRate = 0
  let aimDir = 0
  let nudge = 0
  const fires: { held: boolean; pressed: boolean }[] = []
  const holds: number[] = []

  const actuator = createActuator({
    at: () => ({ ...pig }),
    wet: () => false,
    swims: () => false,
    walkSpeed: () => 0,
    aim: () => aim,
    barrel: () => null,
    holding: () => holding,
    gauge: () => (gauge !== null ? gauge / GAUGE_FULL : options.gauge === true ? 0 : null),
    intent(_walk, share) {
      turn = share
    },
    aimStep(direction) {
      aimKey = direction
    },
    aimBy(units) {
      nudge += units
    },
    fire(held, pressed) {
      fires.push({ held, pressed })
      if (pressed) gauge = options.gauge === true ? 0 : null
      if (!held && gauge !== null) {
        left = gauge
        gauge = null
      }
    },
    hold(skill) {
      holds.push(skill ?? -1)
      holding = skill
    },
    door() {},
    doorNamed: () => false
  })

  /** One engine step: the hands write, then the toy pig answers. */
  const tick = (): void => {
    actuator.step(step)
    pig.heading += turn * TURN_SPEED * step
    if (aimKey === 0) aimRate = 0
    else aimRate = aimRate === 0 || aimDir !== aimKey ? AIM_RAMP : Math.min(AIM_TOP, aimRate + AIM_RAMP)
    aimDir = aimKey
    aim += aimKey * aimRate + nudge
    nudge = 0
    // A fresh FIRE adds 0x50 on its own frame, and each held frame 0x50 more
    // (exe: ai/fire.md § 6, 0x493812..0x493822, 0x493AD8..0x493AE1).
    if (gauge !== null && fires.at(-1)?.held === true) gauge = Math.min(GAUGE_FULL, gauge + GAUGE_STEP)
  }

  /** Each frame's yaw, aim and what was asked, until the order is done. */
  const run = (order: Order, atMost = 400): { yaw: number; aim: number; holding: number | null }[] => {
    actuator.take(order)
    const frames: { yaw: number; aim: number; holding: number | null }[] = []
    for (let ticks = 0; !actuator.idle() && ticks < atMost; ticks++) {
      tick()
      frames.push({ yaw: yawOf(pig.heading), aim, holding })
    }
    return frames
  }

  return { pig, fires, holds, actuator, run, tick, left: () => left, aim: () => aim, holding: () => holding }
}

/** A rifle's aim straight up +z, level: yaw 1024 (exe: the solver's bearing,
 * ai/aim-solver.md § The straight branch). */
const RIFLE: FireAim = { bearing: 1024, pitch: 0, charge: GAUGE_FULL, skill: SKILL.RIFLE, aimed: false, mount: null }

/** A grenade's, at 45° (lib/game/aim.ts, `AIM_LOB`). */
const GRENADE: FireAim = { bearing: 1024, pitch: 0x200, charge: 0x6e0, skill: SKILL.GRENADE, aimed: true, mount: null }

const shoot = (aim: FireAim, wait = false): Order => ({ kind: 'shoot', aim, wait })

/** The change from one frame to the next, `from` first. */
const changes = (from: number, values: number[]): number[] =>
  values.map((value, i) => value - (i === 0 ? from : values[i - 1]))

// ——— R1: facing ———

test('#574 R1: on foot it turns with the held key’s sweep, then one exact step puts it on the bearing', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 2 — past 0x1F off, bit 8 lowers the yaw by the key's
  // accumulator, 4 on a fresh bit and 4 more a frame to 0x20 (0x4929DE,
  // 0x492BF5; Pig::Turn 0x46AFA2..0x46AFB4); 4..31 off, the turn byte D·4
  // turns it by exactly D (0x448C38, 0x492829..0x49283B, 0x492D84..0x492DA1).
  // 600 off: 4+8+…+32 = 144, fourteen 32s to 8 off, then 8.
  const b = bench({ yaw: 1024 + 600 })
  const frames = b.run(shoot(RIFLE))
  const turned = frames.findIndex((frame) => frame.holding === SKILL.RIFLE)
  const ramp = [4, 8, 12, 16, 20, 24, 28, 32]
  const expected = [...ramp, ...Array<number>(14).fill(32), 8].map((units) => -units)
  const yaws = frames.slice(0, turned).map((frame) => frame.yaw)
  expect(changes(1024 + 600, yaws).map((units) => Math.round(units * 1e6) / 1e6)).toEqual(expected)
  // exe: 0x448C22 — facing; the exact step left it ON the bearing.
  expect(yaws.at(-1)).toBeCloseTo(1024, 6)
})

test('#574 R1: the turn goes the shorter way round, across north too', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 2, 0x448BB1..0x448BD7 — D = yaw − bearing, unwrapped:
  // −0x800..−1 or above 0x800 is bit 4, which raises the yaw.
  const across = bench({ yaw: 4000 })
  const frames = across.run(shoot({ ...RIFLE, bearing: 100 }))
  expect(frames[0].yaw).toBeCloseTo(4004, 6)
  expect(frames.find((frame) => frame.holding === SKILL.RIFLE)?.yaw).toBeCloseTo(100, 6)
  // 1096 one way and 3000 the other: bit 8, the yaw comes down.
  const back = bench({ yaw: 1024 + 1096 })
  expect(back.run(shoot(RIFLE))[0].yaw).toBeCloseTo(1024 + 1092, 6)
})

test('#574 R1: within 3 it is facing; 4 off is one exact step', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 2, 0x448C22 — |D| ≤ 3 goes on to the weapon; 4..31 is
  // the turn byte.
  const within = bench({ yaw: 1024 + 3 })
  expect(within.run(shoot(RIFLE))[0]).toMatchObject({ holding: SKILL.RIFLE })
  expect(within.pig.heading).toBeCloseTo(headingOf(1024 + 3), 9)
  const four = bench({ yaw: 1024 - 4 })
  const frames = four.run(shoot(RIFLE))
  expect(frames[0]).toMatchObject({ holding: null })
  expect(frames[0].yaw).toBeCloseTo(1024, 6)
  expect(frames[1]).toMatchObject({ holding: SKILL.RIFLE })
})

test('#574 R1: at the engine’s 60 steps a second each exe frame’s turn is still whole', { tag: '@nodata' }, () => {
  // An exe frame is 2.4 engine steps (docs/facts/time.md): the share is
  // stretched over the steps the frame takes, so the exact step still lands
  // on the bearing (exe: ai/fire.md § 2, 0x448C38).
  const b = bench({ yaw: 1024 + 600, step: 1 / 60 })
  const frames = b.run(shoot(RIFLE))
  expect(frames.find((frame) => frame.holding === SKILL.RIFLE)?.yaw).toBeCloseTo(1024, 6)
})

/** A frame of the fire in the pure form, everything on its aim but `sight`. */
const word = (aim: FireAim, sight: Partial<FireSight>, memory: FireMemory = { stamp: -Infinity, held: false }) =>
  fireStep(aim, { yaw: aim.bearing, aim: aim.pitch, holding: aim.skill, gauge: 0, frame: 0, ...sight }, memory)

test('#574 R1: in a building within 1, in a vehicle within 5 on the barrel, with no exact step', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 2 — the tolerance is 1 in a building and 5 in a vehicle
  // (0x448B18); a vehicle within it goes straight on (0x448C32), a building's
  // never reaches the turn byte (its 1 is under 4).
  const building: FireAim = { ...RIFLE, mount: 'building' }
  expect(word(building, { yaw: 1024 + 2 })).toEqual({ kind: 'turn', bit: TurnBit.Right })
  expect(word(building, { yaw: 1024 + 1 }).kind).toBe('fire')
  const vehicle: FireAim = { ...RIFLE, mount: 'vehicle' }
  expect(word(vehicle, { yaw: 1024 - 6 })).toEqual({ kind: 'turn', bit: TurnBit.Left })
  expect(word(vehicle, { yaw: 1024 - 5 }).kind).toBe('fire')
  // exe: 0x448B33 — a vehicle's two sides are shifted a quarter and masked,
  // so 3 and 0xFFE are 5 apart; on foot they are compared unwrapped
  // (0x448B99) and the pig turns.
  expect(word({ ...vehicle, bearing: 0xffe }, { yaw: 3 }).kind).toBe('fire')
  expect(word({ ...RIFLE, bearing: 0xffe }, { yaw: 3 })).toEqual({ kind: 'turn', bit: TurnBit.Right })
})

// ——— R2: order ———

test('#574 R2: facing, it takes the weapon, stands one second, then aims', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 3 — the skill is asked for only once the bearing
  // passed (0x448CC8); then the battle clock is stamped into [ai+0x44C] and
  // nothing is answered until 100 hundredths have passed, 25 frames
  // (0x448D0B..0x448D3A); then the pitch (§ 4).
  const b = bench({ yaw: 1024 + 100 })
  const frames = b.run(shoot({ ...GRENADE, pitch: 300 }, true))
  const taken = frames.findIndex((frame) => frame.holding === SKILL.GRENADE)
  expect(frames.slice(0, taken).every((frame) => frame.holding === null), 'turned with nothing taken').toBe(true)
  expect(frames[taken - 1].yaw).toBeCloseTo(1024, 6)
  const aimed = frames.findIndex((frame) => frame.aim !== 0)
  // The stamp's frame and 24 more answer nothing; the 26th after the take aims.
  expect(aimed - taken).toBe(1 + 25)
  expect(frames.slice(taken, aimed).every((frame) => frame.yaw === frames[taken].yaw)).toBe(true)
  expect(b.holds).toEqual([SKILL.GRENADE])
})

test('#574 R2: the wait is once a decision, and never while FIRE is held', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 3 — only a think's reset clears the stamp (0x4443FD):
  // the decision's second fire finds it set and long past.
  const again = bench({ yaw: 1024, holding: SKILL.GRENADE })
  const frames = again.run(shoot({ ...GRENADE, pitch: 300 }))
  expect(frames[0].aim).toBeGreaterThan(0)
  // exe: 0x448D01 — byte [ai+0x458] set skips the stamp and the wait.
  const held: FireMemory = { stamp: null, held: true }
  expect(word(GRENADE, {}, held).kind).toBe('fire')
  expect(held.stamp).toBeNull()
  const fresh: FireMemory = { stamp: null, held: false }
  expect(word(GRENADE, { frame: 7 }, fresh)).toEqual({ kind: 'wait' })
  expect(fresh.stamp).toBe(7)
  expect(word(GRENADE, { frame: 7 + 24 }, fresh)).toEqual({ kind: 'wait' })
  expect(word(GRENADE, { frame: 7 + 25 }, fresh).kind).toBe('fire')
})

// ——— R3: pitch ———

test('#574 R3: the aim keys sweep 2 up to 32 a frame, then one exact correction', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 4 — past 0x10 off the aim key, the handler's
  // accumulator 2 on a fresh key and 2 more a frame to 0x20; 6..16 off the
  // aim byte P·4, a change of exactly −P (0x448DBF..0x448DCA,
  // 0x49284E..0x492865, 0x492DAF..0x492DCA). Up to 510: 2+4+…+32 = 272,
  // seven 32s to 496, 14.
  const b = bench({ yaw: 1024, holding: SKILL.GRENADE })
  const frames = b.run(shoot({ ...GRENADE, pitch: 510 }))
  const pressed = b.fires.length
  expect(pressed).toBeGreaterThan(0)
  const climb = frames.map((frame) => frame.aim).filter((aim, i, all) => i === 0 || aim !== all[i - 1])
  const sweep = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, ...Array<number>(7).fill(32), 14]
  expect(changes(0, climb)).toEqual(sweep)
  expect(b.aim()).toBe(510)
})

test('#574 R3: aimed within 5; a lower pitch is the aim-down key', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 4 — keys over 16 (0x448D99), the step 6..16
  // (0x448DBF..0x448DCA), within 5 (0x448DBA) on (0x448DDA); both sides
  // shifted a quarter and masked; P ≤ 0 is 0x800, aim up.
  expect(word(GRENADE, { aim: 0x200 - 17 })).toEqual({ kind: 'aim', up: true })
  expect(word(GRENADE, { aim: 0x200 + 17 })).toEqual({ kind: 'aim', up: false })
  expect(word(GRENADE, { aim: 0x200 - 16 })).toEqual({ kind: 'aimBy', units: 16 })
  expect(word(GRENADE, { aim: 0x200 + 6 })).toEqual({ kind: 'aimBy', units: -6 })
  expect(word(GRENADE, { aim: 0x200 + 5 }).kind).toBe('fire')
  // A pitch below level compares with one masked above 0xC00 (0x448D42).
  expect(word({ ...GRENADE, pitch: -100 & 0xfff }, { aim: -100 }).kind).toBe('fire')
})

// ——— R4: release ———

test('#574 R4: FIRE is held and let go within 0x4F of the charge, on the gauge’s steps of 80', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 6 — FIRE held while [ai+0x112] − gauge > 0x4F, let go
  // on the first frame within it (0x448E44..0x448E91); the gauge climbs 0x50
  // a frame, so 0x6E0 leaves at 0x6E0 and 0x700 at 0x6E0.
  for (const [wanted, leaves] of [
    [0x6e0, 0x6e0],
    [0x700, 0x6e0]
  ]) {
    const b = bench({ yaw: 1024, aim: 0x200, holding: SKILL.GRENADE, gauge: true })
    b.run(shoot({ ...GRENADE, charge: wanted }))
    expect(b.actuator.outcome()).toBe('done')
    expect(b.left(), `wanted ${wanted}`).toBe(leaves)
    expect(b.fires[0]).toEqual({ held: true, pressed: true })
    expect(b.fires.slice(1, -1).every((one) => one.held && !one.pressed)).toBe(true)
    expect(b.fires.at(-1)).toEqual({ held: false, pressed: false })
  }
  // Never under a quarter: 0x100 leaves at 240, which the fire routine
  // raises to 0x400 (weapons/fire/gauge.md § 2, 0x493E63; lib/game/gauge.ts).
  const low = bench({ yaw: 1024, aim: 0x200, holding: SKILL.GRENADE, gauge: true })
  low.run(shoot({ ...GRENADE, charge: 0x100 }))
  expect(low.left()).toBe(240)
  expect(leavesWith(240)).toBe(0x400)
})

test('#574 R4: a charge of 0x4F or less is never pressed; an unaimed weapon is, whatever its charge', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 6 — the empty gauge is already within 0x4F, so the
  // press is counted and FIRE never answered (0x448E44..0x448E91).
  const never = bench({ yaw: 1024, aim: 0x200, holding: SKILL.GRENADE, gauge: true })
  never.run(shoot({ ...GRENADE, charge: 0x4f }))
  expect(never.actuator.outcome()).toBe('done')
  expect(never.fires).toEqual([])
  const once = bench({ yaw: 1024, aim: 0x200, holding: SKILL.GRENADE, gauge: true })
  once.run(shoot({ ...GRENADE, charge: 0x50 }))
  expect(once.fires[0]).toEqual({ held: true, pressed: true })
  expect(once.left()).toBe(0x50)
  // exe: 0x448E54, 0x448E58 → 0x448E94 — an unaimed weapon gets FIRE at
  // either outcome of the test; a gun fires on the press.
  const gun = bench({ yaw: 1024, holding: SKILL.RIFLE })
  gun.run(shoot({ ...RIFLE, charge: 0 }))
  expect(gun.actuator.outcome()).toBe('done')
  expect(gun.fires.map((one) => one.pressed)).toEqual([true, false])
})
