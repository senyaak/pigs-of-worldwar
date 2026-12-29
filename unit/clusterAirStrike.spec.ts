// PHASE 002 (domain) — 59 CLUSTER AIR STRIKE, the HERO's: 58's press, call and
// airship with one argument different — three fire bombs, each bursting in the
// air into four fire-rain droplets. Pure.
//
// `objects/airship.md` (the disasm repo): the dispatcher's arms 0x47CD2D and
// 0x47CD59 send the same airship with cargo 1 and cargo 2; cargo 2's arm of
// the over-target routine is 0x49B286; the fire bomb is row 3 at 0x4C20A8,
// its destructor 0x434248 (`weapons/fire/on-hit-body-switch.md`: four
// droplets a bomb, twelve in all; senyaak/pigs-disasm#319). Its camera:
// `objects/airship-camera.md`. lib/game/airStrike.ts, lib/game/airship.ts,
// lib/game/airships.ts, lib/game/grenade.ts (`FIRE_BOMB`), lib/game/lobs.ts,
// lib/game/strikeCamera.ts.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { AIM_UNITS } from '../src/lib/game/aim'
import {
  AIRSHIP_RADIUS,
  BOMB_LOADS,
  Cargo,
  DROP_GAP,
  launchAirship,
  stepAirship
} from '../src/lib/game/airship'
import type { Airship, BombDrop } from '../src/lib/game/airship'
import { BOMB_ROW, createAirships } from '../src/lib/game/airships'
import type { Airships } from '../src/lib/game/airships'
import { STRIKE_CARGO, createAirStrike } from '../src/lib/game/airStrike'
import { FRAME_SECONDS, fromExeFrames } from '../src/lib/game/ballistics'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { ClipTiming } from '../src/lib/game/clips'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { AIRSHIP_BOMB, DROPLET, FIRE_BOMB, FUSE_JITTER, fuseSeconds, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { amountOf, give } from '../src/lib/game/inventory'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { CLEARS_SEAT } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { StrikeLook, createStrikeCamera, seatOf } from '../src/lib/game/strikeCamera'
import type { StrikeCamera } from '../src/lib/game/strikeCamera'
import { TargetPress, createTargeting, pressOf, takeInHand } from '../src/lib/game/targeting'
import type { StrikeOrder } from '../src/lib/game/targeting'
import { weaponOf } from '../src/lib/game/weapons'
import { PROJECTILE_MODEL, SPAWNED_MODELS } from '../src/lib/game/ammo'
import { BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'
import { Place } from '../src/renderer/src/audio/ears'
import { terrain } from './fixture'

const CLUSTER = SKILL.CLUSTER_AIR_STRIKE

/** Flat ground at height 0, so the ceiling is 0 too. */
const field = terrain(() => 0)
const ceiling = field.peak
const target = { x: 1000, y: 0, z: -2000 }

const pigAt = (x: number, z: number, pigClass = 14): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x, z, heading: 0, pigClass }]
  })
  return game.players[0].pigs[0]
}

/** Fly one frame at a time until `until` holds; the frames flown and the
 * bombs let go, each with its frame. */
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
    if (drop !== null && drop.cargo !== Cargo.Pig) drops.push({ frame: frames, drop })
  }
  return { frames, drops }
}

/** A battle of lobs on the flat ground with nobody in it, an airship sender
 * whose bombs go into it, and the strike camera between them. */
const strike = (): {
  lobs: Lobs
  airships: Airships
  camera: StrikeCamera
  events: BattleEvent[]
  markers: { eye: Point; at: Point }[]
} => {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    events.push(event)
  }
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: field,
      obstacles: new ObstacleField([]),
      mines: { tread: () => false, laid: () => [], put: () => null } as never,
      pose: NO_POSE,
      random: () => 0
    },
    emit
  )
  const markers: { eye: Point; at: Point }[] = []
  const camera = createStrikeCamera({ blast: { marker: (eye, at) => markers.push({ eye, at }) } })
  const airships = createAirships({ ceiling, lobs, camera, release: () => {}, finished: () => {} }, emit)
  return { lobs, airships, camera, events, markers }
}

/** One engine step of everything, in the engine's order (lib/game/engine.ts). */
const step = ({ lobs, airships, camera }: ReturnType<typeof strike>): void => {
  lobs.update(STEP_SECONDS)
  airships.update(STEP_SECONDS)
  camera.update(lobs)
}

