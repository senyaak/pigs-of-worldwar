// PHASE 002 (domain) — what a piece of scenery knocked loose sounds like when it hits
// something (#813 R1). Pure, no Electron.
//
// `[exe]` `objects/prop-thud.md`, the two contact slots of the breakable: the ground's
// 0x48E8D0 and a body's 0x48EA80. lib/game/pieceThud.ts, lib/game/wokenPieces.ts.

import { test, expect } from '@playwright/test'

import type { BattleEvent } from '../src/lib/game/events'
import type { PropBody } from '../src/lib/game/propBody'
import { countAtRest, rustles, thudVolume } from '../src/lib/game/pieceThud'
import type { WokenWorld } from '../src/lib/game/wokenPieces'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { earsThat, noted } from './listening'
import { looseField, record, WALL } from './looseField'

type Thud = Extract<BattleEvent, { kind: 'pieceThudded' }>
const thuds = (heard: BattleEvent[]): Thud[] => heard.flatMap((one) => (one.kind === 'pieceThudded' ? [one] : []))

const STILL = { x: 0, y: 0, z: 0 }

/** A piece of this model held in the air, `frames` updates awake and nothing met. */
const aloft = (name: string, frames: number, more: Partial<WokenWorld> = {}) => {
  const one = looseField([record(1, 0, 4000, 0, { name })], more)
  const body = one.wake(1)
  for (let i = 0; i < frames; i++) {
    body.velocity = { ...STILL }
    one.frames(1)
  }
  expect(one.heard).toEqual([])
  return { ...one, body }
}

/** Put it just over the ground, going down at `speed` as its next step's sweep has it:
 * exe: 0x410DE0, a 128th off and then gravity's 10. */
const comeDown = (body: PropBody, speed: number): void => {
  body.y = -64 - 1
  body.velocity = { x: 0, y: ((speed - 10) * 128) / 127, z: 0 }
}

test('R1: which sound is one split of the name table, at kind 0x4E', { tag: '@nodata' }, () => {
  // exe: 0x48E9A0 and 0x48EE70 send 0x4E and up to 52 P_BUSH; 0x48E9A5..0x48E9AD and
  // 0x48EE75..0x48EE7D, which every lower kind reaches, never decide (a defect). The
  // kinds are the name table's 0x4D9680, index less 0x1C.
  const crates = ['BIGLOONY', 'BOOTS', 'BRIDGE_S', 'SIGN', 'WALL', 'BARREL', 'SWILL2', 'DUMMY', 'BUSH1', 'BUSH2'] // 0..0x4D
  const bushes = ['BUSH3', 'STUMP1', 'TREEB', 'TREEPA', 'TREEW', 'GRASS2', 'S1F01PPP', WALL, 'BRR02PPP', 'W1W07PWW'] // 0x4E..0x15F
  expect(crates.filter(rustles)).toEqual([])
  expect(bushes.filter((name) => !rustles(name))).toEqual([])
})

test('R1: the gates and the volume', { tag: '@nodata' }, () => {
  // exe: 0x48E97F, 0x48EE4F - over 10, the speed chopped to whole units a frame.
  expect(thudVolume(10.9, 9)).toBeNull()
  expect(thudVolume(11, 9)).toBe(1)
  // exe: 0x48E988, 0x48EE58 - the count over 3.
  expect(thudVolume(200, 3)).toBeNull()
  // exe: 0x48E9AF..0x48E9CA, 0x48EEBF..0x48EEDA - a tenth, at most 60.
  expect(thudVolume(209, 4)).toBe(20)
  expect(thudVolume(605, 4)).toBe(60)
  expect(thudVolume(900, 4)).toBe(60)
  // exe: 0x48D0ED; 0x48D24C..0x48D254 - a machine's update has run since the map began.
  expect([countAtRest('SIGN'), countAtRest(WALL)]).toEqual([0, 0])
  for (const name of ['WIN_SH', 'WIN_SV', 'WIND2H', 'WIND2V', 'SWILLARM', 'SWILL2', 'SW2ARM', 'PIST', 'WATWHE', 'RADAR'])
    expect(countAtRest(name), name).toBeGreaterThan(3)
  // exe: 0x48DF2D, 0x48E21C - a chimney's first update switches its update off.
  expect(['CHIM', 'SWILL1', 'CHIM2'].map(countAtRest)).toEqual([1, 1, 1])
})

