// PHASE 002 (domain) — the computer's fire, 0x448A60 (`ai/fire.md`). Pure, no
// Electron.
//
// The word a frame is lib/game/fireStep.ts; the hands carry it out as the
// `shoot` order (lib/game/actuator.ts). The bench below is a toy pig that
// answers the hands the way the exe's input handler does, a frame at a time:
// the turn at the share it is given, the aim keys on their own accumulator
// (2 on a fresh key, 2 more a frame, to 32), the gauge 0x50 a frame from the
// press, the release adding nothing, BACK at a backward step a frame.

import { test, expect } from '@playwright/test'

import { createActuator } from '../src/lib/game/actuator'
import { NO_VIEW } from './noView'
import type { Order } from '../src/lib/game/orders'
import { TURN_SPEED } from '../src/lib/game/locomotion'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GAUGE_FULL, GAUGE_STEP, beginGauge, chargeGauge, gaugeFraction, leavesWith } from '../src/lib/game/gauge'
import { ROOM, STILL_FRAMES, fireStep } from '../src/lib/game/fireStep'
import type { FireAim, FireMemory, FireSight } from '../src/lib/game/fireStep'
import type { MapCells } from '../src/lib/game/mapCells'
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
  /** What the pig sits in does not turn: a tent, a blocked gun. */
  stuck?: boolean
  /** The map's cells: open, dry, flat unless a test says otherwise. */
  cells?: MapCells
  /** How many exe frames the draw runs after a take, `Pig::MayAct` false
   * through it (exe: weapons/fire/may-act.md, 0x467A92..0x467AA2). */
  draw?: number
  /** The weapon in hand does not aim, its record's `+0x15` 0: every change
   * of the aim puts it back to 0 (exe: ai/late-drop.md § The fire's pitch
   * step, `Pig::ChangeAimAngle` 0x46A8D8..0x46A942). */
  aimless?: boolean
  /** The pig starts in the water, wearing a swimming clip, and is out this
   * many exe frames after the hands make for the shore. */
  swim?: number
}

/** A backward step, the request clamped to −32: 26 a frame for a grunt
 * (docs/facts/time.md; movement/walk-speed.md, 0x46aa1a). */
const BACK_STEP = 26

