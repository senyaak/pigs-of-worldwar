// PHASE 002 (domain) — 58 AIR STRIKE, the HERO's: the press, the call, the
// airship's flight and its five bombs. Pure.
//
// The press is `weapons/fire/airstrike-press.md` (the disasm repo): the fire
// switch's arm 0x493F93 puts the strike down where the targeting view looks
// and fires at once. The flight and the bombs are `objects/airship.md`: the
// sender 0x470430, the controller 0x49CBE0, the cargo arm 0x49B48E and row 2
// at 0x4C2080. lib/game/targeting.ts, lib/game/airStrike.ts,
// lib/game/airship.ts, lib/game/airships.ts.
//
// The flights are flown on the proving ground's own map, at its own dummies
// (lib/game/provingGround.ts): the field is the ground they come in over.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import {
  AIRSHIP_RADIUS,
  Cargo,
  DROP_GAP,
  STRIKE_HEIGHT,
  holdsTurn,
  launchAirship,
  stepAirship
} from '../src/lib/game/airship'
import type { Airship, BombDrop } from '../src/lib/game/airship'
import { createAirships } from '../src/lib/game/airships'
import { createAirStrike } from '../src/lib/game/airStrike'
import { createStrikeCamera } from '../src/lib/game/strikeCamera'
import { AIRSHIP_BOMB, lob, lobOf } from '../src/lib/game/grenade'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { ClipTiming } from '../src/lib/game/clips'
import { SKILL } from '../src/lib/game/skills'
import { amountOf, give } from '../src/lib/game/inventory'
import { weaponOf } from '../src/lib/game/weapons'
import { endsTurn } from '../src/lib/game/spend'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import { DUMMIES_AT } from '../src/lib/game/provingGround'
import { provingGroundBlocks } from '../src/lib/game/provingTerrain'
import { TerrainQuery } from '../src/lib/game/terrain'
import {
  BEARING_RAMP,
  BEARING_STEP,
  TargetPress,
  createTargeting,
  headingOfYaw,
  pressOf,
  strike,
  takeInHand,
  turnBearing
} from '../src/lib/game/targeting'
import type { StrikeOrder } from '../src/lib/game/targeting'
import type { BattleEvent } from '../src/lib/game/events'

const HERO = 14

const pigAt = (x: number, z: number, pigClass = HERO): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x, z, heading: 0, pigClass }]
  })
  return game.players[0].pigs[0]
}

/** The proving ground's ground, and its highest point — the exe's ceiling
 * `[map+0x30]` (lib/game/terrain.ts, `peak`). */
const field = new TerrainQuery(provingGroundBlocks())
const ceiling = field.peak
/** The nearest dummy, the target of every flight here. */
const target = { x: DUMMIES_AT[0].x, y: field.height(DUMMIES_AT[0].x, DUMMIES_AT[0].z), z: DUMMIES_AT[0].z }

/** Fly one frame at a time until `until` holds, at most `limit` frames;
 * answers the frames flown and the bombs let go, each with the frame. */
const fly = (
  ship: Airship,
  until: (ship: Airship) => boolean,
  limit = 2000
): { frames: number; drops: { frame: number; drop: BombDrop }[] } => {
  const drops: { frame: number; drop: BombDrop }[] = []
  let frames = 0
  while (!until(ship) && frames < limit) {
    const drop = stepAirship(ship)
    frames++
    if (drop !== null && drop.cargo === Cargo.Bombs) drops.push({ frame: frames, drop })
  }
  return { frames, drops }
}

