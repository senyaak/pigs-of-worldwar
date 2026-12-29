// PHASE 002 (domain) — 57 SPECIAL OPS, the HERO's airlift: the press, the pig
// aboard, the airship's flight with it, and the drop over the target. Pure.
//
// `[exe]` `objects/airship.md` (the disasm repo): `Pig::Fire`'s arm for 57
// whistles (0x469554) and runs on into `Pig::Attack` (0x469579 → 0x469610),
// whose arm 0x469B4C sends the airship with cargo 4 and the pig aboard; the
// cargo arm 0x49B05F lets the pig go on hover count 5 through
// `Pig::DropFromAirship` (0x471640). The press is 58's
// (`weapons/fire/airstrike-press.md`). lib/game/specialOps.ts,
// lib/game/airship.ts, lib/game/airships.ts.
//
// The flights are flown on the proving ground's own map, at its own dummies
// (lib/game/provingGround.ts), the way unit/airStrike.spec.ts flies 58's.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import {
  AIRSHIP_RADIUS,
  Cargo,
  DROP_GAP,
  HOVER_FRAMES,
  PIG_DROP_SPEED,
  PIG_HALF_UP,
  holdsTurn,
  launchAirship,
  stepAirship
} from '../src/lib/game/airship'
import type { Airship, PigDrop } from '../src/lib/game/airship'
import { createAirships } from '../src/lib/game/airships'
import { createStrikeCamera } from '../src/lib/game/strikeCamera'
import { airlift } from '../src/lib/game/specialOps'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { TURN_ROW } from '../src/lib/game/handRow'
import { NO_PAIRS } from '../src/lib/game/controls'
import { createHomingAim } from '../src/lib/game/homingAim'
import { STILL_STICK } from '../src/lib/game/stick'
import { amountOf, give } from '../src/lib/game/inventory'
import { ANIM, createLocomotion, restingY, updateLocomotion } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { weaponOf } from '../src/lib/game/weapons'
import { DUMMIES_AT } from '../src/lib/game/provingGround'
import { provingGroundBlocks } from '../src/lib/game/provingTerrain'
import { TerrainQuery } from '../src/lib/game/terrain'
import { TargetPress, createTargeting, headingOfYaw, pressOf, takeInHand } from '../src/lib/game/targeting'
import type { StrikeOrder } from '../src/lib/game/targeting'
import type { Point } from '../src/lib/game/pose'
import type { BattleEvent } from '../src/lib/game/events'

const HERO = 14

const pigAt = (x: number, z: number, pigClass = HERO): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x, z, heading: 0, pigClass }]
  })
  return game.players[0].pigs[0]
}

/** The proving ground's ground, its highest point (the exe's ceiling), and
 * the nearest dummy as the point aimed at. */
const field = new TerrainQuery(provingGroundBlocks())
const ceiling = field.peak
const target = { x: DUMMIES_AT[0].x, y: field.height(DUMMIES_AT[0].x, DUMMIES_AT[0].z), z: DUMMIES_AT[0].z }

/** Fly one frame at a time until `until` holds; answers the frames flown and
 * the pig drops, each with the frame. */
const fly = (
  ship: Airship,
  until: (ship: Airship) => boolean,
  limit = 2000
): { frames: number; drops: { frame: number; drop: PigDrop }[] } => {
  const drops: { frame: number; drop: PigDrop }[] = []
  let frames = 0
  while (!until(ship) && frames < limit) {
    const drop = stepAirship(ship)
    frames++
    if (drop !== null && drop.cargo === Cargo.Pig) drops.push({ frame: frames, drop })
  }
  return { frames, drops }
}

test.describe('the press', () => {
  test('57 in hand opens the targeting view, and one press puts the point down and fires', { tag: '@nodata' }, () => {
    const state = createTargeting()
    state.bearing = 0x300
    // exe: airstrike-press.md, targeting.md — byte map 0x493DC4 sends 57..59
    // to 0x493C29: the view up (0x493C71), the bearing zeroed (0x493C77).
    takeInHand(state, SKILL.SPECIAL_OPS)
    expect(state.open).toBe(true)
    expect(state.bearing).toBe(0)
    // exe: 0x494424 — 57 is byte 0x12 of the fire switch's map, entry 18 =
    // 0x493F93, which places and fires at once; no gauge (record +0x14 0).
    expect(pressOf(state, SKILL.SPECIAL_OPS)).toBe(TargetPress.Strike)
    expect(weaponOf(SKILL.SPECIAL_OPS).power).toBe(false)
  })

  test('its PAGE keys turn the bearing, as 58 AIR STRIKE does', { tag: '@nodata' }, () => {
    const hero = pigAt(0, 0)
    hero.holding = SKILL.SPECIAL_OPS
    const aim = createHomingAim({ height: (x, z) => field.height(x, z), pigs: () => [hero], things: () => [] }, () => {})
    aim.hand(hero, SKILL.SPECIAL_OPS, TURN_ROW)
    expect(aim.open()).toBe(true)
    // exe: airstrike-press.md, 0x49633F..0x496352 — the PAGE-key block runs
    // for 57, 58 and 59: PAGE DOWN (+1) turns the bearing up by the fresh
    // ramp of 2 (0x4962A7).
    aim.update(FRAME_SECONDS, hero, 0, 0, 1, false, NO_PAIRS, STILL_STICK)
    const order = aim.strike(hero)
    expect(order).not.toBeNull()
    expect(order!.bearing).toBe(2)
    expect(aim.open()).toBe(false)
  })

  test('the HERO carries it, and it ends the turn', { tag: '@nodata' }, () => {
    const hero = pigAt(0, 0)
    // exe: skills/class-records.md — the HERO's kit holds 57.
    expect(amountOf(hero.carrying, SKILL.SPECIAL_OPS)).toBeGreaterThan(0)
    // exe: turns/clock-hold.md — record 57 (0x4D84D0) +0x18 0, +0x1D 1: it
    // holds the clock to the end of the turn like an ordinary weapon.
    expect(endsTurn(SKILL.SPECIAL_OPS)).toBe(true)
  })
})