function bench(options: BenchOptions) {
  const step = options.step ?? FRAME_SECONDS
  const pig = { x: 0, y: 0, z: 0, heading: headingOf(options.yaw) }
  let aim = options.aim ?? 0
  let holding: number | null = options.holding ?? null
  /** The gauge in exe units, null while nothing charges. */
  let gauge: number | null = null
  /** What the gauge read when FIRE came up. */
  let left: number | null = null
  let turn = 0
  let walk = 0
  const walks: number[] = []
  let aimKey = 0
  let aimRate = 0
  let aimDir = 0
  let nudge = 0
  const fires: { held: boolean; pressed: boolean }[] = []
  const holds: number[] = []
  /** Exe frames of the draw still to run. */
  let drawing = 0
  /** In the water, and the frames of the swim still to run once the shore is
   * made for (null before it). */
  let swimming = options.swim !== undefined
  let swimLeft: number | null = null
  let shores = 0
  const turns: number[] = []

  const actuator = createActuator({
    at: () => ({ ...pig }),
    wet: () => false,
    swims: () => false,
    walkSpeed: () => 0,
    aim: () => aim,
    barrel: () => null,
    holding: () => holding,
    // An empty hand and the draw (exe: weapons/fire/may-act.md, 0x467A49,
    // 0x467A92..0x467AA2).
    mayAct: () => holding !== null && drawing === 0,
    gauge: () => (gauge !== null ? gauge / GAUGE_FULL : options.gauge === true ? 0 : null),
    intent(walking, share) {
      walk = walking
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
      drawing = options.draw ?? 0
    },
    door() {},
    shore() {
      shores++
      swimLeft = options.swim ?? 0
    },
    doorNamed: () => false,
    view: NO_VIEW,
    cells: () => options.cells ?? { flags: () => 0, height: () => 0 },
    swimming: () => swimming
  })

  /** One engine step: the hands write, then the toy pig answers. */
  const tick = (): void => {
    // The draw runs down a frame at a time from the frame after the take.
    const drew = drawing
    actuator.step(step)
    if (drew > 0) drawing--
    walks.push(walk)
    turns.push(turn)
    if (swimLeft !== null && swimLeft > 0 && --swimLeft === 0) swimming = false
    if (options.stuck !== true) pig.heading += turn * TURN_SPEED * step
    // BACK: the heading's way round, +z at heading 0 (lib/game/movement.ts).
    if (walk < 0) {
      pig.x -= Math.sin(pig.heading) * BACK_STEP * (step / FRAME_SECONDS)
      pig.z -= Math.cos(pig.heading) * BACK_STEP * (step / FRAME_SECONDS)
    }
    if (aimKey === 0) aimRate = 0
    else aimRate = aimRate === 0 || aimDir !== aimKey ? AIM_RAMP : Math.min(AIM_TOP, aimRate + AIM_RAMP)
    aimDir = aimKey
    aim += aimKey * aimRate + nudge
    if (options.aimless === true && (aimKey !== 0 || nudge !== 0)) aim = 0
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

  return {
    pig,
    fires,
    holds,
    walks,
    turns,
    actuator,
    run,
    tick,
    left: () => left,
    aim: () => aim,
    holding: () => holding,
    shores: () => shores,
    swimming: () => swimming
  }
}

/** A rifle's aim straight up +z, level: yaw 1024 (exe: the solver's bearing,
 * ai/aim-solver.md § The straight branch). */
const RIFLE: FireAim = { bearing: 1024, pitch: 0, charge: GAUGE_FULL, skill: SKILL.RIFLE, aimed: false, mount: null }

/** A grenade's, at 45° (lib/game/aim.ts, `AIM_LOB`). */
const GRENADE: FireAim = { bearing: 1024, pitch: 0x200, charge: 0x6e0, skill: SKILL.GRENADE, aimed: true, mount: null }

const shoot = (aim: FireAim, wait = false, target: { x: number; y: number; z: number } | null = null, coin: TurnBit | null = null): Order => ({
  kind: 'shoot',
  aim,
  wait,
  target,
  coin
})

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

/** The fire's fields as a decision whose second has been waited leaves them. */
const waited = (over: Partial<FireMemory> = {}): FireMemory => ({
  stamp: -Infinity,
  held: false,
  lastYaw: null,
  still: 0,
  backing: false,
  ashore: false,
  ...over
})

/** A frame of the fire in the pure form, everything on its aim but `sight`. */
const word = (aim: FireAim, sight: Partial<FireSight>, memory: FireMemory = waited()) =>
  fireStep(
    aim,
    { yaw: aim.bearing, aim: aim.pitch, holding: aim.skill, gauge: 0, frame: 0, pigYaw: aim.bearing, near: false, mayAct: true, swimming: false, ...sight },
    memory
  )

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

test('#574 R1: a gun or a hull whose pig’s yaw stays put on twelve turning frames gets out', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 2, a mount that does not turn — past the tolerance in a
  // building or a vehicle, a yaw the same as `[ai+0x50C]` counts `[ai+0x510]`
  // up, and with the count already over ten (`jg` at 0x448BFF) the fire runs
  // the get-out arm (0x448BE8..0x448C1F, 0x448C72..0x448CA0). The first
  // frame after a reset finds 0xFFFF there, never a yaw, and only keeps it.
  for (const mount of ['building', 'vehicle'] as const) {
    const aim: FireAim = { ...RIFLE, mount }
    const memory = waited()
    const words = Array.from({ length: 13 }, () => word(aim, { yaw: 1024 + 100, pigYaw: 77 }, memory).kind)
    expect(words.slice(0, 12), mount).toEqual(Array<string>(12).fill('turn'))
    expect(words[12], mount).toBe('getOut')
    expect(memory.still).toBe(STILL_FRAMES + 1)
  }
  // A yaw that moved is kept, and clears nothing: the count only goes up
  // (0x448C12; cleared only by the reset, 0x444475).
  const moving = waited({ lastYaw: 5, still: 11 })
  expect(word({ ...RIFLE, mount: 'building' }, { yaw: 1024 + 100, pigYaw: 6 }, moving).kind).toBe('turn')
  expect(moving).toMatchObject({ lastYaw: 6, still: 11 })
  expect(word({ ...RIFLE, mount: 'building' }, { yaw: 1024 + 100, pigYaw: 6 }, moving).kind).toBe('getOut')
  // On foot nothing is counted (0x448BDA).
  const foot = waited({ lastYaw: 77, still: 11 })
  expect(word(RIFLE, { yaw: 1024 + 100, pigYaw: 77 }, foot)).toEqual({ kind: 'turn', bit: TurnBit.Right })
  expect(foot.still).toBe(11)
})

