// EFFECT 0x23, THE FIRE-RAIN DROPLET'S FLAME (#503): one grey puff at birth,
// then two a frame at the droplet's centre, laid still and shaken 30 a frame,
// each swelling from nothing and fading away over 3 to 12 frames. Pure, no
// Electron.
//
// The reading is `effects/fire-rain-flame.md` in the disasm repo; its table of
// the twenty age steps is worked out by `effects/fire-rain-flame.py` beside it.
// The canvas is e2e/002/droplet-flame.spec.ts.

import { test, expect } from '@playwright/test'

import {
  DROPLET_FLAME_ID,
  FLAME_CAPACITY,
  FLAME_PUFF,
  FLAME_PUFFS_A_FRAME,
  FlameCue,
  advanceDropletFlame,
  beginDropletFlame,
  dropletFlameSpent,
  flameCue,
  flamePuffStep
} from '../src/lib/game/dropletFlame'
import { DROPLET } from '../src/lib/game/grenade'
import { fromExeY } from '../src/lib/game/terrain'
import { moteGlow } from '../src/renderer/src/three/moteSprite'

/** No jitter: `rand() % 1024 · j >> 9 − j` at a draw of exactly half is 0. */
const STILL = (): number => 0.5

const AT = { x: 100, y: -300, z: 50 }

/** A draw that rolls this age step out of `rand() % 20 + 8`. */
const stepOf = (step: number) => (): number => (step - 8 + 0.5) / 20

test('R1 the flame is effect 0x23, its particle type 0x1C read off its setter', { tag: '@nodata' }, () => {
  // exe: effects/fire-rain-flame.md § The spawn — 0x4324E8 `push 23h`.
  expect(DROPLET_FLAME_ID).toBe(0x23)
  // exe: § Particle type 0x1C — the setter arm 0x486FDC: a10 0x16 brightness
  // (0x486FDC), a9 0x4210 grey (0x486FDE), no gravity (0x486FE3..0x486FE6),
  // jitter 0x1E (0x486FE7), growth 0x0C (0x486FFA), size 0 (0x486FFC).
  expect(FLAME_PUFF).toEqual({
    type: 0x1c,
    size: 0,
    growth: 12,
    ageStep: 8,
    jitter: 30,
    gravity: 0,
    colour: [16, 16, 16],
    brightness: 22
  })
  // exe: 0x486FE9..0x486FF9 — the age step is `rand() % 20 + 8`, 8..27.
  expect(flamePuffStep(() => 0)).toBe(8)
  expect(flamePuffStep(() => 0.99999)).toBe(27)
  // exe: § Update — two a frame (0x48B0E7); room for 40 (0x487DDE, 0x48A91C).
  expect(FLAME_PUFFS_A_FRAME).toBe(2)
  expect(FLAME_CAPACITY).toBe(40)
})

test('R1 one puff at birth, then two a frame where the droplet now is, laid still', { tag: '@nodata' }, () => {
  // exe: § Init — 0x48912E lays ONE particle where the effect is born.
  const flame = beginDropletFlame(AT, STILL)
  expect(flame.motes).toHaveLength(1)
  expect([flame.motes[0].x, flame.motes[0].y, flame.motes[0].z]).toEqual([AT.x, AT.y, AT.z])
  // exe: § Update — 0x48B0CF lays two at the effect's place, which 0x48A3D0 has
  // just put on the droplet's centre; the particles have no velocity.
  const moved = { x: 400, y: -250, z: -80 }
  advanceDropletFlame(flame, moved, STILL)
  expect(flame.motes).toHaveLength(3)
  expect(flame.motes.slice(1).map((one) => [one.x, one.y, one.z])).toEqual([
    [moved.x, moved.y, moved.z],
    [moved.x, moved.y, moved.z]
  ])
  for (const one of flame.motes) expect([one.dx, one.dy, one.dz]).toEqual([0, 0, 0])
  // The first one stayed where it was laid: a particle never follows the droplet
  // (§ How it follows the droplet).
  expect([flame.motes[0].x, flame.motes[0].y, flame.motes[0].z]).toEqual([AT.x, AT.y, AT.z])
})

test('R1 each puff is shaken by up to 30 a frame on every axis', { tag: '@nodata' }, () => {
  // exe: § Particle type 0x1C, 0x48A6D6..0x48A735 — `rand() % 1024 · 30 >> 9 − 30`
  // onto each axis of the position: −30 at the lowest draw, +29 at the highest.
  const low = beginDropletFlame(AT, STILL)
  advanceDropletFlame(low, null, () => 0)
  expect([low.motes[0].x, low.motes[0].y, low.motes[0].z]).toEqual([AT.x - 30, AT.y - fromExeY(-30), AT.z - 30])
  const high = beginDropletFlame(AT, STILL)
  advanceDropletFlame(high, null, () => 0.99999)
  expect([high.motes[0].x, high.motes[0].y, high.motes[0].z]).toEqual([AT.x + 29, AT.y - fromExeY(29), AT.z + 29])
})

