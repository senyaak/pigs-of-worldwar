// PHASE 002 (domain) — THE AMBIENT AIRSHIP CAN BE HIT: its box in the collision
// world, moving with it; one round or one blast of a point downs it; and on its
// next update it is gone, its box and its drone with it. Pure.
//
// `[exe]` `objects/airship.md` § The ambient airship, `objects/airship-hits.md`,
// `objects/vehicle-wreck.md` and `objects/airship-drone-stop.md` (the disasm
// repo): with no cargo the body stays in the physics (0x499ECA); kind 5's box is
// 1024 each way (0x499D5B) and its health 128, one point (0x4D94DC); a round
// reaches it through `Projectile::OnHit` (0x43832D) and a blast through
// `Vehicle::OnHit` (0x49C650), both into TakeDamage (0x49A1F0); the update flies
// it first and tests the wreck after (0x49ABB4, 0x49ABB9), and the wreck arm ends
// `[veh+0x31] = 1` (0x49AFE5), whose deletion stops the drone (0x4A7F0B).
// lib/game/ambientAirships.ts, lib/game/ambientBody.ts and the airship's half of
// `burst` (lib/game/blast.ts).

import { expect, test } from '@playwright/test'

import { AMBIENT_HEIGHT, AMBIENT_SPEED } from '../src/lib/game/ambientAirship'
import { createAmbientAirships } from '../src/lib/game/ambientAirships'
import type { AmbientAirships } from '../src/lib/game/ambientAirships'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { burst } from '../src/lib/game/blast'
import type { BlastWorld, Charge } from '../src/lib/game/blast'
import type { BattleEvent } from '../src/lib/game/events'
import { blastReach } from '../src/lib/game/grenade'
import { createHulls } from '../src/lib/game/hullDamage'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { seeded } from '../src/lib/game/random'
import { SKILL } from '../src/lib/game/skills'
import { createWrecks } from '../src/lib/game/wreck'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'

const CEILING = -300
/** A whole exe frame, and a hair over. */
const FRAME = FRAME_SECONDS + 1e-9
/** 7 RIFLE, kind 0x0D: its row's +0x0C is 0xA00, twenty points (0x4C2244,
 * `objects/vehicle-wreck.md` § A bullet). */
const RIFLE = 7

/** A stream that answers `draws` in turn, then 1: the gate passes on its first
 * roll (0x4916AD), and the sender's draws follow (0x470670). */
const stream = (draws: number[]): (() => number) => {
  let at = 0
  return () => (at < draws.length ? draws[at++] : 1) / 0x8000
}

/** One ambient airship sent over flat ground, its box in `field`. */
const sent = (): { ambient: AmbientAirships; field: ObstacleField; events: BattleEvent[] } => {
  const field = new ObstacleField([])
  const events: BattleEvent[] = []
  const ambient = createAmbientAirships(
    {
      ceiling: CEILING,
      networkGame: false,
      strikes: () => 0,
      random: stream([0, 0, 0, 0, 1, 0x200, 0, 0]),
      boxes: field,
      wreck: () => {}
    },
    (event) => events.push(event)
  )
  ambient.pass(FRAME, false)
  return { ambient, field, events }
}

const shipOf = (ambient: AmbientAirships): { id: number; at: Point } => {
  const view = ambient.view()
  if (view === null) throw new Error('no ambient airship')
  return { id: view.id, at: { x: view.x, y: view.y, z: view.z } }
}

test('#671 R2: its box is in the collision world from the frame it is sent, and moves with it', { tag: '@nodata' }, () => {
  const { ambient, field } = sent()
  const { id, at } = shipOf(ambient)
  expect(at.y).toBe(CEILING - AMBIENT_HEIGHT)
  // exe: 0x499ECA — with no cargo the body stays in the physics; 0x499D5B —
  // kind 5's box, 1024 each way about the body.
  expect(field.stopper(at.x, at.y, at.z)).toBe(id)
  expect(field.stopper(at.x, at.y + 1000, at.z)).toBe(id)
  expect(field.stopper(at.x, at.y - 1000, at.z)).toBe(id)
  expect(field.stopper(at.x, at.y + 1100, at.z)).toBeNull()
  expect(field.stopper(at.x, at.y - 1100, at.z)).toBeNull()
  // exe: 0x49CB28..0x49CBCE — sixty-four a frame along its heading; the body
  // and its box go with it.
  for (let k = 0; k < 40; k++) ambient.update(FRAME)
  const now = shipOf(ambient).at
  expect(Math.hypot(now.x - at.x, now.z - at.z)).toBeGreaterThan(30 * AMBIENT_SPEED)
  expect(field.stopper(now.x, now.y, now.z)).toBe(id)
  expect(field.stopper(at.x, at.y, at.z)).toBeNull()
  // A record-less box: no part of what a field built from the same records is
  // told (lib/game/aiGround.ts).
  expect(field.changes()).toEqual({ gone: [], moved: [] })
})

