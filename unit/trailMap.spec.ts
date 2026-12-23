// PHASE 002 (domain) — which trail each projectile kind lays, where it hangs
// and who makes it. Pure, no Electron.
//
// Read in `weapons/fire/constructor-other-switch.md` § The update's once-only
// effect map (the disasm repo; `weapons/fire/update-effect-map.py` there
// asserts the same table), `weapons/fire/rocket-trail.md`,
// `weapons/fire/grenade-trail-and-friction.md` and `weapons/cluster.md`.

import { test, expect } from '@playwright/test'

import { TrailId } from '../src/lib/game/trail'
import { MISSILE_TRAIL_BEHIND, PACK_TRAIL, TRAIL_SLOTS, lobTrail, trailOf, trailSlot } from '../src/lib/game/trailMap'
import { MINE_LAYER, lobOf } from '../src/lib/game/grenade'
import { projectileOf } from '../src/lib/game/projectile'
import { GUIDED_KIND } from '../src/lib/game/guided'
import { HOMING_KIND } from '../src/lib/game/homing'
import { SKILL } from '../src/lib/game/skills'

const ROCKET_SKILL = 15

test('R2 the update map gives every kind 0..54 its slot', { tag: '@nodata' }, () => {
  // exe: constructor-other-switch.md — the 55 bytes at 0x436D68, kinds 0..54
  // (`cmp eax, 36h / ja` at 0x436755), each into the seventeen arms at
  // 0x436D24; slot 16 is the exit 0x4368F5.
  const slots: [number[], number][] = [
    [[0, 1], 0],
    [[5, 6, 7, 8, 9, 10], 1],
    [[11], 2],
    [[12, 13, 14, 15, 16, 17], 3],
    [[18, 19], 4],
    [[23], 5],
    [[34, 35], 6],
    [[36], 7],
    [[42], 8],
    [[44], 9],
    [[45], 10],
    [[46], 11],
    [[48, 49], 12],
    [[50], 13],
    [[51], 14],
    [[54], 15],
    [[2, 3, 4, 20, 21, 22, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37, 38, 39, 40, 41, 43, 47, 52, 53], 16]
  ]
  expect(TRAIL_SLOTS).toHaveLength(55)
  for (const [kinds, slot] of slots) for (const kind of kinds) expect([kind, trailSlot(kind)]).toEqual([kind, slot])
  expect(slots.flatMap(([kinds]) => kinds).sort((a, b) => a - b)).toEqual([...Array(55).keys()])
  // Past the map's 55 bytes: the `ja` to the exit.
  expect(trailSlot(55)).toBe(16)
})

test('R2 the update map hangs 0x14 at the shells, the bazooka and the airbursts, and 200 behind the missiles', { tag: '@nodata' }, () => {
  // exe: 0x43676D, slots 0, 1, 8, 12, 14 — `push 14h` (0x4367A6), offset zero.
  for (const kind of [0, 1, 5, 6, 7, 8, 9, 10, 42, 48, 49, 51]) {
    expect([kind, trailOf(kind)]).toEqual([kind, { effect: TrailId.Rocket, behind: 0, made: false }])
  }
  // exe: 0x4367AD, slots 6 and 11 — `push 14h` (0x4367E5), y −0xC8
  // (0x4367DE) turned by the rotate argument 1 (0x4367D4): 200 behind along
  // the flight (weapons/fire/rocket-trail.md § Where 0x4367AD hangs its 0x14).
  expect(MISSILE_TRAIL_BEHIND).toBe(200)
  for (const kind of [34, 35, 46]) {
    expect([kind, trailOf(kind)]).toEqual([kind, { effect: TrailId.Rocket, behind: 200, made: false }])
  }
})

