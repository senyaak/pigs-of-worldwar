// PHASE 002 (domain) — a FIRE press during a shot's ARMING frames does nothing
// to it. Pure.
//
// Read out of the exe (weapons/missiles.md in the disasm repo, § The
// HAND-DETONATE, 0x435B90): the routine's entry turns away a shot whose state
// is 0 (0x435BB3..0x435BC0), and the press's run down the chain ends at such a
// shot — it neither goes nor passes the press on (0x435E6F; § Which shots one
// press reaches). State 0 is the arming count: the constructor starts a row
// whose +0x14 is non-zero there, for that many frames (0x43200C,
// weapons/cluster.md), and the grenade family's +0x14 is three — the CLUSTER
// GRENADE's canister (row 25) and its bomblet (row 33) among them.

import { test, expect } from '@playwright/test'

import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { BOMBLET, lobOf } from '../src/lib/game/grenade'
import { fromExeFrames } from '../src/lib/game/ballistics'
import { ObstacleField } from '../src/lib/game/obstacles'
import { terrain } from './fixture'
import { pigOf } from './weapons/kit'

const AIRBURST = 31
const CLUSTER = 20
const PYROTECH = 3
const AIM = 0x300
/** One frame of the exe's own clock. */
const EXE_FRAME = fromExeFrames(1)
/** The canister's and the bomblet's state 0. */
const ARMING_FRAMES = 3

/** Bare lobs on flat ground, the press driven by hand. */
function bareLobs(): { lobs: Lobs; blasts: number[] } {
  const blasts: number[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0.99
    },
    (event) => {
      if (event.kind === 'blasted') blasts.push(event.effect)
    }
  )
  return { lobs, blasts }
}

/** A PYROTECH's CLUSTER GRENADE, just out of the hand. */
function thrown(): { lobs: Lobs; blasts: number[]; pig: ReturnType<typeof pigOf> } {
  const { lobs, blasts } = bareLobs()
  const pig = pigOf(PYROTECH)
  pig.holding = CLUSTER
  expect(lobs.throwOne(pig, AIM, 0x800)).toBe(true)
  return { lobs, blasts, pig }
}

test('the canister and the bomblet each arm for three frames', { tag: '@nodata' }, () => {
  // exe: weapons/cluster.md — row 25 (the CLUSTER GRENADE, id 413) and row 33
  // (the bomblet, id 421) both carry +0x14 = 3, so the constructor starts each
  // in state 0 for three frames (0x43200C)
  expect(lobOf(CLUSTER)).toMatchObject({ id: 413, arming: ARMING_FRAMES, handDetonate: true })
  expect(lobOf(BOMBLET)).toMatchObject({ id: 421, arming: ARMING_FRAMES, handDetonate: true })
})

test("R1: a press in a 20 CLUSTER GRENADE's three arming frames does nothing; after them it bursts", { tag: '@nodata' }, () => {
  const { lobs, blasts, pig } = thrown()
  const [canister] = lobs.all()
  // exe: weapons/missiles.md § The HAND-DETONATE, 0x435BB3..0x435BC0 — the
  // entry turns away a shot in state 0, so a press at frames 0, 1 and 2 leaves
  // the canister flying, unburst
  for (let frame = 0; frame < ARMING_FRAMES; frame++) {
    lobs.detonateNow(pig.id)
    expect(blasts, `a press at frame ${frame}`).toEqual([])
    expect(lobs.all(), `a press at frame ${frame}`).toEqual([canister])
    lobs.update(EXE_FRAME)
  }
  // …and at frame 3 it is out of state 0: the press bursts it as #339 built,
  // its own 0x46 and five bomblets (weapons/cluster.md, 0x43290E)
  lobs.detonateNow(pig.id)
  expect(blasts).toEqual([0x46])
  expect(lobs.all()).toHaveLength(5)
})

test("R1: …and a press in the bomblets' three arming frames does nothing to any of them", { tag: '@nodata' }, () => {
  const { lobs, blasts, pig } = thrown()
  lobs.update(fromExeFrames(ARMING_FRAMES))
  lobs.detonateNow(pig.id)
  expect(blasts).toEqual([0x46])
  const five = [...lobs.all()]
  expect(five).toHaveLength(5)
  blasts.length = 0
  // exe: weapons/missiles.md § Which shots one press reaches — the press goes
  // to the first bomblet made, and while it is still in its three frames of
  // state 0 (row 33 +0x14 = 3) the entry turns it away (0x435BB3..0x435BC0),
  // which ends the run there: none of the five goes
  for (let frame = 0; frame < ARMING_FRAMES; frame++) {
    lobs.detonateNow(pig.id)
    expect(blasts, `a press at frame ${frame}`).toEqual([])
    expect(lobs.all(), `a press at frame ${frame}`).toEqual(five)
    lobs.update(EXE_FRAME)
  }
  // …and at frame 3 the same press reaches all five (0x435E6F), each its 0x47
  lobs.detonateNow(pig.id)
  expect(blasts).toEqual([0x47, 0x47, 0x47, 0x47, 0x47])
  expect(lobs.all()).toHaveLength(0)
})

/** Frames until the canister goes off by itself, after a press at frame 0 or none. */
function fuseFrames(pressed: boolean): number {
  const { lobs, blasts, pig } = thrown()
  if (pressed) lobs.detonateNow(pig.id)
  expect(blasts).toEqual([])
  let frames = 0
  while (blasts.length === 0 && frames < 400) {
    lobs.update(EXE_FRAME)
    frames++
  }
  expect(blasts[0]).toBe(0x46)
  return frames
}

test('UNCHANGED: a canister pressed while it armed still goes off on its fuse', { tag: '@nodata' }, () => {
  const pressed = fuseFrames(true)
  // The turned-away press took nothing off the fuse: it goes when one nobody
  // pressed goes…
  expect(pressed).toBe(fuseFrames(false))
  // exe: weapons/fire/grenade-state-machine.md — …which is its update 156 + 7,
  // 3 of arming, a fuse of row +0x18 = 150 and rand() & 7 on top (0x432072; the
  // stream here rolls 0.99, seven) and three more (0x436967, 0x436A68,
  // 0x43614C), the first of them in the throw's own step
  expect(pressed).toBe(3 + 150 + 7 + 2)
})

test('the 31 AIRBURST has no arming frames: a press on its first frame bursts it', { tag: '@nodata' }, () => {
  const { lobs, blasts } = bareLobs()
  const pig = pigOf(PYROTECH)
  pig.holding = AIRBURST
  expect(lobs.throwOne(pig, AIM, 0x800)).toBe(true)
  // exe: weapons/cluster.md — row 0 (the AIRBURST, id 388) has +0x14 = 0, so
  // the constructor starts it in state 2, "armed from frame one" (0x43200C),
  // and 0x435B90's state-0 test never turns it away
  expect(lobOf(AIRBURST)).toMatchObject({ id: 388, arming: 0 })
  lobs.detonateNow(pig.id)
  expect(blasts).toEqual([0x5a])
})