test('#671 R1: a rifle round stopped in it downs it; it flies its next frame and is gone, box and drone', { tag: '@nodata' }, () => {
  const { ambient, field, events } = sent()
  // Its drone up: the ramp reaches 0x18 on the sixth step (0x49C8FB..0x49C930).
  for (let k = 0; k < 10; k++) ambient.update(FRAME)
  expect(events.some((one) => one.kind === 'drone' && one.playing)).toBe(true)
  const { id, at } = shipOf(ambient)
  const from = events.length
  ambient.shot(id, RIFLE)
  // exe: 0x43832D — the row's whole 0xA00 into TakeDamage; 0x49A20E — over 0x7F,
  // its number floats over it; 0x49A2D8..0x49A2E4 — 128 − 2560 leaves under a
  // point: state 3.
  expect(events.slice(from)).toEqual([{ kind: 'damaged', at, amount: 20, structure: true }])
  expect(ambient.standing().map((one) => one.hull)).toEqual([{ id, kind: 5, health: 0, wrecked: true }])
  // Still there until its own update, its box too.
  expect(field.stopper(at.x, at.y, at.z)).toBe(id)
  // exe: 0x49ABB4 then 0x49ABB9 — the flight's frame first, then the wreck arm,
  // whose `[veh+0x31] = 1` (0x49AFE5) deletes it in the same pass (0x4A8985).
  ambient.update(FRAME)
  expect(ambient.flight()).toBeNull()
  expect(ambient.view()).toBeNull()
  expect(ambient.standing()).toEqual([])
  expect(field.live()).toEqual([])
  // exe: objects/airship-drone-stop.md — the base destructor stops the handle in
  // `[veh+0x20]` (0x4A7F02..0x4A7F0B): the drone ends with it.
  const last = events.filter((one) => one.kind === 'drone').at(-1)
  expect(last).toMatchObject({ kind: 'drone', ship: id, playing: false })
  // A downed one takes nothing more (0x49A1F8 — and it is gone).
  const done = events.length
  ambient.shot(id, RIFLE)
  expect(events.length).toBe(done)
})

test('#671 R1: a round of no damage, or of a kind that hurts no hull, does not down it', { tag: '@nodata' }, () => {
  const { ambient, events } = sent()
  const { id } = shipOf(ambient)
  // exe: 0x4C25DC — the MEDIC DART's row is 0: 128 left is over 0x7F (0x49A2D8).
  ambient.shot(id, SKILL.MEDIC_DART)
  // exe: 0x4382EB — the 15 ROCKET's kind is not in the list; its blast is what
  // reaches a hull.
  ambient.shot(id, 15)
  // Another box's id is not the airship's.
  ambient.shot(id - 1, RIFLE)
  ambient.update(FRAME)
  expect(ambient.standing().map((one) => one.hull)).toEqual([{ id, kind: 5, health: 128, wrecked: false }])
  expect(events.some((one) => one.kind === 'damaged')).toBe(false)
  expect(ambient.flight()).not.toBeNull()
})

/** A blast world with nobody in it but the ambient airship. */
const blastWorld = (ambient: AmbientAirships, emit: (event: BattleEvent) => void): BlastWorld => ({
  pigs: () => [],
  targets: [],
  present: () => true,
  training: false,
  buildings: createWrecks({
    objects: [],
    pigs: () => [],
    random: seeded(7),
    inside: () => false,
    firing: () => false,
    mounts: () => [],
    evict: () => [],
    setDown: () => {},
    hulls: createHulls({ objects: [], mounts: () => [] }, emit),
    ambient,
    revive: () => {},
    patches: SHIPPED_PATCHES
  }, emit)
})