test('#574 R1: the hands end the shot for the get-out, and the count lasts the decision', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 2 — a tent never turns (0x4402CC): twelve frames on
  // which the yaw stayed put after the one that kept it, then the get-out
  // (0x448C72). The count and its yaw are cleared only by a think's reset
  // (0x44446B, 0x444475), as the second's stamp is (0x4443FD).
  const tent = bench({ yaw: 1024 + 100, stuck: true })
  const frames = tent.run(shoot({ ...RIFLE, mount: 'building' }, true))
  expect(frames).toHaveLength(1 + 12)
  expect(tent.actuator.outcome()).toBe('getOut')
  expect(tent.holds, 'turned with nothing taken').toEqual([])
  // The fire again in the same decision gets out on its first frame…
  expect(tent.run(shoot({ ...RIFLE, mount: 'building' }))).toHaveLength(1)
  expect(tent.actuator.outcome()).toBe('getOut')
  // …and after a think's reset it counts from the start.
  expect(tent.run(shoot({ ...RIFLE, mount: 'building' }, true))).toHaveLength(13)
  // A gun that turns is never given up (0x448C12).
  const gun = bench({ yaw: 1024 + 100 })
  gun.run(shoot({ ...RIFLE, mount: 'building' }, true))
  expect(gun.actuator.outcome()).toBe('done')
  expect(gun.fires.map((one) => one.pressed)).toEqual([true, false])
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
  const held: FireMemory = waited({ stamp: null, held: true })
  expect(word(GRENADE, {}, held).kind).toBe('fire')
  expect(held.stamp).toBeNull()
  const fresh: FireMemory = waited({ stamp: null })
  expect(word(GRENADE, { frame: 7 }, fresh)).toEqual({ kind: 'wait' })
  expect(fresh.stamp).toBe(7)
  expect(word(GRENADE, { frame: 7 + 24 }, fresh)).toEqual({ kind: 'wait' })
  expect(word(GRENADE, { frame: 7 + 25 }, fresh).kind).toBe('fire')
})

test('#574 R2: an unaimed weapon under 300 from its target steps back, then aims again', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 5 — past the pitch, a weapon outside the aimed set
  // under 0x12C from `[ai+0x3C4]` latches `[ai+0x508]` and answers the step
  // back 0x44A9E0(record, 0) (0x448DDA..0x448E15); the first frame at 300 or
  // more with the latch up clears it and the aimed flag and answers 0
  // (0x448E18..0x448E39). An aimed weapon never asks (0x448DDA).
  const memory = waited()
  expect(word(RIFLE, { near: true }, memory)).toEqual({ kind: 'back' })
  expect(memory.backing).toBe(true)
  expect(word(RIFLE, { near: true }, memory)).toEqual({ kind: 'back' })
  expect(word(RIFLE, { near: false }, memory)).toEqual({ kind: 'reaim' })
  expect(memory.backing).toBe(false)
  expect(word(RIFLE, { near: false }, memory)).toEqual({ kind: 'fire' })
  expect(word(GRENADE, { near: true }).kind).toBe('fire')
  // The bearing and the pitch still come first, every frame (§ 2, § 4).
  expect(word(RIFLE, { near: true, yaw: 1024 + 100 }).kind).toBe('turn')
  expect(word({ ...RIFLE, pitch: 100 }, { near: true, aim: 0 }).kind).toBe('aim')
  expect(ROOM).toBe(0x12c)
})