test.describe('the press and the call: 58 with one argument different', () => {
  test('59 opens the targeting view and fires at the one press', { tag: '@nodata' }, () => {
    const state = createTargeting()
    state.bearing = 0x300
    // exe: weapons/targeting.md — byte map 0x493DC4 sends 57..59 to 0x493C29,
    // which raises the view (0x493C71) and zeroes the bearing (0x493C77).
    takeInHand(state, CLUSTER)
    expect(state.open).toBe(true)
    expect(state.bearing).toBe(0)
    // exe: weapons/fire/airstrike-press.md — the fire switch's arm for 57..59,
    // 0x493F93, places and fires at once.
    expect(pressOf(state, CLUSTER)).toBe(TargetPress.Strike)
    // exe: the skill record 0x4D7320 + 59·80 — no gauge, clip 80, and it ends
    // the turn, all as 58's.
    expect(weaponOf(CLUSTER).power).toBe(false)
    expect(weaponOf(CLUSTER).attackClip).toBe(80)
    expect(endsTurn(CLUSTER)).toBe(true)
  })

  test('the whistle and clip 80 on the press, then the airship with cargo 2', { tag: '@nodata' }, () => {
    const CLIP_FRAMES = 40
    const clips: ClipTiming[] = []
    clips[80] = { frameCount: CLIP_FRAMES }
    const called = (skill: number): { events: BattleEvent[]; sent: { bearing: number; cargo: Cargo }[]; pig: Pig } => {
      const pig = pigAt(0, 0, 0)
      give(pig.carrying, skill, 1)
      pig.holding = skill
      const events: BattleEvent[] = []
      const sent: { bearing: number; cargo: Cargo }[] = []
      const call = createAirStrike(
        { clips, airships: { launch: (_to, bearing, cargo) => sent.push({ bearing, cargo }) } },
        (event) => events.push(event)
      )
      const order: StrikeOrder = { target: { ...target }, bearing: 0x40, facing: 0 }
      expect(call.begin(pig, order)).toBe(true)
      // exe: weapons/fire/airstrike-press.md, 0x469BC9 — `Pig::Attack`'s
      // switch sends 58 AND 59 to the same arm: slot spent, clip 80, whistle.
      expect(events).toContainEqual({ kind: 'clip', pig: pig.id, index: 80, once: true })
      expect(events).toContainEqual({ kind: 'strikeCalled', pig: pig.id })
      expect(amountOf(pig.carrying, skill)).toBe(0)
      expect(sent).toHaveLength(0)
      call.update((CLIP_FRAMES + 1) / CLIP_FPS)
      return { events, sent, pig }
    }
    const air = called(SKILL.AIR_STRIKE)
    const cluster = called(CLUSTER)
    // exe: weapons/fire/hero-five.md — 0x47CD2D pushes `(5, 1)` and 0x47CD59
    // pushes `(5, 2)`: the one argument apart.
    expect(STRIKE_CARGO.get(SKILL.AIR_STRIKE)).toBe(Cargo.Bombs)
    expect(STRIKE_CARGO.get(CLUSTER)).toBe(Cargo.FireBombs)
    expect(air.sent).toEqual([{ bearing: 0x40, cargo: 1 }])
    expect(cluster.sent).toEqual([{ bearing: 0x40, cargo: 2 }])
    expect(cluster.events).toEqual(air.events)
    expect(cluster.pig.holding).toBeNull()
  })

  test('the same flight in and over the target: only the cargo differs', { tag: '@nodata' }, () => {
    const one = launchAirship(target, 0x2a0, ceiling, Cargo.Bombs)
    const two = launchAirship(target, 0x2a0, ceiling, Cargo.FireBombs)
    // exe: objects/airship.md — the same sender 0x470430, the cargo copied
    // into the airship (0x49995B) and read by nothing but 0x49ABAB and the
    // over-target switch.
    expect({ ...two, cargo: Cargo.Bombs }).toEqual(one)
    fly(one, (ship) => ship.hovering)
    fly(two, (ship) => ship.hovering)
    expect({ ...two, cargo: Cargo.Bombs }).toEqual(one)
  })
})

