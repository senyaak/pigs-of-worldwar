// The computer's way out of a building or a vehicle — the arms of plan kinds
// 0x100 and 0x400 (issue #501, R1 and R2). Pure, no Electron.
//
// Every answer is read off `ai/executor-arms.md` § The arms, "Kinds 0x100 and
// 0x400, out of a building or a vehicle: 0x445130 and 0x4452C0", read whole.

import { test, expect } from '@playwright/test'

import { OUT_MASK, leaveArm } from '../src/lib/game/leaveArm'
import { Kind } from '../src/lib/game/lister'

test('R1: in its building with nothing in hand it asks for 61, no walk and no FIRE', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x44514B..0x445175 — state 4,
  // `[pig+0x170]` set and `[game+0x458]` 0: 0x3D020000, 61 BUILDING INOUT.
  expect(leaveArm({ kind: Kind.OutOfBuilding, seat: { mount: 'building' }, holding: false })).toEqual({
    kind: 'door',
    skill: 61
  })
})

test('R1: in its building with something in hand it answers 0 and waits', { tag: '@nodata' }, () => {
  // exe: 0x44517F..0x44518E — state 4 with something in hand, the door's own
  // 61 while its clip runs among it: 0.
  expect(leaveArm({ kind: Kind.OutOfBuilding, seat: { mount: 'building' }, holding: true })).toEqual({ kind: 'wait' })
})

test('R1: out of it, 0x447A50 for the building, whose −1 re-thinks with 0x2043', { tag: '@nodata' }, () => {
  // exe: 0x445191..0x4451AD — not in state 4: 0x447A50(record, its `+8`),
  // and on −1 the re-think 0x444740 with 0x2043, whatever is in hand.
  expect(leaveArm({ kind: Kind.OutOfBuilding, seat: null, holding: false })).toEqual({ kind: 'out' })
  expect(leaveArm({ kind: Kind.OutOfBuilding, seat: null, holding: true })).toEqual({ kind: 'out' })
  // exe: 0x4451A5 — push 0x2043.
  expect(OUT_MASK).toBe(0x2043)
})

test('R2: the same out of a vehicle through 60, the state tested 3', { tag: '@nodata' }, () => {
  // exe: 0x4452DB..0x445305 — state 3 and nothing in hand: 0x3C020000, 60
  // VEHICLE INOUT; 0x44530F..0x44531E with something in hand, 0;
  // 0x445321..0x44533D out of it.
  expect(leaveArm({ kind: Kind.OutOfVehicle, seat: { mount: 'vehicle' }, holding: false })).toEqual({
    kind: 'door',
    skill: 60
  })
  expect(leaveArm({ kind: Kind.OutOfVehicle, seat: { mount: 'vehicle' }, holding: true })).toEqual({ kind: 'wait' })
  expect(leaveArm({ kind: Kind.OutOfVehicle, seat: null, holding: false })).toEqual({ kind: 'out' })
})
