// PHASE 002 (domain) — which bridge, ramp, step and roof pieces the exe turns,
// and by how much (`objects/ramps.md`). Pure, no Electron.
//
// The records are the shipped ones' own boxes, from the note's table § Which
// pieces, and how far: the box's sides x, y, z (fields 10, 9, 8, ×64) and its
// field 11 = 1.

import { test, expect } from '@playwright/test'

import { SHAPE_BOX, SHAPE_PIECE } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { isTilted, plankOf, tiltRadians, tiltUnits } from '../src/lib/game/ramps'

type Piece = Pick<MapObject, 'name' | 'shape' | 'box'>

const piece = (name: MapObject['name'], x: number, y: number, z: number): Piece => ({
  name,
  shape: SHAPE_PIECE,
  box: { x, y, z }
})

test('the ramp and step pieces are turned 45°, the roofs 26.54°', { tag: '@nodata' }, () => {
  // exe: objects/ramps.md § Where the tilt is written — kind 9 or 110 and up
  // (0x4AA9A0..0x4AA9A8) is turned by atan2(field 9, field 10) in whole
  // 4096ths (0x4AAD82, 0x4AAD8D): 512 on a 512 × 512 rise and run.
  for (const one of [
    piece('BRID2_S', 512, 512, 512),
    piece('STS_ST01', 512, 512, 256),
    piece('M1S_ST01', 512, 512, 256),
    piece('BRR02PPP', 512, 512, 1024)
  ]) {
    expect(isTilted(one), one.name).toBe(true)
    expect(tiltUnits(one), one.name).toBe(512)
    expect(tiltRadians(one), one.name).toBeCloseTo(Math.PI / 4, 12)
  }
  // exe: objects/ramps.md § Which pieces, and how far — the roofs' 512 over
  // 1024 is 302 whole 4096ths, 26.54° (the turn column, "302 = 26.54°").
  for (const one of [
    piece('STR06PPP', 1024, 512, 2048),
    piece('SNR05PPP', 1024, 512, 1024),
    piece('W1R06PPP', 1024, 512, 2048)
  ]) {
    expect(isTilted(one), one.name).toBe(true)
    expect(tiltUnits(one), one.name).toBe(302)
    expect((tiltRadians(one) * 180) / Math.PI, one.name).toBeCloseTo(26.54, 2)
  }
})

test('BRIDGE_S and D_BRID stand as authored', { tag: '@nodata' }, () => {
  // exe: objects/ramps.md § Which pieces, and how far — BRIDGE_S is kind 4 and
  // D_BRID kind 11, neither 9 nor 110 and up, so they take the plain arm
  // (0x4AA9AA..0x4AA9FD) and their 3×3 is left alone; the same box and the
  // same field 11 as BRID2_S.
  for (const name of ['BRIDGE_S', 'D_BRID']) {
    const one = piece(name, 512, 512, 512)
    expect(isTilted(one), name).toBe(false)
    expect(tiltUnits(one), name).toBe(0)
  }
})

test('only a field-11 = 1 record is turned', { tag: '@nodata' }, () => {
  // exe: objects/pog-format.md § Field 11 — the kind test is in field 11 = 1's
  // arm (0x4AA99A, the table 0x4AAFE0's entry 1); a kind-0 record takes
  // 0x4AA8C3 and is never turned.
  const boxed: Piece = { ...piece('BRID2_S', 512, 512, 512), shape: SHAPE_BOX }
  expect(isTilted(boxed)).toBe(false)
  expect(tiltUnits(boxed)).toBe(0)
})

test("R3 a tilted piece's box is a plank 16 thick, its length and width exchanged", { tag: '@nodata' }, () => {
  // exe: 0x4AAED8..0x4AAF3E — the box is resized to (field 8, 16, the whole of
  // hypot(field 9, field 10)) along the turned body's x, y and z, where x runs up
  // the slope: the piece's WIDTH along the slope and the slope's length across it.
  // The sizes are objects/ramps.md § The tilted piece's box, its table "the plank
  // along the slope × across".
  const planks: [Piece, number, number][] = [
    [piece('BRID2_S', 512, 512, 512), 512, 724],
    [piece('STS_ST01', 512, 512, 256), 256, 724],
    [piece('M1S_ST01', 512, 512, 256), 256, 724],
    [piece('BRR02PPP', 512, 512, 1024), 1024, 724],
    [piece('STR06PPP', 1024, 512, 2048), 2048, 1144],
    [piece('W1R06PPP', 1024, 512, 2048), 2048, 1144],
    [piece('SNR05PPP', 1024, 512, 1024), 1024, 1144]
  ]
  for (const [one, along, across] of planks) {
    expect(plankOf(one), one.name).toEqual({ x: along, y: 16, z: across })
  }
})