test.describe('the airlift', () => {
  test('one frame: the whistle, the slot spent, out of the building, and aboard', { tag: '@nodata' }, () => {
    const grunt = pigAt(0, 0, 0)
    give(grunt.carrying, SKILL.SPECIAL_OPS, 1)
    grunt.holding = SKILL.SPECIAL_OPS
    const events: BattleEvent[] = []
    const left: Pig[] = []
    const sent: { target: Point; bearing: number; pig: Pig }[] = []
    const order: StrikeOrder = { target: { ...target }, bearing: 0x40, facing: 0 }
    airlift(
      { airships: { airlift: (to, bearing, pig) => sent.push({ target: to, bearing, pig }) }, leave: (pig) => left.push(pig) },
      (event) => events.push(event),
      grunt,
      order
    )
    // exe: airship.md — 0x469554 whistles, P_WHISTL, and runs on into
    // 0x469579's `call 0x469610` in the same press: no fuse (0x46961B clears it).
    expect(events).toEqual([{ kind: 'airlifted', pig: grunt.id }])
    // exe: 0x469610 spends the slot; the last one spent, the hands are empty.
    expect(amountOf(grunt.carrying, SKILL.SPECIAL_OPS)).toBe(0)
    expect(grunt.holding).toBeNull()
    // exe: 0x469B7F..0x469BAC — out of the vehicle or building, by no door.
    expect(left).toEqual([grunt])
    // exe: 0x469B58, 0x469B61 — `0x470430(5, 4)` at the target and bearing
    // the press kept, with THIS pig aboard.
    expect(sent).toEqual([{ target: order.target, bearing: 0x40, pig: grunt }])
  })

  test('aboard until the drop: not on the field, and the turn held', { tag: '@nodata' }, () => {
    const hero = pigAt(0, 0)
    const released: { pig: Pig; at: Point; heading: number }[] = []
    const events: BattleEvent[] = []
    const airships = createAirships(
      {
        ceiling,
        lobs: { drop: () => null },
        camera: createStrikeCamera({ blast: { marker: () => {} } }),
        release: (pig, at, heading) => released.push({ pig, at, heading }),
        finished: () => {}
      },
      (event) => events.push(event)
    )
    airships.airlift(target, 0, hero)
    // exe: 0x469B61, 0x469B7B — aboard, not drawn.
    expect(airships.carrying(hero)).toBe(true)
    expect(airships.holding()).toBe(true)
    let frames = 0
    while (released.length === 0 && frames < 400) {
      airships.update(FRAME_SECONDS)
      frames++
      if (released.length === 0) expect(airships.carrying(hero)).toBe(true)
    }
    expect(released).toHaveLength(1)
    expect(released[0].pig).toBe(hero)
    // exe: 0x471692 — drawn again: no longer aboard.
    expect(airships.carrying(hero)).toBe(false)
    // exe: 0x49B268 — P_SQUEA1 as it goes.
    expect(events).toContainEqual({ kind: 'pigDropped', pig: hero.id, at: released[0].at })
    // exe: 0x49D2C9 — still hovering: the turn waits on.
    expect(airships.holding()).toBe(true)
    // …until the hover ends, and it holds nothing as it flies off.
    for (let frame = 0; frame < 20; frame++) airships.update(FRAME_SECONDS)
    expect(airships.holding()).toBe(false)
    expect(airships.all()).toHaveLength(1)
  })
})