test.describe('the press', () => {
  test('58 in hand opens the targeting view, and its bearing starts at nothing', { tag: '@nodata' }, () => {
    const state = createTargeting()
    state.bearing = 0x300
    // exe: targeting.md — byte map 0x493DC4 sends 57..59 to 0x493C29, which
    // raises the flag (0x493C71) and zeroes `[game+0x45E]` (0x493C77).
    takeInHand(state, SKILL.AIR_STRIKE)
    expect(state.open).toBe(true)
    expect(state.bearing).toBe(0)
    // exe: airstrike-press.md — no gauge, so the press reaches the fire
    // switch, whose arm for 57..59 (0x493F93) places and fires at once.
    expect(pressOf(state, SKILL.AIR_STRIKE)).toBe(TargetPress.Strike)
    expect(weaponOf(SKILL.AIR_STRIKE).power).toBe(false)
  })

  test('the strike goes on the bare ground — no snap — and the view closes', { tag: '@nodata' }, () => {
    const state = createTargeting()
    takeInHand(state, SKILL.AIR_STRIKE)
    const placer = pigAt(0, 0)
    // A point 300 from the dummy: 34's snap would take the dummy (inside
    // 1024), 58's arm does not call the snap at all (0x493F93..0x49420F).
    const order = strike(state, placer, { x: 3000, y: 0, z: 300 })
    expect(order.target).toEqual({ x: 3000, y: 0, z: 300 })
    // exe: 0x4941FB — the view is down; with it down a press does nothing.
    expect(state.open).toBe(false)
    expect(pressOf(state, SKILL.AIR_STRIKE)).toBe(TargetPress.None)
    // exe: 0x4940E6..0x4940FD — the pig turns to face the strike: +x from the
    // origin is heading π/2 in this engine.
    expect(order.facing).toBeCloseTo(Math.atan2(3000, 300), 2)
  })

  test('PAGE DOWN turns the bearing up by a ramp, PAGE UP down, and it wraps', { tag: '@nodata' }, () => {
    const state = createTargeting()
    takeInHand(state, SKILL.AIR_STRIKE)
    // exe: airstrike-press.md — a fresh press sets the ramp to 2 (0x4962A7),
    // each held frame adds 2, at most 0x40 (0x49637B..0x49639D).
    expect([BEARING_STEP, BEARING_RAMP]).toEqual([2, 0x40])
    const seen: number[] = []
    for (let frame = 0; frame < 4; frame++) {
      turnBearing(state, 1)
      seen.push(state.bearing)
    }
    expect(seen).toEqual([2, 6, 12, 20])
    for (let frame = 0; frame < 40; frame++) turnBearing(state, 1)
    expect(state.ramp).toBe(0x40)
    // Let go, then PAGE UP fresh: down by 2, wrapping below 0 into the turn
    // (0x4963AE..0x4963C6).
    turnBearing(state, 0)
    state.bearing = 1
    turnBearing(state, -1)
    expect(state.bearing).toBe(0xfff)
    // The bearing is what the press keeps on the pig (0x493FE4).
    expect(strike(state, pigAt(0, 0), { x: 100, y: 0, z: 0 }).bearing).toBe(0xfff)
  })
})