test('R1: a loose sign that hits the ground thuds like a crate, a wall rustles', { tag: '@nodata' }, () => {
  for (const [name, bush] of [['SIGN', false], [WALL, true]] as const) {
    const one = aloft(name, 6, { rand: () => 0x7f })
    comeDown(one.body, 205)
    one.frames(1)
    // exe: 0x48E97F..0x48EA38 - the speed it came in at, before the ground answers it, and
    // the pitch 100 + (rand & 63), the battle's own roll.
    expect(thuds(one.heard)).toEqual([
      { kind: 'pieceThudded', at: { x: 0, y: Math.trunc(one.body.y), z: 0 }, rustles: bush, volume: 20, pitch: 163 }
    ])
  }
})

test('R1: one that lands on another piece thuds, once in four of its updates', { tag: '@nodata' }, () => {
  const one = looseField([record(1, 0, 4000, 0, { name: 'SIGN' }), record(2, 0, 64, 0)])
  const body = one.wake(1)
  const heardOn: number[] = []
  for (let frame = 1; frame <= 13; frame++) {
    // Held on the other's top, coming down on it at 100 every frame.
    body.y = -128 - 64 - 1
    body.x = 0
    body.z = 0
    body.velocity = { x: 0, y: 100, z: 0 }
    const before = thuds(one.heard).length
    one.frames(1)
    if (thuds(one.heard).length > before) heardOn.push(frame)
  }
  // exe: the count starts at 0 (0x48D0ED), goes up each update (0x48DC33..0x48DC42) after
  // the frame's contacts (0x4A8955), and must be over 3 (0x48EE58): the fifth frame, and
  // every fourth from there, the thud having put it to 0 (0x48EF08).
  expect(heardOn).toEqual([5, 9, 13])
  expect(new Set(thuds(one.heard).map(({ volume }) => volume))).toEqual(new Set([10]))
})

/** The frames after its wake's on which a piece held down on the ground is heard, in ten. */
const heardAfter = (name: string, by: number | null): number[] => {
  const one = looseField([record(5, 0, 4000, 0, { name })])
  const body = one.woken.wake(5, by)
  if (body === null) throw new Error('it did not wake')
  const out: number[] = []
  for (let frame = 1; frame <= 10; frame++) {
    comeDown(body, 100)
    const before = thuds(one.heard).length
    one.frames(1)
    if (thuds(one.heard).length > before) out.push(frame)
  }
  return out
}

test('R1: the first thud is by whose update woke the piece', { tag: '@nodata' }, () => {
  // exe: 0x4A8955, 0x4A8982 - the contacts of a frame, then the updates, in the order the
  // things were made (0x4A7DDC..0x4A7E00). A blast is made after every piece, so the
  // piece's update of that frame has gone by, and so it has for a waker behind it; for one
  // before it that update still comes. Then every fourth (0x48EA38).
  expect(heardAfter('SIGN', null)).toEqual([5, 9])
  expect(heardAfter('SIGN', 6)).toEqual([5, 9])
  expect(heardAfter('SIGN', 4)).toEqual([4, 8])
  // A chimney has the one of the battle's first frame to its count (0x48DF2D), and a
  // machine is past the gate.
  expect(heardAfter('SWILL1', null)).toEqual([4, 8])
  expect(heardAfter('SWILL2', null)).toEqual([1, 5, 9])
})

test("R1: the touch of the hull that woke it is heard from the fourth frame, on either side", { tag: '@nodata' }, () => {
  // exe: 0x49E913 - the drive hands its contacts out inside the vehicle's own update, so the
  // piece's of that frame has gone by for a vehicle behind it and still comes for one before.
  for (const by of [4, 6]) {
    const one = looseField([record(5, 0, 4000, 0, { name: 'SIGN' })])
    if (one.woken.wake(5, by) === null) throw new Error('it did not wake')
    const heardOn: number[] = []
    for (let frame = 1; frame <= 9; frame++) {
      one.frames(1)
      const before = thuds(one.heard).length
      one.woken.touched(5, { x: 500, y: 0, z: 0 }, by)
      if (thuds(one.heard).length > before) heardOn.push(frame)
    }
    expect(heardOn, `record ${by}`).toEqual([4, 8])
  }
})

test('R1: a piece the touch itself breaks is heard', { tag: '@nodata' }, () => {
  // exe: 0x48EF12 and 0x48EA59 come after the thud, and the eighth of 0x48E96A only marks it.
  const ground = aloft('SIGN', 6)
  ground.target(1)!.health = 0.1
  comeDown(ground.body, 105)
  ground.frames(1)
  expect(ground.heard.map(({ kind }) => kind)).toEqual(['pieceThudded', 'broke'])
  const hull = aloft('SIGN', 6)
  hull.target(1)!.health = 0.1
  hull.woken.touched(1, { x: 100, y: 0, z: 0 }, 2)
  hull.frames(1)
  expect(hull.heard.map(({ kind }) => kind)).toEqual(['pieceThudded', 'broke'])
})