test('#574 R2: the hands walk the step back a frame at a time, out past 300', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — 2, BACK, while the
  // tile 768 behind is open (0x44ABFE..0x44AC04). A foe 200 up +z, BACK at 26
  // a frame: four frames take the pig to 304 off, and the fifth aims again.
  const b = bench({ yaw: 1024, holding: SKILL.RIFLE })
  const foe = { x: 0, y: 0, z: 200 }
  b.run(shoot(RIFLE, false, foe))
  expect(b.walks).toEqual([-1, -1, -1, -1, 0])
  expect(b.actuator.outcome()).toBe('reaim')
  expect(b.fires).toEqual([])
  expect(b.pig.z).toBeCloseTo(-4 * BACK_STEP, 6)
  // Out past 300 from the start: FIRE (0x448E94).
  const far = bench({ yaw: 1024, holding: SKILL.RIFLE })
  far.run(shoot(RIFLE, false, { x: 0, y: 0, z: ROOM }))
  expect(far.walks).toEqual([0, 0])
  expect(far.fires.map((one) => one.pressed)).toEqual([true, false])
})

test('#574 R2: a tile shut behind adds the coin’s turn; its own tile shut re-thinks', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — the tile 768 behind
  // shut, BACK with the turn bit `[ai+0x504]` (0x44ABFE..0x44AC04); with its
  // second argument 0, as the fire calls it (0x448E09), the pig's own tile
  // water, a wall or a mine re-thinks with 2 (0x44A9F5..0x44AACC). Tile 30 is
  // 768 behind a pig at the origin facing +z; tile 32 its own.
  const behind = bench({ yaw: 1024, holding: SKILL.RIFLE, cells: { flags: (_tx, tz) => (tz === 30 ? 0x80 : 0), height: () => 0 } })
  behind.actuator.take(shoot(RIFLE, false, { x: 0, y: 0, z: 200 }, TurnBit.Right))
  behind.tick()
  expect(behind.walks).toEqual([-1])
  // Bit 8 lowers the yaw, a fresh key 4 (0x492BEF..0x492C8D, 0x4929DE).
  expect(yawOf(behind.pig.heading)).toBeCloseTo(1024 - 4, 6)
  const own = bench({ yaw: 1024, holding: SKILL.RIFLE, cells: { flags: (_tx, tz) => (tz === 32 ? 0x80 : 0), height: () => 0 } })
  own.run(shoot(RIFLE, false, { x: 0, y: 0, z: 200 }, TurnBit.Right))
  expect(own.actuator.outcome()).toBe('rethink')
  expect(own.walks).toEqual([0])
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

test('#574 R4: the gauge climbs 0x50 whole once an exe frame, the press’s own first', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md § 1 — 0x50 a frame from a fresh press
  // (0x493812..0x493822, 0x493AD8..0x493AE1), clamped and fired at 0xFFF
  // (0x493B39..0x493B40). At the engine's 1/60 the frames start at 0, 40,
  // 80, 120 and 160 ms: eleven steps (183 ms) hold five of them.
  const gauge = beginGauge()
  const seen: number[] = []
  for (let k = 0; k < 11; k++) {
    chargeGauge(gauge, 1 / 60)
    seen.push(gauge.power)
  }
  expect(seen).toEqual([80, 80, 160, 160, 240, 240, 240, 320, 320, 400, 400])
  // At the exe's own step: the 51st frame reads 4080 and the 52nd tops out.
  const full = beginGauge()
  for (let k = 0; k < 51; k++) expect(chargeGauge(full, FRAME_SECONDS)).toBe(false)
  expect(full.power).toBe(51 * GAUGE_STEP)
  expect(chargeGauge(full, FRAME_SECONDS)).toBe(true)
  expect(full.power).toBe(GAUGE_FULL)
})