/** A grenade's own charge: thirty points at the core (lib/game/grenade.ts, row 19). */
const GRENADE: Charge = { damage: 30 * DAMAGE_UNIT, reach: blastReach(1024), effect: 0x54, force: 2600 }

test('#671 R1: a blast that reaches it downs it, and clangs', { tag: '@nodata' }, () => {
  const { ambient, events } = sent()
  const { at } = shipOf(ambient)
  // A grenade bursting on its side, as a contact round does where it is stopped:
  // just past the box's face (the box-and-sphere test, 0x404200, finds no face
  // for a sphere deep inside a box — `sphereTouches`, lib/game/orientedBox.ts).
  const side = { x: at.x + 1030, y: at.y, z: at.z }
  burst(side, GRENADE, blastWorld(ambient, (event) => events.push(event)), (event) => events.push(event))
  // exe: 0x49C699..0x49C6B1 — the falloff from the body (0x48CBA0), cut to
  // points, into TakeDamage: 518 past the core, more than a point of thirty
  // is left, against one; 0x49A20E — its number floats; 0x49C744 — I_METAL on
  // every blast that reaches it.
  const hurt = events.find((one) => one.kind === 'damaged')
  expect(hurt).toMatchObject({ kind: 'damaged', at, structure: true })
  expect(hurt !== undefined && hurt.kind === 'damaged' ? hurt.amount : 0).toBeGreaterThanOrEqual(1)
  expect(events).toContainEqual({ kind: 'clanged', at })
  expect(ambient.standing().map((one) => one.hull.wrecked)).toEqual([true])
  ambient.update(FRAME)
  expect(ambient.flight()).toBeNull()
})

test('#671 R1: a share cut to nothing takes nothing, but still clangs; a gas reaches it not at all', { tag: '@nodata' }, () => {
  const { ambient, events } = sent()
  const { at } = shipOf(ambient)
  const world = blastWorld(ambient, (event) => events.push(event))
  // A one-point blast of radius 0x800 (the reach the wreck's own has, 0x49ACC3),
  // 1500 off: caught past the box's 1024, and 988 past the core it keeps
  // `1 − 3·988/4R` of its 128 — under a point, which the cut drops (0x49C69E).
  const weak: Charge = { damage: DAMAGE_UNIT, reach: blastReach(0x800), effect: 0x43, force: 0 }
  burst({ x: at.x + 1500, y: at.y, z: at.z }, weak, world, (event) => events.push(event))
  expect(events).toContainEqual({ kind: 'clanged', at })
  expect(events.some((one) => one.kind === 'damaged')).toBe(false)
  expect(ambient.standing().map((one) => one.hull.wrecked)).toEqual([false])
  // exe: 0x49C68A — ids 0x5C..0x61, the gases and the medicine ball, return.
  const before = events.length
  burst({ x: at.x + 1030, y: at.y, z: at.z }, { ...GRENADE, effect: 0x5e }, world, (event) => events.push(event))
  expect(events.slice(before).filter((one) => one.kind === 'clanged' || one.kind === 'damaged')).toEqual([])
  expect(ambient.standing().map((one) => one.hull.health)).toEqual([128])
})

test('#671 R2: gone, the next one may come, with a box of its own', { tag: '@nodata' }, () => {
  const { ambient, field } = sent()
  const first = shipOf(ambient)
  ambient.shot(first.id, RIFLE)
  ambient.update(FRAME)
  expect(field.live()).toEqual([])
  // exe: 0x49A0EA — the destructor drops the count the gate reads (0x4916B6):
  // the next pass that rolls 0 sends another. The stream's rest is 1, refused,
  // so the gate is handed a roll of 0 by hand.
  const second = createAmbientAirships(
    { ceiling: CEILING, networkGame: false, strikes: () => 0, random: stream([0]), boxes: field, wreck: () => {} },
    () => {}
  )
  second.pass(FRAME, false)
  expect(field.live().map((one) => one.id)).toEqual([shipOf(second).id])
})