test('R1: a second nudge starts the wait anew and not the count', { tag: '@nodata' }, () => {
  // exe: 0x4A9DEC..0x4A9DF9 write the wait alone. 2 frames each here, so three nudges a
  // frame apart make four updates, where the last nudge's own are two.
  const under = [1, 2, 3].map((id) => record(id, (id - 2) * 40, 64, 0, { box: { x: 32, y: 128, z: 128 } }))
  const one = looseField([...under, record(4, 0, 192, 0, { name: 'SIGN' })])
  for (const { id } of under) {
    one.breakAt(id)
    one.frames(1)
  }
  expect(one.woken.awake()).toBe(0)
  one.frames(1)
  expect(one.woken.awake()).toBe(1)
  one.heard.length = 0
  comeDown(one.wake(4), 105)
  one.frames(1)
  expect(thuds(one.heard)).toHaveLength(1)
})

test('R1: a machine brought down by a nudge keeps the count it had', { tag: '@nodata' }, () => {
  // exe: 0x48D254 - its update ran before the nudge, whose own two are no more than that.
  const one = looseField([record(1, 0, 64, 0), record(2, 0, 192, 0, { name: 'SWILL2' })])
  one.breakAt(1)
  while (one.woken.awake() === 0) one.frames(1)
  comeDown(one.wake(2), 105)
  one.frames(1)
  expect(thuds(one.heard)).toHaveLength(1)
})

test('R1: a piece brought down after another has counted by the time it wakes', { tag: '@nodata' }, () => {
  // exe: 0x4A9DF3..0x4A9DF9 - the nudge puts the update on for 2 + (rand & 7) frames, 9
  // here, and each is one of the count (0x48DC33): it is heard on its first contact.
  const one = looseField([record(1, 0, 64, 0), record(2, 0, 192, 0, { name: 'SIGN' })], { rand: () => 7 })
  one.breakAt(1)
  while (one.woken.awake() === 0) one.frames(1)
  const body = one.wake(2)
  comeDown(body, 105)
  one.frames(1)
  expect(thuds(one.heard)).toHaveLength(1)
})

test('R1: one lying on the ground ticks, barely heard', { tag: '@nodata' }, () => {
  const one = looseField([record(1, 0, 64, 0, { name: 'SIGN' })])
  one.wake(1)
  one.frames(60)
  // exe: the ground slot has no gate of its own for a piece that lies (0x48E97F..0x48E98F):
  // each frame's fall, gravity's 10, comes back at 0.4 of the tile's pair, and the next
  // meets the ground at a little over 10, a tenth of which is 1.
  const ticks = thuds(one.heard)
  expect(new Set(ticks.map(({ volume }) => volume))).toEqual(new Set([1]))
  expect(ticks.length).toBeGreaterThan(5)
  expect(ticks.length).toBeLessThanOrEqual(60 / 4)
})

test("R1: a vehicle's touch thuds by how fast the two go against each other", { tag: '@nodata' }, () => {
  // exe: 0x48EE4F, the contact's speed, the difference of the two velocities
  // (weapons/fire/contact-speed-and-class.md, 0x407A6C).
  const one = aloft('SIGN', 6)
  one.body.velocity = { x: 30, y: 0, z: 40 }
  one.woken.touched(1, { x: 30, y: 0, z: 35 })
  expect(thuds(one.heard)).toEqual([])
  one.woken.touched(1, STILL)
  expect(thuds(one.heard).map(({ volume }) => volume)).toEqual([5])
  // Asleep it makes none (0x48EE3B).
  const asleep = looseField([record(1, 0, 64, 0, { name: 'SIGN' })])
  asleep.woken.touched(1, { x: 200, y: 0, z: 0 })
  expect(asleep.heard).toEqual([])
})

test('R1: the ear plays I_PICKUP or P_BUSH at what the piece earned', { tag: '@nodata' }, () => {
  const played = (rustling: boolean): unknown[] => {
    const out: unknown[] = []
    const ears = earsThat((ask) => void out.push(noted(ask)))
    createBattleAudio(ears).listen({ kind: 'pieceThudded', at: STILL, rustles: rustling, volume: 40, pitch: 130 })
    return out
  }
  // exe: 0x48EA2B, 0x48EEFB push 30 and 0x48E9EB, 0x48EEBB push 52 (`Audio/sfxday.srl`'s
  // own order), then the volume and the pitch.
  expect(played(false)).toEqual([{ name: 'I_PICKUP', gain: 0.4, rate: 1.3 }])
  expect(played(true)).toEqual([{ name: 'P_BUSH', gain: 0.4, rate: 1.3 }])
})