test.describe('cargo 2: three fire bombs', () => {
  test('one each fifth hover frame, the middle three of 58\'s pitches', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0x200, ceiling, Cargo.FireBombs)
    fly(ship, (one) => one.hovering)
    const over = { x: ship.x, y: ship.y, z: ship.z }
    const parked = ship.parked
    const { frames, drops } = fly(ship, (one) => !one.hovering)
    // exe: objects/airship.md, cargo 2 (0x49B286) — counts 0, 5 and 10
    // (`count % 5`, 0x49B2AB) while fewer than three are away (0x49B2BB).
    expect(BOMB_LOADS[Cargo.FireBombs].count).toBe(3)
    expect(drops.map(({ frame }) => frame)).toEqual([1, 6, 11])
    // exe: 0x49B35C..0x49B376 — the aim ((n − 3) << 9) & 0xFFF: 45° down
    // back, straight down, 45° down ahead.
    expect(drops.map(({ drop }) => drop.aim)).toEqual([0xa00, 0xc00, 0xe00])
    for (const { drop } of drops) {
      expect(drop.cargo).toBe(Cargo.FireBombs)
      // exe: 0x49B369 — the airship's own yaw.
      expect(drop.yaw).toBe(ship.yaw)
      // exe: 0x49B30E..0x49B31F — the charge 0x800, as cargo 1's.
      expect(drop.charge).toBe(0x800)
      // exe: 0x49B391..0x49B393 — `y − radius − 0x20`, as cargo 1's.
      expect(drop.at).toEqual({
        x: Math.trunc(over.x),
        y: Math.trunc(over.y) + AIRSHIP_RADIUS + DROP_GAP,
        z: Math.trunc(over.z)
      })
    }
    // exe: 0x49B3DB — the camera is handed the one made with one already away,
    // the second, straight down.
    expect(drops.map(({ drop }) => drop.followed)).toEqual([false, true, false])
    // exe: 0x49B286..0x49B29F — at count 15 the count jumps to 35 and the speed
    // comes back; the next frame finds 35 and the hover is over (0x49D2D6).
    expect(frames).toBe(17)
    expect(ship.speed).toBe(parked)
  })

  test('…and 58\'s five are untouched: the third is the camera\'s', { tag: '@nodata' }, () => {
    const ship = launchAirship(target, 0x200, ceiling, Cargo.Bombs)
    fly(ship, (one) => one.hovering)
    const { drops } = fly(ship, (one) => !one.hovering)
    // exe: 0x49B5E1 — the one made with two already away.
    expect(drops.map(({ drop }) => drop.followed)).toEqual([false, false, true, false, false])
  })

  test('the airship lets them go as row 391, a mortar\'s report each', { tag: '@nodata' }, () => {
    const world = strike()
    // exe: 0x49B3A1 pushes 0x187 = 391, where cargo 1 pushes 0x186 (0x49B5A7).
    expect(BOMB_ROW[Cargo.FireBombs]).toBe(FIRE_BOMB)
    expect(BOMB_ROW[Cargo.Bombs]).toBe(AIRSHIP_BOMB)
    world.airships.launch(target, 0, Cargo.FireBombs)
    const fired: Lobbed[] = []
    for (let n = 0; n < 4000 && world.airships.flights().length > 0; n++) {
      step(world)
      for (const one of world.lobs.all()) if (one.skill === FIRE_BOMB && !fired.includes(one)) fired.push(one)
    }
    expect(fired).toHaveLength(3)
    // exe: 0x49B489 → 0x49B693 — cargo 2's arm jumps into cargo 1's
    // `Sound::Play(0x29 L_MORT)` (0x49B6BD).
    expect(world.events.filter((event) => event.kind === 'bombDropped')).toHaveLength(3)
  })
})

