// VOLUME CONTROL's rules — record 20, kind 7 (lib/game/volumeControl.ts).
//
// Every number asserted here is read out of the exe; the comment beside each
// says where (`frontend/options-family.md` in the disasm repo, and the
// addresses).

import { test, expect } from '@playwright/test'

import {
  ENGINE_SCALE,
  MODE_TEXT,
  PREVIEWS,
  ROW_TEXT,
  VOICES_TEXT,
  VOLUME_TITLE,
  VolumeRow,
  VolumeVerb,
  engineLevels,
  knobX,
  volumePress
} from '../src/lib/game/volumeControl'
import type { VolumeOutcome, VolumeState } from '../src/lib/game/volumeControl'

const fresh = (row: VolumeRow, settings = { mode: 1, master: 5, sfx: 5, voices: 1 }): VolumeState => ({
  row,
  settings: { ...settings },
  preview: 0
})

/** Press the same verb `times` times and hand back every outcome. */
const pressing = (state: VolumeState, verb: VolumeVerb, times: number): VolumeOutcome[] =>
  Array.from({ length: times }, () => volumePress(state, verb))

test('the strings are record 20 own: title 74 and items 75..78, values 334+mode and 306+voices', { tag: '@nodata' }, () => {
  // exe: frontend/menus.js, record 20 (0x42F120's chain): title 74, items 75..78.
  expect(VOLUME_TITLE).toBe(74)
  expect([ROW_TEXT[VolumeRow.Mode], ROW_TEXT[VolumeRow.Master], ROW_TEXT[VolumeRow.Sfx], ROW_TEXT[VolumeRow.Voices]]).toEqual([
    75, 76, 77, 78
  ])
  // exe: the row drawer adds 0x14E to the mode byte (0x429639) and 0x132 to
  // the voices byte (0x4295FD).
  expect(MODE_TEXT).toBe(0x14e)
  expect(VOICES_TEXT).toBe(0x132)
})

test('a knob is drawn at 230 + trunc(25v/2): 230 at 0, 355 at 10, steps of 12 and 13', { tag: '@nodata' }, () => {
  // exe: the widget pass, 0x41EE70..0x41EE7B — v·25, halved toward zero, + 0xE6.
  expect(knobX(0)).toBe(230)
  expect(knobX(1)).toBe(242)
  expect(knobX(2)).toBe(255)
  expect(knobX(5)).toBe(292)
  expect(knobX(10)).toBe(355)
})

test('UP and DOWN wrap round the four rows and make no sound', { tag: '@nodata' }, () => {
  // exe: kind 7 takes the default arms through the table at 0x42A80C, which
  // wrap by the item count (0x42A739..0x42A746).
  const state = fresh(VolumeRow.Mode)
  expect(volumePress(state, VolumeVerb.Up)).toEqual({ sound: null, preview: null, apply: [] })
  expect(state.row).toBe(VolumeRow.Voices)
  volumePress(state, VolumeVerb.Down)
  expect(state.row).toBe(VolumeRow.Mode)
})

test('MODE cycles its three both ways with INDU006 at 50, and SELECT steps it forward', { tag: '@nodata' }, () => {
  // exe: 0x42B398..0x42B3D7 — (mode + by + 3) idiv 3, sound 0 at 0x32.
  const state = fresh(VolumeRow.Mode)
  const right = volumePress(state, VolumeVerb.Right)
  expect(state.settings.mode).toBe(2)
  expect(right.sound).toEqual({ name: 'INDU006', gain: 0.5 })
  // exe: 0x42B3C6 — the mode setter and no other.
  expect(right.apply).toEqual([VolumeRow.Mode])
  volumePress(state, VolumeVerb.Right)
  expect(state.settings.mode, 'SURROUND wraps to MONO').toBe(0)
  volumePress(state, VolumeVerb.Left)
  expect(state.settings.mode, 'MONO wraps back to SURROUND').toBe(2)
  // exe: MODE's action is 19 (frontend/menus.js, record 20 item 0), which is
  // 0x42B780 → 0x42B380(+1).
  volumePress(state, VolumeVerb.Select)
  expect(state.settings.mode).toBe(0)
})