test('#574 R4: at the engine’s 60 steps a second the shot still leaves on the gauge’s step of 80', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 6, where the charge lands — the gauge climbs 0x50 once
  // an exe frame (0x493812..0x493822, 0x493AD8..0x493AE1) and the release
  // adds nothing (0x4937B7 → 0x493B46), so the first gauge within 0x4F of
  // the charge is the largest multiple of 80 not above it. An exe frame is
  // 2.4 engine steps (docs/facts/time.md): the battle's own gauge
  // (lib/game/gauge.ts) and the hands' frame keep one step each a frame.
  for (const [wanted, leaves] of [
    [0x6e0, 0x6e0],
    [0x700, 0x6e0],
    [0xfff, 0xff0]
  ]) {
    const b = bench({ yaw: 1024, aim: 0x200, holding: SKILL.GRENADE, step: 1 / 60 })
    let gauge: ReturnType<typeof beginGauge> | null = null
    let thrown: number | null = null
    const actuator = createActuator({
      at: () => ({ ...b.pig }),
      wet: () => false,
      swims: () => false,
      walkSpeed: () => 0,
      aim: () => 0x200,
      barrel: () => null,
      holding: () => SKILL.GRENADE,
      mayAct: () => true,
      gauge: () => (gauge === null ? null : gaugeFraction(gauge)),
      intent() {},
      aimStep() {},
      aimBy() {},
      fire(held, pressed) {
        if (pressed) gauge = beginGauge()
        if (!held && gauge !== null) {
          thrown = gauge.power
          gauge = null
        }
      },
      hold() {},
      door() {},
      shore() {},
      doorNamed: () => false,
      view: NO_VIEW,
      cells: () => ({ flags: () => 0, height: () => 0 }),
      swimming: () => false
    })
    actuator.take(shoot({ ...GRENADE, charge: wanted }))
    for (let ticks = 0; !actuator.idle() && ticks < 600; ticks++) {
      actuator.step(1 / 60)
      // The battle's update after the hands, as lib/game/attack.ts runs it.
      if (gauge !== null) chargeGauge(gauge, 1 / 60)
    }
    expect(thrown, `wanted ${wanted}`).toBe(leaves)
  }
})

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

// ——— Pig::MayAct false: the wait and the pitch skipped, no FIRE ———

test('#574: with the weapon in hand and Pig::MayAct false, no stamp, no pitch and no FIRE', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 3 — Pig::MayAct false at 0x448CF4 jumps to 0x448DDA,
  // past the stamp (0x448D01..0x448D3A) and the pitch (0x448D3D..0x448DD7);
  // at the press it is asked again and false answers 0 with the FIRE byte
  // left alone (0x448E97..0x448E9E → 0x448EB6).
  const fresh = waited({ stamp: null })
  expect(word({ ...GRENADE, pitch: 300 }, { aim: 0, frame: 7, mayAct: false }, fresh)).toEqual({ kind: 'wait' })
  expect(fresh.stamp, 'the stamp is not set').toBeNull()
  expect(fresh.held).toBe(false)
  // An unaimed weapon is not pressed either, whatever its charge (0x448E54 →
  // 0x448E94).
  expect(word(RIFLE, { mayAct: false })).toEqual({ kind: 'wait' })
  // FIRE held: the byte stays set, so the next frame skips the wait too.
  const held = waited({ held: true })
  expect(word(GRENADE, { gauge: 0x100, mayAct: false }, held)).toEqual({ kind: 'wait' })
  expect(held.held).toBe(true)
  // Once it may act the stamp is set on that frame (0x448D1A).
  expect(word(GRENADE, { frame: 9 }, fresh)).toEqual({ kind: 'wait' })
  expect(fresh.stamp).toBe(9)
})

test('#574: with Pig::MayAct false the step back and the release still run, the bearing and the weapon first', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 3 — the false branch goes on to the room test and the
  // gauge (0x448DDA..0x448E91): 0, the step back, a re-aim or a release.
  const memory = waited()
  expect(word(RIFLE, { near: true, mayAct: false }, memory)).toEqual({ kind: 'back' })
  expect(word(RIFLE, { near: false, mayAct: false }, memory)).toEqual({ kind: 'reaim' })
  // A charge of 0x4F or less is let go and counted (0x448E44..0x448E91).
  expect(word({ ...GRENADE, charge: 0x4f }, { mayAct: false })).toEqual({ kind: 'release' })
  // …and the gauge within 0x4F of the charge, FIRE held.
  const held = waited({ held: true })
  expect(word({ ...GRENADE, charge: 0x6e0 }, { gauge: 0x6e0, mayAct: false }, held)).toEqual({ kind: 'release' })
  expect(held.held).toBe(false)
  // The bearing (0x448B15..0x448CA0) and the request (0x448CC8) come before
  // the test at 0x448CF4.
  expect(word(RIFLE, { yaw: 1024 + 100, mayAct: false })).toEqual({ kind: 'turn', bit: TurnBit.Right })
  expect(word(RIFLE, { holding: null, mayAct: false })).toEqual({ kind: 'take', skill: SKILL.RIFLE })
})