test.describe('the airship comes in', () => {
  test('16384 back along the bearing, 2048 over the highest ground, at 128 a frame', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0, ceiling, Cargo.Bombs)
    // exe: airship.md, 0x470472 — 0x4000 along (−0x400 − bearing) & 0xFFF,
    // which for bearing 0 is 0xC00: straight down z. The exe's tables and its
    // truncation put it a unit either side of the round figure.
    expect(Math.abs(ship.x - target.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(ship.z - (target.z - 16384))).toBeLessThanOrEqual(1)
    // exe: 0x4704A8 — the map's ceiling `[map+0x30]` plus 0x800 for kind 5.
    expect(STRIKE_HEIGHT).toBe(0x800)
    expect(ship.y).toBe(ceiling - 2048)
    // exe: 0x47050E — speed 0x80.
    expect(ship.speed).toBe(128)
  })

  test('its hull faces (0x400 − bearing) & 0xFFF, straight at the target', { tag: '@nodata' }, () => {
    const bearing = 0x123
    const ship = launchAirship(target, bearing, ceiling, Cargo.Bombs)
    // exe: airship.md, 0x49996C — the constructor's `[+0x148]` is
    // (0x400 − yaw) & 0xFFF of the yaw it was built with.
    expect(ship.yaw).toBe((0x400 - bearing) & 0xfff)
    expect(ship.heading).toBe(ship.yaw)
    // …and inbound the hull is turned onto the bearing of the target every
    // frame (0x49CE11..0x49CE2A), which from where it came in is that same
    // yaw, to the unit the truncated position allows.
    stepAirship(ship)
    expect(Math.abs(ship.heading - ship.yaw)).toBeLessThanOrEqual(1)
    // As drawn: this engine's heading of that exe yaw.
    const airships = createAirships(
      { ceiling, lobs: { drop: () => null }, camera: createStrikeCamera({ blast: { marker: () => {} } }), release: () => {}, finished: () => {} },
      () => {}
    )
    airships.launch(target, bearing, Cargo.Bombs)
    expect(airships.all()[0].heading).toBeCloseTo(headingOfYaw(ship.yaw), 9)
  })

  test('it slows by a 32nd a frame near the target and stops dead over it, holding the turn', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0, ceiling, Cargo.Bombs)
    // exe: 0x49CBFD — inbound, the turn is held.
    expect(holdsTurn(ship)).toBe(true)
    let frames = 0
    let slowed = 0
    while (!ship.arrived && frames < 1000) {
      const was = { speed: ship.speed, away: Math.trunc(Math.hypot(ship.x - target.x, ship.z - target.z)) }
      stepAirship(ship)
      frames++
      expect(holdsTurn(ship)).toBe(true)
      if (ship.arrived) break
      // exe: 0x49D35B..0x49D395 — under 0xA00 of the target it loses a 32nd
      // a frame, truncated, to a floor of 16; further out it keeps its 128.
      const away = Math.trunc(Math.hypot(ship.x - target.x, ship.z - target.z))
      if (away < 0xa00 && away > 0x80) {
        expect(ship.speed).toBe(Math.max(Math.trunc((was.speed * 31) / 32), 16))
        slowed++
      } else expect(ship.speed).toBe(was.speed)
      expect(away).toBeLessThan(was.away)
    }
    expect(ship.arrived).toBe(true)
    expect(slowed).toBeGreaterThan(10)
    // exe: 0x49D314 — arrived inside max(speed + 8, 0x88) of the target, and
    // for kind 5 the speed is parked and set to 0 (0x49D347).
    const away = Math.hypot(ship.x - target.x, ship.z - target.z)
    expect(away).toBeLessThan(Math.max(ship.parked + 8, 0x88))
    expect(ship.speed).toBe(0)
    expect(ship.hovering).toBe(true)
    // 16384 at 128 a frame is 128 frames; the slowing over the last 2560 adds
    // to it.
    expect(frames).toBeGreaterThan(128)
  })
})