test.describe('the fire bomb', () => {
  test('row 3: timed, bursting in the air, with no blast of its own', { tag: '@nodata' }, () => {
    const row = lobOf(FIRE_BOMB)
    if (row === null) throw new Error('no fire bomb row')
    // exe: objects/airship.md § The bombs, row 3 at 0x4C20A8 — id 391
    // WE_FIRB, speed 200, blast 2048, force 2600, damage 6400, arming 3, fuse
    // 5, timed, no hand-detonate, material 409/409.
    expect(row).toMatchObject({
      id: 391,
      kind: 3,
      speed: 200,
      blast: 2048,
      force: 2600,
      damage: 6400,
      arming: 3,
      fuse: 5,
      contact: false,
      handDetonate: false,
      blastless: true
    })
    expect(row.damage / DAMAGE_UNIT).toBe(50)
    expect(row.friction).toBeCloseTo(409 / 4096, 6)
    // exe: 0x43208B — the fuse takes `rand() & 7`; 0x436967, 0x436A68, 0x43614C —
    // it goes off on its update 3 + 5 + 0..7 + 3, the first being the step's it
    // is let go in: still high in the air.
    expect(fuseSeconds(row, () => 0)).toBeCloseTo(fromExeFrames(10), 9)
    expect(fuseSeconds(row, () => 0.999)).toBeCloseTo(fromExeFrames(10 + FUSE_JITTER), 9)
    expect(FUSE_JITTER).toBe(7)
    // exe: 0x434248 — no effect spawned; and it leaves the owner's pointer
    // nil, through kind 5's tail (0x4344EF → 0x43484D → 0x43485A/0x434860).
    expect(row.effect).toBeUndefined()
    expect(CLEARS_SEAT.has(3)).toBe(true)
  })

  test('it bursts into four droplets: three a third of a turn apart, one straight up', { tag: '@nodata' }, () => {
    const world = strike()
    const heading = 0.7
    const bomb = world.lobs.drop(FIRE_BOMB, { x: 0, y: -3000, z: 0 }, heading, 0xc00, 0x800)
    if (bomb === null) throw new Error('no fire bomb')
    let frames = 0
    let last = { y: bomb.y, vy: bomb.vy }
    while (world.lobs.all().includes(bomb) && frames < 1000) {
      last = { y: bomb.y, vy: bomb.vy }
      world.lobs.update(FRAME_SECONDS)
      frames++
    }
    // With the rolls at nothing: the tenth frame (`fuseSeconds` above).
    expect(frames).toBe(10)
    const droplets = world.lobs.all()
    // exe: weapons/fire/on-hit-body-switch.md — kind 3's loop 0x434278..0x4344E9
    // makes four, every one id 409 (0x434376 and 0x434456).
    expect(droplets).toHaveLength(4)
    for (const droplet of droplets) {
      expect(droplet.skill).toBe(DROPLET)
      // exe: 0x43436C, 0x43444C — the bomb's own owner, the airship's bombs
      // being nobody's (the drop pushes a null owner, 0x49B39D).
      expect(droplet.owner).toBeUndefined()
    }
    const turn = (units: number): number => (units / AIM_UNITS) * 2 * Math.PI
    const near = (a: number, b: number): boolean => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-9
    const up = droplets.filter((one) => one.aim === 0x400)
    const ring = droplets.filter((one) => one.aim === 0x3e8)
    // exe: 0x434342 — three at aim 0x3E8 on the bomb's yaw + 0, 0x555, 0xAAA
    // (0x43432F), at charge 0xFFF (0x4342D7); 0x4343EF — last, one
    // at aim 0x400, yaw 0 (0x4343EA), charge 0xFFF (0x4343E1).
    expect(up).toHaveLength(1)
    expect(ring).toHaveLength(3)
    for (const offset of [0, 0x555, 0xaaa]) {
      expect(
        ring.filter((one) => near(one.heading, heading + turn(offset)) || near(one.heading, heading - turn(offset))),
        `a droplet ${offset} round`
      ).not.toHaveLength(0)
    }
    expect(up[0].heading).toBe(0)
    // Each made 40 higher than the one before (`y + 40·i`, 0x434354..0x434363),
    // the upright last: 120 over the first (game space, Y-down).
    const heights = droplets.map((one) => one.y).sort((a, b) => b - a)
    expect(heights.map((y) => heights[0] - y)).toEqual([0, 40, 80, 120])
    expect(up[0].y).toBe(heights[3])
    // exe: 0x410EAD — the last frame moved it by the velocity it began with;
    // 0x434357 — and the first is made at that height cut toward zero.
    expect(heights[0]).toBeCloseTo(Math.trunc(last.y + last.vy * FRAME_SECONDS), 6)
  })

  test('it is heard and makes no blast', { tag: '@nodata' }, () => {
    const world = strike()
    const bomb = world.lobs.drop(FIRE_BOMB, { x: 50, y: -3000, z: 60 }, 0, 0xc00, 0x800)
    if (bomb === null) throw new Error('no fire bomb')
    for (let n = 0; n < 100 && world.lobs.all().includes(bomb); n++) world.lobs.update(FRAME_SECONDS)
    // exe: 0x434248 — no 0x487AD0 in the arm: no effect, no points, no push.
    expect(world.events.filter((event) => event.kind === 'blasted')).toEqual([])
    expect(world.events.filter((event) => event.kind === 'damaged')).toEqual([])
    const scattered = world.events.filter((event) => event.kind === 'scattered')
    expect(scattered).toEqual([{ kind: 'scattered', at: { x: bomb.x, y: bomb.y, z: bomb.z }, skill: FIRE_BOMB }])
    // exe: 0x43425C..0x434270 — `Sound::Play(0x0D E_1000P, 100, 0x54 + (rand &
    // 0x20))`.
    expect(BATTLE_SOUNDS.fireBombBurst).toEqual({ sound: 'E_1000P', volume: 100, pitch: 0x54, jitter: 0x20, place: Place.World })
  })

  test('it is drawn as WE_FIRB, out of the map\'s archive', { tag: '@nodata' }, () => {
    // exe: objects/name-table.md — row 391 of the table 0x4D9680 is WE_FIRB.
    expect(PROJECTILE_MODEL[FIRE_BOMB]).toBe('WE_FIRB')
    expect(SPAWNED_MODELS).toContain('WE_FIRB')
  })
})