test.describe('the flight with the pig aboard', () => {
  test('cargo 4, and the pig let go on the fifth hover frame under the airship', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0x300, ceiling, Cargo.Pig)
    // exe: 0x469B58 — `0x470430(5, 4)`, cargo 4 with the pig from the start.
    expect(ship.cargo).toBe(4)
    expect(ship.aboard).toBe(true)
    fly(ship, (one) => one.hovering)
    const over = { x: ship.x, y: ship.y, z: ship.z }
    const heading = ship.heading
    const { drops } = fly(ship, (one) => !one.hovering)
    // exe: 0x49B07E..0x49B093 — on count 5, once: the second hover frame
    // the controller runs is count 0, so count 5 is the sixth.
    expect(drops.map(({ frame }) => frame)).toEqual([6])
    expect(ship.aboard).toBe(false)
    const [{ drop }] = drops
    // exe: 0x49B140..0x49B144 — the pig's body at the airship's x and z,
    // `y − radius − its own [shape+0x24] − 0x20` (Y-up), and its soles its own
    // half-height lower again. The radius is kind 5's 1024 (0x499D5B), the
    // pig's half-height 160 (movement/collision-box.md, 0x466F19: 320 tall).
    expect(AIRSHIP_RADIUS).toBe(1024)
    expect(PIG_HALF_UP).toBe(160)
    expect(DROP_GAP).toBe(0x20)
    expect(drop.at).toEqual({
      x: Math.trunc(over.x),
      y: Math.trunc(over.y) + 1024 + 160 + 0x20 + 160,
      z: Math.trunc(over.z)
    })
    // exe: 0x49B190..0x49B1A6 — the pig's `[pig+0x174]` is the hull's own
    // angle read back, which the flight set to the heading negated (0x49CE1C).
    expect(drop.yaw).toBe(-heading & 0xfff)
  })

  test('the hover ends ten frames after the drop, the speed given back', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0, ceiling, Cargo.Pig)
    fly(ship, (one) => one.hovering)
    const parked = ship.parked
    const hover = fly(ship, (one) => !one.hovering)
    // exe: 0x49B05F..0x49B078 — at count 15 the count jumps to 35 and the
    // speed comes back; the next frame finds 35 and the hover is over
    // (0x49D2D6). Counts 0..15 and the frame that ends it: seventeen.
    expect(HOVER_FRAMES).toBe(35)
    expect(hover.frames).toBe(17)
    expect(ship.speed).toBe(parked)
    expect(holdsTurn(ship)).toBe(false)
  })

  test('nothing is let go once the pig is gone', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0, ceiling, Cargo.Pig)
    // exe: 0x49B08B..0x49B093 — `[+0x13C]` null: the count-5 arm does nothing.
    ship.aboard = false
    const { drops } = fly(ship, (one) => one.arrived && !one.hovering)
    expect(drops).toHaveLength(0)
  })
})

test.describe('the drop', () => {
  test('ten a frame straight down, wearing clip 80 until it touches, and it lands at the target', { tag: '@nodata' }, () => {
    const hero = pigAt(0, 0)
    const falls: { at: Point; heading: number }[] = []
    const airships = createAirships(
      { ceiling, lobs: { drop: () => null }, camera: createStrikeCamera({ blast: { marker: () => {} } }), release: (_pig, at, heading) => falls.push({ at, heading }), finished: () => {} },
      () => {}
    )
    airships.airlift(target, 0x123, hero)
    for (let frame = 0; frame < 400 && falls.length === 0; frame++) airships.update(FRAME_SECONDS)
    expect(falls).toHaveLength(1)
    const [{ at, heading }] = falls
    // exe: 0x471685..0x471696 — `0x4A9100(10, pitch 0xC00, 0, 0)`: the
    // velocity SET to ten a frame, straight down (Y-down: +y).
    expect(PIG_DROP_SPEED).toBe(10)
    // Put where the drop has it, the way the battle's `airDrop` puts the acting
    // pig's own state (lib/game/battle/flight.ts): a state is built standing.
    const loco = createLocomotion(field, at.x, at.z, heading, { y: at.y, obstruction: NO_OBSTACLES })
    loco.y = at.y
    loco.airborne = {
      vx: 0,
      vy: fromExeSpeed(PIG_DROP_SPEED),
      vz: 0,
      bouncing: true,
      pushIn: null,
      touched: false,
      hurled: true,
      dropped: true
    }
    // exe: 0x471680 — SetAnim(80) — and the pig wears it while it falls…
    updateLocomotion(loco, field, { walk: 0, turn: 0, jump: false }, STEP_SECONDS)
    expect(loco.clip).toBe(ANIM.AIRLIFT_DROP)
    expect(ANIM.AIRLIFT_DROP).toBe(80)
    expect(loco.y).toBeGreaterThan(at.y)
    for (let step = 0; step < 4000 && loco.airborne !== null; step++) {
      updateLocomotion(loco, field, { walk: 0, turn: 0, jump: false }, STEP_SECONDS)
    }
    expect(loco.airborne).toBeNull()
    // …and comes down where it was aimed: the airship stops inside
    // `max(speed + 8, 0x88)` of the target (0x49D304..0x49D314) and the pig
    // falls straight, so it rests within that of the point.
    expect(Math.hypot(loco.x - target.x, loco.z - target.z)).toBeLessThan(0x88 + 1)
    expect(loco.y).toBeCloseTo(restingY(field, loco.x, loco.z), 0)
    // Facing the hull's own angle, read as this engine heads it.
    expect(heading).toBeCloseTo(headingOfYaw(-airships.flights()[0].heading & 0xfff), 9)
  })
})