test.describe('the five bombs', () => {
  test('one each fifth hover frame, fanned in pitch fore and aft on its own yaw', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0x200, ceiling, Cargo.Bombs)
    fly(ship, (one) => one.hovering)
    const over = { x: ship.x, y: ship.y, z: ship.z }
    const { drops } = fly(ship, (one) => !one.hovering)
    // exe: airship.md, cargo 1 (0x49B48E) — counts 0, 5, 10, 15 and 20 while
    // fewer than five are away.
    expect(drops.map(({ frame }) => frame)).toEqual([1, 6, 11, 16, 21])
    // exe: 0x49B562..0x49B582 — the aim ((n − 4) << 9) & 0xFFF: level back,
    // 45° down back, straight down, 45° down ahead, level ahead.
    expect(drops.map(({ drop }) => drop.aim)).toEqual([0x800, 0xa00, 0xc00, 0xe00, 0])
    for (const { drop } of drops) {
      // exe: 0x49B56F — the yaw is the airship's `[+0x148]`, every one.
      expect(drop.yaw).toBe(ship.yaw)
      // exe: 0x49B514..0x49B525 — charge 0x800, half the gauge.
      expect(drop.charge).toBe(0x800)
      // exe: 0x49B597..0x49B599 — `y − radius − 0x20` under the airship,
      // the radius kind 5's collider's 1024 (0x499D5B).
      expect(AIRSHIP_RADIUS).toBe(HULL_SHAPES[5].up)
      expect(AIRSHIP_RADIUS).toBe(1024)
      expect(drop.at).toEqual({ x: Math.trunc(over.x), y: Math.trunc(over.y) + 1024 + DROP_GAP, z: Math.trunc(over.z) })
    }
  })

  test('the hover ends as soon as the last is away, and it flies on the way it came', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0, ceiling, Cargo.Bombs)
    fly(ship, (one) => one.hovering)
    const parked = ship.parked
    const hover = fly(ship, (one) => !one.hovering)
    // exe: 0x49B48E — at count 25 the count jumps to 35 and the speed comes
    // back; the next frame finds 35 and the hover is over (0x49D2D6).
    expect(hover.frames).toBe(27)
    expect(ship.speed).toBe(parked)
    expect(holdsTurn(ship)).toBe(false)
    // exe: 0x49D3C2..0x49D3E5 — then it gains a 31st a frame, up to 256.
    const was = ship.speed
    stepAirship(ship)
    expect(ship.speed).toBe(Math.trunc((was * 32) / 31))
    fly(ship, (one) => one.speed === 256, 200)
    expect(ship.speed).toBe(256)
    // On the heading it came in on (0x49CD45: arrived, the hull is no longer
    // turned): bearing 0 came in up z and goes on up z.
    expect(ship.z).toBeGreaterThan(target.z + 1000)
  })

  test('row 2: fifty points over 2048, on contact', { tag: '@nodata' }, () => {
    const bomb = lobOf(AIRSHIP_BOMB)!
    // exe: airship.md § The bombs, row 2 at 0x4C2080 — id 390 WE_BOMB, speed
    // 200, +0x04 2048, +0x08 2600, +0x0C 6400, arming 5, fuse 0, +0x1C 0
    // (contact), +0x1D 0 (no hand-detonate), material 409/409.
    expect(bomb).toMatchObject({
      id: 390,
      kind: 2,
      speed: 200,
      blast: 2048,
      force: 2600,
      damage: 6400,
      arming: 5,
      fuse: 0,
      contact: true,
      handDetonate: false
    })
    expect(bomb.damage / DAMAGE_UNIT).toBe(50)
    // exe: 0x434115 — its destructor spawns 0x57, which reads row 0.
    expect(bomb.effect).toBe(0x57)
  })

  test('the drops go into the lobs, on the yaw as this engine heads it', { tag: '@nodata' }, () => {
    const dropped: { skill: number; heading: number; aim: number; charge: number }[] = []
    const events: BattleEvent[] = []
    const airships = createAirships(
      {
        ceiling,
        lobs: {
          drop: (skill, at, heading, aim, charge) => {
            dropped.push({ skill, heading, aim, charge })
            return lob(skill, at, heading, aim, charge, () => 0)
          }
        },
        camera: createStrikeCamera({ blast: { marker: () => {} } }),
        release: () => {},
        finished: () => {}
      },
      (event) => events.push(event)
    )
    airships.launch(target, 0, Cargo.Bombs)
    expect(airships.holding()).toBe(true)
    for (let frame = 0; frame < 400; frame++) airships.update(FRAME_SECONDS)
    expect(dropped).toHaveLength(5)
    for (const one of dropped) {
      expect(one.skill).toBe(AIRSHIP_BOMB)
      // Bearing 0: the airship's yaw is 0x400, up z — heading 0 here.
      expect(one.heading).toBeCloseTo(headingOfYaw(0x400), 9)
    }
    // exe: 0x49B6BD — L_MORT per drop.
    expect(events.filter((event) => event.kind === 'bombDropped')).toHaveLength(5)
  })
})

test.describe('it leaves', () => {
  test('climbs past ±15871, leaves thirty-five frames on, and is gone past ±31230', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0, ceiling, Cargo.Bombs)
    fly(ship, (one) => one.arrived && !one.hovering)
    const level = ship.y
    // exe: 0x49D0E8..0x49D18D — outside ±15871 it climbs 32 a frame…
    fly(ship, (one) => one.outside > 0)
    expect(Math.trunc(ship.z)).toBeGreaterThan(15871)
    expect(ship.y).toBe(level - 32)
    // …and past 35 frames of it, it is LEAVING (0x49D1B6).
    fly(ship, (one) => one.leaving)
    expect(ship.outside).toBe(36)
    expect(ship.y).toBe(level - 36 * 32)
    // exe: 0x49CC60 — leaving, 64 a frame.
    const high = ship.y
    stepAirship(ship)
    expect(ship.y).toBe(high - 64)
    // exe: 0x49CC9E..0x49CD2B — gone past ±31230, the drone stopped.
    fly(ship, (one) => one.gone)
    expect(ship.gone).toBe(true)
    expect(ship.playing).toBe(false)
    expect(Math.trunc(ship.z)).toBeGreaterThan(31230)
  })
})

