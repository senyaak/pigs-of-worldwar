// PHASE 000 (formats) — each mission recolours the art it is played in (#1699).
//
// `library/palette-colour.md` (disasm repo): the record the pigs' and the map's
// loads hand the drawing library changes every colour of a palette in three
// steps. The numbers expected here are worked out by hand from the note's three
// steps and its table of records, a line of the working beside each.

import { test, expect } from '@playwright/test'

import { LIGHTER, MODEL_COLOURS, groundRepaint, modelRepaint } from '../src/lib/formats/repaint'
import type { PaletteChange } from '../src/lib/formats/repaint'
import { parseTim } from '../src/lib/formats/tim'
import { FRONT_END_COLOURS, missionColoursFor } from '../src/lib/game/missionColours'
import { MAP_SKY } from '../src/lib/game/sky'

type Rgb = readonly [number, number, number]

const FLAG = 0x8000
const word = ([r, g, b]: Rgb): number => r | (g << 5) | (b << 10)
const channels = (value: number): Rgb => [value & 31, (value >> 5) & 31, (value >> 10) & 31]
const drawnWord = (value: number, change: PaletteChange): number => modelRepaint(change)(Uint16Array.of(value))[0]
const drawnOn = (map: string, colour: Rgb): Rgb => channels(drawnWord(word(colour), missionColoursFor(map)))

test('R1 R2 one record of each kind, its three steps in order', { tag: '@nodata' }, () => {
  // exe: dll 0x10013181, `[0x10022058]` — 3 on every map before the record's own.
  expect(LIGHTER).toBe(3)

  // Lighter and nothing else, cut to 31 (dll 0x10013181..0x100131DB):
  // PLAIN sunny TWIN +0, cold CAMP -2, ominous TRENCH +2, RUMBLE +1.
  expect(drawnOn('TWIN', [10, 0, 30])).toEqual([13, 3, 31])
  expect(drawnOn('CAMP', [10, 0, 30])).toEqual([11, 1, 31])
  expect(drawnOn('TRENCH', [10, 0, 30])).toEqual([15, 5, 31])
  expect(drawnOn('RUMBLE', [10, 0, 30])).toEqual([14, 4, 31])

  // The slight green of ROAD, 15% of (0,25,0): 10+3 = 13, the mean 13; pulled
  // (8*13)>>4 = 6, (33*13)>>4 = 26, 6; (15*6+85*13)/100 = 11, (15*26+85*13)/100 = 14.
  expect(drawnOn('ROAD', [10, 10, 10])).toEqual([11, 14, 11])
  // The slight red of DEVI, 10% of (25,0,0): 10+1 = 11; pulled 22, 5, 5;
  // (220+990)/100 = 12, (50+990)/100 = 10.
  expect(drawnOn('DEVI', [10, 10, 10])).toEqual([12, 10, 10])

  // Night, BAY: 2 towards the mean 11, (18,11,6); +6, (24,17,12); the mean 17,
  // pulled (11*17)>>4 = 11, 11, (21*17)>>4 = 22; at 60%: (660+960)/100 = 16,
  // (660+680)/100 = 13, (1320+480)/100 = 18.
  expect(drawnOn('BAY', [20, 10, 4])).toEqual([16, 13, 18])
  // …and white, the pulled blue cut to 31 before it is mixed.
  expect(drawnOn('BAY', [31, 31, 31])).toEqual([25, 25, 31])
  // Brown, OASIS: 2 towards 11, (6,11,18); +3, (9,14,21); the mean 14, pulled
  // (19*14)>>4 = 16, (13*14)>>4 = 11, 7; at 25%: 1075/100, 1325/100, 1750/100.
  expect(drawnOn('OASIS', [4, 10, 20])).toEqual([10, 13, 17])
})

test("R2 every map has the table's own record", { tag: '@nodata' }, () => {
  // exe: 0x4D5210, library/palette-colour.md § What the records hold — which maps
  // are the strong ones, and that no other loses any colour.
  const maps = Object.keys(MAP_SKY)
  expect(maps).toHaveLength(53)
  const strong = (percent: number): string[] =>
    maps.filter((map) => {
      const { tint, towardsGrey } = missionColoursFor(map)
      return tint !== null && tint.percent === percent && towardsGrey === 2
    })
  expect(strong(60)).toEqual(['BAY', 'BUTE', 'CMASS', 'LUNAR1', 'CREEPY2'])
  expect(strong(25)).toEqual(['OASIS', 'SEPIA1'])
  const slight = maps.map(missionColoursFor).filter((change) => change.towardsGrey === 0)
  expect(slight).toHaveLength(46)
  for (const { lighter, tint } of slight) {
    // 1 to 5 of 31, and a cast of 15% at the most.
    expect(lighter + LIGHTER).toBeGreaterThanOrEqual(1)
    expect(lighter + LIGHTER).toBeLessThanOrEqual(5)
    if (tint !== null) expect([10, 15]).toContain(tint.percent)
  }
  // exe: 0x41A517..0x41A533 — a map off the table finds the first record of its
  // mood; a generated one's is overcast in the remake (docs/facts/generated-level.md).
  expect(missionColoursFor('GENMUD')).toBe(missionColoursFor('ROAD'))
})