test('R2 the update map hangs 0x17, 0x15, 0x16 and 0x1B on the rest it names', { tag: '@nodata' }, () => {
  const at = (effect: TrailId): { effect: TrailId; behind: number; made: boolean } => ({ effect, behind: 0, made: false })
  // exe: 0x4367EC, slots 2 and 13 — `push 17h` (0x436825).
  for (const kind of [11, 50]) expect([kind, trailOf(kind)]).toEqual([kind, at(TrailId.Burst)])
  // exe: 0x43682C, slots 3, 7, 9 and 15 — `push 15h` (0x436865): the guns,
  // the darts and the heavy machine gun.
  for (const kind of [12, 13, 14, 15, 16, 17, 36, 44, 54]) expect([kind, trailOf(kind)]).toEqual([kind, at(TrailId.Grenade)])
  // exe: 0x436869, slot 4 — `push 16h` (0x43689E): the shotguns.
  for (const kind of [18, 19]) expect([kind, trailOf(kind)]).toEqual([kind, at(TrailId.Shotgun)])
  // exe: 0x4368A2, slots 5 and 10 — `push 1Bh` (0x4368E3): the flame throwers.
  for (const kind of [23, 45]) expect([kind, trailOf(kind)]).toEqual([kind, at(TrailId.Flame)])
})

test('R2 the grenade family lays 0x15 from its constructor, the MINE SHELL children 0x14 from the shell', { tag: '@nodata' }, () => {
  // exe: grenade-trail-and-friction.md — the constructor's arm 0x43247B,
  // kinds 24..33 and 37, `push 15h` at 0x4324AC, offset zero; the update map
  // gives them the exit.
  for (const kind of [24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37]) {
    expect([kind, trailOf(kind)]).toEqual([kind, { effect: TrailId.Grenade, behind: 0, made: true }])
  }
  // exe: weapons/cluster.md § 40 ARTILLERY CLUSTER — 0x487620(child, 0x14, …)
  // at 0x434A99 and 0x434BBD.
  expect(lobTrail(MINE_LAYER, 38)).toEqual({ effect: TrailId.Rocket, behind: 0, made: true })
  // exe: weapons/jetpack-doused.md — the let-go hangs 0x14 on the pack,
  // offset zero (0x435E1B).
  expect(PACK_TRAIL).toEqual({ effect: TrailId.Rocket, behind: 0, made: true })
})

test('R2 every other kind lays none', { tag: '@nodata' }, () => {
  // exe: slot 16, the exit 0x4368F5, and no constructor or destructor arm.
  for (const kind of [2, 3, 4, 20, 21, 22, 38, 39, 40, 41, 43, 47, 52, 53]) expect([kind, trailOf(kind)]).toEqual([kind, null])
})

test('R2 the weapons in the remake carry their kind\'s trail', { tag: '@nodata' }, () => {
  const lobKind = (skill: number): number => {
    const row = lobOf(skill)
    if (row === null) throw new Error(`no lob row for ${skill}`)
    return row.kind
  }
  const roundKind = (skill: number): number => {
    const row = projectileOf(skill)
    if (row === null) throw new Error(`no round row for ${skill}`)
    return row.kind
  }
  // The Repro: 19 GRENADE 0x15 from its constructor; 15 ROCKET, 16 GUIDED
  // and 34 HOMING 0x14 200 behind.
  expect(trailOf(lobKind(SKILL.GRENADE))).toEqual({ effect: TrailId.Grenade, behind: 0, made: true })
  // 15 ROCKET is skill 15 (lib/game/projectile.ts, id 434, kind 46).
  expect(trailOf(roundKind(ROCKET_SKILL))).toEqual({ effect: TrailId.Rocket, behind: 200, made: false })
  expect(trailOf(GUIDED_KIND)).toEqual({ effect: TrailId.Rocket, behind: 200, made: false })
  expect(trailOf(HOMING_KIND)).toEqual({ effect: TrailId.Rocket, behind: 200, made: false })
  // The airburst's children (0x101, kind 11) lay 0x17; kind 2 (0x102) none.
  expect(trailOf(lobKind(0x101))).toEqual({ effect: TrailId.Burst, behind: 0, made: false })
  expect(trailOf(lobKind(0x102))).toBeNull()
})