test('R1 each puff swells from 112..400 across and fades over 3..12 frames, as the note tabulates', { tag: '@nodata' }, () => {
  // exe: § Particle type 0x1C, the table out of fire-rain-flame.py — width
  // `(0·10 + 12·age/10) × 6000` over 480, the division by ten whole
  // (0x489CCB..0x489D16), and a grey of `22·(100 − age) >> 4`, 16 of 31 over 16
  // (0x489CD7..0x489D90); first drawn at age = its step (0x48A68F, 0x48A694).
  const table: [number, number, number, number, number, number][] = [
    // step, frames, width first, last, grey first, last
    [8, 12, 112.5, 1437.5, 126, 5],
    [10, 9, 150, 1350, 123, 13],
    [13, 7, 187.5, 1362.5, 119, 12],
    [16, 6, 237.5, 1437.5, 115, 5],
    [20, 4, 300, 1200, 110, 27],
    [25, 3, 375, 1125, 103, 34],
    [27, 3, 400, 1212.5, 100, 26]
  ]
  for (const [step, frames, widthFirst, widthLast, greyFirst, greyLast] of table) {
    const flame = beginDropletFlame(AT, stepOf(step))
    const seen: { width: number; grey: number[]; opacity: number }[] = []
    while (!dropletFlameSpent(flame)) {
      advanceDropletFlame(flame, null, STILL)
      for (const one of flame.motes) {
        const shown = moteGlow(one)
        seen.push({ width: shown.width, grey: shown.colour.map((c) => Math.round(c * 255)), opacity: shown.opacity })
      }
    }
    expect(seen, `step ${step}`).toHaveLength(frames)
    expect(seen[0].width, `step ${step}`).toBe(widthFirst)
    expect(seen[frames - 1].width, `step ${step}`).toBe(widthLast)
    expect(seen[0].grey, `step ${step}`).toEqual([greyFirst, greyFirst, greyFirst])
    expect(seen[frames - 1].grey, `step ${step}`).toEqual([greyLast, greyLast, greyLast])
    // exe: flags 0x5A, additive (0x489D9D): the fade is the colour's, the
    // quad itself whole.
    for (const one of seen) expect(one.opacity).toBe(1)
  }
})

test('R1 at the shortest lives two a frame keep 24 alive, under the room for 40', { tag: '@nodata' }, () => {
  // exe: § Update — two a frame against twelve frames at age step 8 is 24 alive;
  // Init's one is beside them until its own twelve frames are up.
  const flame = beginDropletFlame(AT, () => 0)
  const counts: number[] = []
  for (let frame = 0; frame < 30; frame++) {
    advanceDropletFlame(flame, AT, () => 0)
    counts.push(flame.motes.length)
  }
  expect(Math.max(...counts)).toBeLessThan(FLAME_CAPACITY)
  expect(counts[counts.length - 1]).toBe(24)
})

test('R1 once the droplet is gone no puff is laid, and the last ones fade out within 12 frames', { tag: '@nodata' }, () => {
  const flame = beginDropletFlame(AT, STILL)
  for (let frame = 0; frame < 20; frame++) advanceDropletFlame(flame, AT, () => 0)
  expect(flame.motes.length).toBeGreaterThan(0)
  // exe: § Its end — the parent not found, the effect parks (0x48A5FB, 0x48A607)
  // and the arm is not reached (0x48A99E..0x48A9A6); the laid ones age out and
  // with none alive it finishes (0x48A796 → 0x48CC80).
  const counts: number[] = []
  while (!dropletFlameSpent(flame)) {
    const before = flame.motes.length
    advanceDropletFlame(flame, null, () => 0)
    expect(flame.motes.length).toBeLessThanOrEqual(before)
    counts.push(flame.motes.length)
  }
  expect(counts.length).toBeLessThanOrEqual(12)
})

test('R1 a droplet burns its flame, and water douses it at once', { tag: '@nodata' }, () => {
  // exe: § The spawn — the arm 0x4324BB hangs the flame on the droplet, kind 21
  // (lib/game/droplet.ts, `drawsNothing`), and on 22, which the exe never builds
  // (0x431F00); nothing else gets one.
  expect(flameCue({ skill: DROPLET, sinking: false })).toBe(FlameCue.Burns)
  expect(flameCue({ skill: 19, sinking: false })).toBe(FlameCue.None)
  // exe: § Its end — water's douse arm finishes the droplet's effect in the
  // same world step (0x437E0B..0x437E29).
  expect(flameCue({ skill: DROPLET, sinking: true })).toBe(FlameCue.Doused)
})