test('#611 exe defect: 52 HEALING HANDS on a grenade throw’s pitch is never pressed', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § The fire's pitch step — 52's record `+0x15` is 0
  // (`bytes 4D8355 1`), so its draw's end stores the aim 0
  // (0x46E7E0..0x46E7EE → 0x46A940..0x46A942); the pitch the grenade's
  // search leaves is 0x1E0 or more (ai/aim-solver.md § The lobbed branch),
  // so the fire answers the aim-up key (ai/fire.md § 4, 0x448D9E), and each
  // key's `Pig::ChangeAimAngle` puts the aim back to 0. Nothing is pressed
  // while the turn lasts: 400 frames, 16 s.
  const hands: FireAim = { bearing: 1024, pitch: 0x1e0, charge: 0x870, skill: SKILL.HEALING_HANDS, aimed: false, mount: null }
  const b = bench({ yaw: 1024, holding: SKILL.HEALING_HANDS, aimless: true })
  const frames = b.run(shoot(hands), 400)
  expect(frames).toHaveLength(400)
  expect(b.actuator.idle(), 'the order never ends').toBe(false)
  expect(b.fires.filter((one) => one.pressed)).toEqual([])
  expect(frames.every((frame) => frame.aim === 0)).toBe(true)
  // Within 300 of the friend it does not step back either: the room test
  // comes after the pitch (0x448DDA).
  const near = bench({ yaw: 1024, holding: SKILL.HEALING_HANDS, aimless: true })
  near.run(shoot(hands, false, { x: 0, y: 0, z: 200 }, TurnBit.Left), 400)
  expect(near.walks.filter((walk) => walk < 0)).toEqual([])
  expect(near.fires.filter((one) => one.pressed)).toEqual([])
})

test('#574: the second is counted from the end of the draw, and nothing is pressed inside it', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md — Pig::MayAct is false from the draw's start
  // to its end on foot (0x467A67..0x467A7C, 0x467A92..0x467AA2), so the fire
  // stamps the second on the first frame after it (ai/fire.md § 3, 0x448CF4,
  // 0x448D0B..0x448D3A). A draw of 10 frames: the take, ten frames refused,
  // the stamp and 24 more, then the aim.
  const DRAW = 10
  const b = bench({ yaw: 1024, draw: DRAW })
  const frames = b.run(shoot({ ...GRENADE, pitch: 300 }, true))
  const taken = frames.findIndex((frame) => frame.holding === SKILL.GRENADE)
  const aimed = frames.findIndex((frame) => frame.aim !== 0)
  expect(aimed - taken).toBe(DRAW + 1 + 25)
  // A decision whose second is spent presses as soon as the draw is over,
  // never inside it (0x448E97).
  const gun = bench({ yaw: 1024, draw: DRAW })
  const shots = gun.run(shoot(RIFLE))
  expect(gun.fires.map((one) => one.pressed)).toEqual([true, false])
  const pressedAt = shots.length - 2
  expect(pressedAt, 'the take, then the draw').toBe(1 + DRAW)
})

// ——— the swim to the shore ———

test('#574: swimming, the fire makes for the shore once, answers nothing while it swims, and aims again out of it', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 1, 0x448AB2..0x448AFF — the swimming test comes first,
  // before the bearing: off the bearing by half a turn and FIRE held, a
  // swimming pig still only makes for the shore (0x448ACC, the latch
  // [ai+0x500] raised at 0x448AD1), then answers 0 while the latch is up
  // (0x448AC1 → 0x448EB6); the first frame out lets the latch down and
  // clears the aimed flag, 0 (0x448AE4..0x448AFF).
  const memory = waited({ held: true })
  const off = { yaw: RIFLE.bearing + 2048, pigYaw: RIFLE.bearing + 2048, holding: null }
  expect(word(RIFLE, { ...off, swimming: true }, memory)).toEqual({ kind: 'shore' })
  expect(memory.ashore).toBe(true)
  expect(word(RIFLE, { ...off, swimming: true }, memory)).toEqual({ kind: 'swim' })
  expect(word(RIFLE, { ...off, swimming: true }, memory)).toEqual({ kind: 'swim' })
  expect(word(RIFLE, off, memory)).toEqual({ kind: 'reaim' })
  expect(memory.ashore).toBe(false)
  // Out with the latch down, the fire runs from the bearing on.
  expect(word(RIFLE, off, memory).kind).toBe('turn')
})