test('R3 0x0000 stays; any other colour that comes out all 0 gets red 1', { tag: '@nodata' }, () => {
  for (const map of ['CAMP', 'BAY', 'OASIS', 'ROAD']) {
    // exe: dll 0x10013078, 0x100131A8, 0x10013285 — the word 0 is passed over.
    expect(drawnWord(0, missionColoursFor(map)), map).toBe(0)
  }
  // exe: dll 0x1001313D — after the FIRST step: (1,1,0) has the mean 0 and goes
  // to it whole, so it is (1,0,0) when BAY adds 6: (7,6,6), the mean 6, pulled
  // 4, 4, 7; at 60%: 520/100, 480/100, 660/100. Without the rule red is 4.
  expect(drawnOn('BAY', [1, 1, 0])).toEqual([5, 4, 6])
  // exe: dll 0x10013220, 0x100133BE — after the second and the third. No shipped
  // record darkens, so two made-up ones: -2 - 3 + 3, and all of a pull to black.
  expect(channels(drawnWord(word([2, 1, 0]), { towardsGrey: 0, lighter: -5, tint: null }))).toEqual([1, 0, 0])
  expect(
    channels(drawnWord(word([1, 1, 1]), { towardsGrey: 0, lighter: -3, tint: { percent: 100, colour: [0, 0, 0] } }))
  ).toEqual([1, 0, 0])
})

test('R3 bit 15 is carried, and 0x8000 is a colour lightened like any other', { tag: '@nodata' }, () => {
  // exe: dll 0x10013088, 0x100131DB, 0x100132A1 — the bit goes round the steps.
  expect(drawnWord(FLAG | word([10, 0, 30]), missionColoursFor('TWIN'))).toBe(FLAG | word([13, 3, 31]))
  expect(drawnWord(FLAG, missionColoursFor('CAMP'))).toBe(FLAG | word([1, 1, 1]))

  // exe: dll 0x10013059 runs ahead of the see-through test 0x100134FC and of the
  // bit's drop 0x100136F9 (#1135): what was black with the bit is no colour 0 by
  // then, so in a texture that uses the word 0 it is drawn, and the 0 is not.
  const art = parseTim(tim(16, [0, FLAG], [0, 1, 2, 3]), modelRepaint(missionColoursFor('CAMP')))
  expect([...art.rgba.subarray(0, 8)]).toEqual([0, 0, 0, 0, 8, 8, 8, 255])
})

test("R4 a model's texture changes its first 16 colours, a ground texture all of them", { tag: '@nodata' }, () => {
  const grey = word([10, 10, 10])
  const lifted = word([11, 11, 11])
  const palette = new Uint16Array(256).fill(grey)
  // exe: dll 0x1001316D, 0x100131EF, 0x100133EC — the walk stops at 32 bytes.
  expect(MODEL_COLOURS).toBe(16)
  const model = modelRepaint(missionColoursFor('CAMP'))(palette)
  expect([...model.subarray(0, 16)]).toEqual(Array<number>(16).fill(lifted))
  expect([...model.subarray(16)]).toEqual(Array<number>(240).fill(grey))
  // exe: dll 0x100078D6, 0x100079BD, 0x10007B5C — the ground's goes to the end.
  const ground = groundRepaint(missionColoursFor('CAMP'))(palette)
  expect([...ground]).toEqual(Array<number>(256).fill(lifted))
})

test("R5 pigs loaded outside a battle wear TRENCH's record, whatever is played", { tag: '@nodata' }, () => {
  // exe: 0x48604D — the table's second record: +2 on the library's 3, no tint.
  expect(FRONT_END_COLOURS).toEqual({ towardsGrey: 0, lighter: 2, tint: null })
  expect(FRONT_END_COLOURS).toBe(missionColoursFor('TRENCH'))
})

/** A TIM of 16 colours and one row of four texels. */
function tim(count: 16, colours: readonly number[], [a, b, c, d]: readonly [number, number, number, number]): Uint8Array {
  const clut = 12 + count * 2
  const data = new Uint8Array(8 + clut + 14)
  const view = new DataView(data.buffer)
  view.setUint32(0, 0x10, true)
  view.setUint32(4, 8, true)
  view.setUint32(8, clut, true)
  view.setUint16(16, count, true)
  view.setUint16(18, 1, true)
  for (let i = 0; i < count; i++) view.setUint16(20 + i * 2, colours[i] ?? word([10, 10, 10]), true)
  const pixels = 8 + clut
  view.setUint32(pixels, data.length - pixels, true)
  view.setUint16(pixels + 8, 1, true)
  view.setUint16(pixels + 10, 1, true)
  data.set([a | (b << 4), c | (d << 4)], pixels + 12)
  return data
}