test.describe('twelve fires', () => {
  test('three bombs, four droplets each', { tag: '@nodata' }, () => {
    const world = strike()
    world.airships.launch(target, 0x123, Cargo.FireBombs)
    const sown = new Set<Lobbed>()
    for (let n = 0; n < 4000 && (world.airships.flights().length > 0 || world.lobs.all().length > 0); n++) {
      step(world)
      for (const one of world.lobs.all()) if (one.skill === DROPLET) sown.add(one)
    }
    // exe: weapons/fire/on-hit-body-switch.md — 59 sows twelve: three fire
    // bombs (0x49B2BB) of four droplets each (0x434278..0x4344E9).
    expect(sown.size).toBe(12)
    expect(world.events.filter((event) => event.kind === 'scattered')).toHaveLength(3)
  })
})

test.describe('the camera', () => {
  test('the second fire bomb, then its upright droplet, then where it ends', { tag: '@nodata' }, () => {
    const world = strike()
    world.airships.launch(target, 0, Cargo.FireBombs)
    const seat = seatOf(target, 0, ceiling)
    const bombs: Lobbed[] = []
    const looks: StrikeLook[] = []
    let droplet: Lobbed | null = null
    for (let n = 0; n < 8000; n++) {
      step(world)
      for (const one of world.lobs.all()) if (one.skill === FIRE_BOMB && !bombs.includes(one)) bombs.push(one)
      const view = world.camera.view()
      if (view === null) break
      if (looks[looks.length - 1] !== view.look) looks.push(view.look)
      if (view.look === StrikeLook.Bomb) {
        expect(view.seat).toEqual(seat)
        const on = world.lobs.all().find((one) => one.id === view.bomb)
        if (on === undefined) throw new Error('the camera is on a lob that is gone')
        if (on.skill === FIRE_BOMB) {
          // exe: 0x49B3DB..0x49B40C — the second one made.
          expect(on).toBe(bombs[1])
        } else {
          // exe: 0x43447C..0x4344AE — the bomb the camera was on hands it the
          // droplet made last, straight up, in mode 1.
          expect(on.skill).toBe(DROPLET)
          expect(on.aim).toBe(0x400)
          droplet = on
        }
      }
    }
    // The airship, the bomb, the droplet riding it, then the tail's marker,
    // which is mode 2's (lib/game/blastCamera.ts).
    expect(looks).toEqual([StrikeLook.Ship, StrikeLook.Bomb])
    expect(world.camera.view()).toBeNull()
    if (droplet === null) throw new Error('the camera never rode a droplet')
    // exe: 0x4357F9..0x435886 — the droplet's destructor is the common tail:
    // the camera on it, not in mode 2, the gate up, a marker where it ended
    // and mode 2. Where it ended is where its last step left it: nothing
    // stills a droplet lying on the ground, it bobs to its end
    // (weapons/fire/blast-push-projectile.md § A grenade lying on the ground,
    // 0x4322C7).
    const ended = { x: droplet.x, y: droplet.y, z: droplet.z }
    expect(world.markers).toEqual([{ eye: seat, at: ended }])
  })
})