test('#574: the hands make for the shore with no key pressed, end the shot out of the water, and the next fire waits its second', { tag: '@nodata' }, () => {
  // exe: ai/fire.md § 1 — Pig::MakeForShore once (0x448ACC), every frame
  // after it 0 (0x448AC1): no turn, no walk, no aim, no weapon, no FIRE,
  // though the pig is off its bearing; the first frame out answers 0 with
  // [ai+0x111] cleared (0x448AE4..0x448AFF), and its callers aim again
  // (0x445710, 0x445BE5, 0x445CFA).
  const SWIM = 30
  const b = bench({ yaw: 1024 + 500, swim: SWIM })
  const frames = b.run(shoot(RIFLE, true))
  expect(b.shores()).toBe(1)
  expect(b.swimming()).toBe(false)
  expect(b.actuator.outcome()).toBe('reaim')
  // The shore made on the first frame, SWIM frames in the water after it,
  // and the first frame out.
  expect(frames.length).toBe(SWIM + 1)
  expect(b.turns.every((turn) => turn === 0)).toBe(true)
  expect(b.walks.every((walk) => walk === 0)).toBe(true)
  expect(frames.every((frame) => frame.aim === 0 && Math.abs(frame.yaw - (1024 + 500)) < 1e-9)).toBe(true)
  expect(b.holds).toEqual([])
  expect(b.fires).toEqual([])
  // The swim set no stamp: the second's wait is stamped only past the
  // bearing and the weapon (0x448D0B..0x448D1A), so the fire given again in
  // the same decision (`wait` false) turns, takes the rifle and still stands
  // one second before FIRE (0x448D2C).
  const again = b.run(shoot(RIFLE))
  expect(b.shores(), 'out of the water the shore is not made for again').toBe(1)
  const taken = again.findIndex((frame) => frame.holding === SKILL.RIFLE)
  expect(b.fires.map((one) => one.pressed)).toEqual([true, false])
  expect(again.length - 2 - taken, 'the stamp and 24 frames more, then FIRE').toBe(26)
})

test('#574: a think’s reset lets the shore’s latch down, so a pig still swimming makes for the shore again', { tag: '@nodata' }, () => {
  // exe: the reset's tail clears [ai+0x500] (0x4446E7; ai/fire.md § 1), and
  // every think and re-think runs the reset (0x441882, 0x44475A): the next
  // fire, `wait` set, finds the latch down and calls Pig::MakeForShore again
  // (0x448ACC). Without one, the latch stays up and the fire only waits
  // (0x448AC1).
  const b = bench({ yaw: 1024, swim: 1000 })
  b.run(shoot(RIFLE, true), 5)
  expect(b.shores()).toBe(1)
  b.actuator.reset()
  b.run(shoot(RIFLE), 5)
  expect(b.shores(), 'the same decision: the latch is still up').toBe(1)
  b.actuator.reset()
  b.run(shoot(RIFLE, true), 5)
  expect(b.shores(), 'a think’s reset since: the latch is down').toBe(2)
})

test('#1012 R2: the hands say when the order has come to FIRE', { tag: '@nodata' }, () => {
  // exe: `[ai+0x458]` set by the press (0x448EA0), `[ai+0x45C]` by the aimed
  // weapon's release (0x448E69): from then on no re-plan (0x444118, 0x444126).
  for (const [aim, gauge] of [[RIFLE, false], [GRENADE, true]] as const) {
    const pig = bench({ yaw: 1024, gauge })
    pig.actuator.take(shoot(aim))
    expect(pig.actuator.fired(), 'taken').toBe(false)
    const pressed = (): boolean => pig.fires.some((one) => one.held)
    for (let ticks = 0; ticks < 400 && !pig.actuator.idle(); ticks++) {
      pig.tick()
      expect(pig.actuator.fired(), `skill ${aim.skill}, tick ${ticks}`).toBe(pressed())
    }
    expect(pig.actuator.fired(), 'over').toBe(true)
    pig.actuator.take({ kind: 'watch' })
    expect(pig.actuator.fired(), 'the next order').toBe(false)
  }
})