test('MASTER steps 0..10 silently, Crunch at a stop, and is applied every press', { tag: '@nodata' }, () => {
  // exe: 0x42B3F0..0x42B456 — the clamp sets the flag only past a stop, and
  // the flag is sound 21 (Crunch) at 0x64; the write and the apply run either way.
  const state = fresh(VolumeRow.Master, { mode: 1, master: 9, sfx: 5, voices: 1 })
  const up = volumePress(state, VolumeVerb.Right)
  expect(state.settings.master).toBe(10)
  expect(up).toEqual({ sound: null, preview: null, apply: [VolumeRow.Master] })
  const stop = volumePress(state, VolumeVerb.Right)
  expect(state.settings.master).toBe(10)
  expect(stop).toEqual({ sound: { name: 'CRUNCH', gain: 1 }, preview: null, apply: [VolumeRow.Master] })
  pressing(state, VolumeVerb.Left, 10)
  expect(state.settings.master).toBe(0)
  expect(volumePress(state, VolumeVerb.Left).sound, 'Crunch at the bottom too').toEqual({ name: 'CRUNCH', gain: 1 })
  // SELECT on a slider is action 0: nothing at all.
  expect(volumePress(state, VolumeVerb.Select)).toEqual({ sound: null, preview: null, apply: [] })
})

test('SFX previews COINFLIP, SPARKS02, STEAM001, COINDROP in turn; a stop is Crunch and nothing else', { tag: '@nodata' }, () => {
  // exe: 0x42B4B0..0x42B505 — the counter at 0x51A7F8 (.bss, so 0 at start)
  // becomes (n + 5) % 4 before FESounds 22 + n is played at volume 99.
  expect(PREVIEWS).toEqual(['COINDROP', 'COINFLIP', 'SPARKS02', 'STEAM001'])
  const state = fresh(VolumeRow.Sfx, { mode: 1, master: 5, sfx: 2, voices: 1 })
  const heard = pressing(state, VolumeVerb.Right, 5).map((one) => one.preview?.name)
  expect(heard).toEqual(['COINFLIP', 'SPARKS02', 'STEAM001', 'COINDROP', 'COINFLIP'])
  expect(state.settings.sfx).toBe(7)
  const one = volumePress(state, VolumeVerb.Left)
  expect(one.preview).toEqual({ name: 'SPARKS02', gain: 0.99, full: false })
  // exe: 0x42B4E0 — the SFX setter and no other.
  expect(one.apply).toEqual([VolumeRow.Sfx])
  // exe: 0x42B48C..0x42B4AD — at a stop, Crunch and a return: no write to
  // the engine, no preview, and the counter stays put.
  state.settings.sfx = 10
  const stop = volumePress(state, VolumeVerb.Right)
  expect(stop).toEqual({ sound: { name: 'CRUNCH', gain: 1 }, preview: null, apply: [] })
  expect(volumePress(state, VolumeVerb.Left).preview?.name, 'the counter did not move at the stop').toBe('STEAM001')
})

test('VOICES is 0..1: ON previews STEAM002 at full sfx, OFF is silent, a stop is Crunch', { tag: '@nodata' }, () => {
  // exe: 0x42B51B..0x42B5B0 — clamp 0..1, Crunch (21 at 0x64) past a stop,
  // and on reaching 1 the engine's sfx is forced to 100 around sound 26.
  const state = fresh(VolumeRow.Voices, { mode: 1, master: 5, sfx: 5, voices: 1 })
  const off = volumePress(state, VolumeVerb.Left)
  expect(state.settings.voices).toBe(0)
  expect(off).toEqual({ sound: null, preview: null, apply: [VolumeRow.Voices] })
  // exe: 0x42B543..0x42B5B0 — the flag is written at a stop too.
  expect(volumePress(state, VolumeVerb.Left)).toEqual({ sound: { name: 'CRUNCH', gain: 1 }, preview: null, apply: [VolumeRow.Voices] })
  const on = volumePress(state, VolumeVerb.Right)
  expect(state.settings.voices).toBe(1)
  expect(on.preview).toEqual({ name: 'STEAM002', gain: 0.99, full: true })
  // exe: 0x42B580..0x42B5B0 — the army's SFX put back after it, then the flag.
  expect(on.apply).toEqual([VolumeRow.Sfx, VolumeRow.Voices])
  expect(volumePress(state, VolumeVerb.Right).sound).toEqual({ name: 'CRUNCH', gain: 1 })
})

test('the engine is handed the sliders times ten and VOICES as the speech flag', { tag: '@nodata' }, () => {
  // exe: `lea eax,[eax+eax*4]; shl eax,1` before 0x43DE40 (0x42B43E) and
  // 0x43DE90 (0x42B4D4); `setne` into engine+0x18 (0x42B5AD).
  expect(ENGINE_SCALE).toBe(10)
  expect(engineLevels({ mode: 2, master: 7, sfx: 3, voices: 0 })).toEqual({
    master: 70,
    sfx: 30,
    speech: false,
    mode: 2
  })
})