test.describe('the drone', () => {
  test('EN_BIP fades in, follows the speed, murmurs over the target', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0, ceiling, Cargo.Bombs)
    // exe: airship.md, 0x49CF99..0x49D001 — the ramp climbs 4 a frame from 0
    // (0x499A20) and the sound starts at 0x18: the sixth frame, at volume 0,
    // pitch min(speed/2 + 0x50, 0xA0).
    fly(ship, (one) => one.playing)
    expect(ship.ramp).toBe(0x18)
    // Every frame after that the volume follows the ramp up to 0x50
    // (0x49D021)…
    stepAirship(ship)
    expect(ship.volume).toBe(4)
    fly(ship, (one) => one.ramp >= 0x50 + 0x18)
    expect(ship.volume).toBe(0x50)
    // …and then min(0x50, speed + 10) (0x49D05E..0x49D075), with the pitch
    // min(speed/2 + 0x50, 0x8C) (0x49D07A..0x49D09F): 128 a frame is 0x8C.
    stepAirship(ship)
    expect(ship.volume).toBe(0x50)
    expect(ship.pitch).toBe(0x8c)
    // Hovering, the speed is 0: ten, at pitch 0x50.
    fly(ship, (one) => one.hovering)
    stepAirship(ship)
    expect(ship.volume).toBe(10)
    expect(ship.pitch).toBe(0x50)
  })
})

test.describe('the call', () => {
  /** Clip 80 at forty frames, and nothing else timed. */
  const CLIP_FRAMES = 40
  const clips = (): ClipTiming[] => {
    const all: ClipTiming[] = []
    all[weaponOf(SKILL.AIR_STRIKE).attackClip] = { frameCount: CLIP_FRAMES }
    return all
  }

  test('the HERO carries it, it ends the turn, and it plays clip 80', { tag: '@nodata' }, () => {
    const hero = pigAt(0, 0)
    expect(amountOf(hero.carrying, SKILL.AIR_STRIKE)).toBeGreaterThan(0)
    // exe: spend.ts's table — record 58's +0x1C is 1.
    expect(endsTurn(SKILL.AIR_STRIKE)).toBe(true)
    // exe: the skill record 0x4D7320 + 58·80 — attack clip 80.
    expect(weaponOf(SKILL.AIR_STRIKE).attackClip).toBe(80)
  })

  test('no fuse: the whistle and clip 80 on the press, then the airship is sent', { tag: '@nodata' }, () => {
    const grunt = pigAt(0, 0, 0)
    give(grunt.carrying, SKILL.AIR_STRIKE, 1)
    grunt.holding = SKILL.AIR_STRIKE
    const events: BattleEvent[] = []
    const sent: { target: StrikeOrder['target']; bearing: number }[] = []
    const call = createAirStrike(
      { clips: clips(), airships: { launch: (to, bearing) => sent.push({ target: to, bearing }) } },
      (event) => events.push(event)
    )
    const order: StrikeOrder = { target: { ...target }, bearing: 0x40, facing: 0 }
    expect(call.begin(grunt, order)).toBe(true)
    expect(call.begin(grunt, order)).toBe(false)
    // exe: objects/airship.md — `Pig::Fire`'s arm for 58..62, 0x469579, calls
    // `Pig::Attack` 0x469610 in the press itself (57's 0x469554 falls into it),
    // and 0x469610 clears the fuse flag first (0x46961B): no ten-frame fuse.
    // exe: airstrike-press.md, 0x469BC9 — `Pig::Attack` spends the slot,
    // puts clip 80 on and the pig whistles. All of it before any frame runs.
    expect(events).toContainEqual({ kind: 'clip', pig: grunt.id, index: 80, once: true })
    expect(events).toContainEqual({ kind: 'strikeCalled', pig: grunt.id })
    expect(amountOf(grunt.carrying, SKILL.AIR_STRIKE)).toBe(0)
    expect(sent).toHaveLength(0)
    expect(call.running()).toBe(true)
    // The clip is counted from the press: one frame short of its end, the
    // airship is not sent yet.
    call.update((CLIP_FRAMES - 1) / CLIP_FPS)
    expect(sent).toHaveLength(0)
    expect(events.filter((event) => event.kind === 'clip')).toHaveLength(1)
    // exe: hero-five.md, 0x47CD2D at the clip's end (byte map 0x473638) —
    // `0x470430(5, 1)` at the target and bearing the press kept.
    call.update(1.5 / CLIP_FPS)
    expect(call.running()).toBe(false)
    expect(sent).toEqual([{ target: order.target, bearing: 0x40 }])
    // The last one spent: the hands are empty.
    expect(grunt.holding).toBeNull()
  })
})
