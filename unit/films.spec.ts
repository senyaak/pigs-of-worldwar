// The films after a won mission (`pigmap/films.md` § 2) and the player that
// shows them (§ The player, § How a film is left). Every expected value is
// the exe's, cited beside it; the films' frame counts are measured
// (`pigmap/films.md` § The files, `pigmap/films.py`).

import { test, expect } from '@playwright/test'

import { filmsAfterWin } from '../src/lib/game/films'
import { Film } from '../src/lib/game/filmNames'
import { missionStep } from '../src/lib/game/missionStep'
import { FilmRun, filmOver, frameDue } from '../src/lib/game/filmRun'
import { KeyUpLatch } from '../src/lib/game/keyUpLatch'
import { boundButtonHeld, boundKeyHeld } from '../src/lib/game/boundControls'
import { defaultBindings } from '../src/lib/game/controlBindings'
import { pictureToRgba } from '../src/renderer/src/ui/film/picture'

/** The films a win at `played` earns on the first lap with `fallen` down. */
const afterWinning = (played: number, fallen = 0, lap = 0): readonly Film[] =>
  filmsAfterWin(missionStep({ position: played, lap }, fallen))

const NO_EXIT = { controlHeld: false, keyCounted: false }
// pigmap/films.md § The files: FMV 03 is 1150 frames at 25/1.
const FMV_03 = { frames: 1150, num: 25, den: 1 }

test("a region's last mission won plays that region's film", { tag: '@nodata' }, () => {
  // exe: 0x47E786..0x47E7AA — (p − 1) mod 5 = 0 picks row (p − 1)/5 − 1 of
  // 0x4D18D0: 6 → fmv 03, 11 → fmv 04, 16 → fmv 05, 21 → fmv 06.
  expect(afterWinning(5)).toEqual([Film.Fmv03])
  expect(afterWinning(10)).toEqual([Film.Fmv04])
  expect(afterWinning(15)).toEqual([Film.Fmv05])
  expect(afterWinning(20)).toEqual([Film.Fmv06])
})

test('position 24 won plays fmv 07, before FINAL', { tag: '@nodata' }, () => {
  // exe: 0x47E767..0x47E76C — new position 25 is row 4.
  expect(afterWinning(24)).toEqual([Film.Fmv07])
})

test('FINAL won the first time with two or fewer fallen plays fmv 08 then fmv 09', { tag: '@nodata' }, () => {
  // exe: 0x450A2E (≤ 2), 0x450A35..0x450A3D (lap byte 1, position 1), then
  // 0x47E747..0x47E752 (position 1, lap byte > 0 → row 5) and
  // 0x47E7C9..0x47E7D4 (row 5 plays [0x4D18E8] after it).
  expect(missionStep({ position: 25, lap: 0 }, 2)).toEqual({ position: 1, lap: 1 })
  expect(afterWinning(25, 0)).toEqual([Film.Fmv08, Film.Fmv09])
  expect(afterWinning(25, 2)).toEqual([Film.Fmv08, Film.Fmv09])
})

test('FINAL won the first time with three or more fallen plays fmv 07 again', { tag: '@nodata' }, () => {
  // exe: 0x450A63..0x450A6A leaves the position at 26 and the lap byte 0;
  // (26 − 1) mod 5 = 0 gives row 4 (army/campaign-lap.md § 6).
  expect(missionStep({ position: 25, lap: 0 }, 3)).toEqual({ position: 26, lap: 0 })
  expect(afterWinning(25, 3)).toEqual([Film.Fmv07])
  expect(afterWinning(25, 5)).toEqual([Film.Fmv07])
})

test('FINAL won on a later lap plays the ending whatever the fallen', { tag: '@nodata' }, () => {
  // exe: 0x450A76..0x450A9B — lap byte 2, position 1, no fallen test.
  expect(missionStep({ position: 25, lap: 1 }, 5)).toEqual({ position: 1, lap: 2 })
  expect(afterWinning(25, 5, 1)).toEqual([Film.Fmv08, Film.Fmv09])
})

test('every other win, and boot camp, plays no film', { tag: '@nodata' }, () => {
  // exe: 0x47E7B4 — esi −1 plays nothing; boot camp steps to position 1
  // with the lap byte 0, which 0x47E74A..0x47E750 and the mod give −1.
  expect(afterWinning(0)).toEqual([])
  for (const played of [1, 2, 3, 4, 6, 9, 11, 14, 19, 22, 23]) {
    expect(afterWinning(played), `position ${played} won`).toEqual([])
  }
})

test('a film runs on its own clock and ends when its last frame comes due', { tag: '@nodata' }, () => {
  // 25/1 fps (pigmap/films.md § The files): one frame every 40 ms.
  expect(frameDue(FMV_03, 0)).toBe(0)
  expect(frameDue(FMV_03, 39)).toBe(0)
  expect(frameDue(FMV_03, 40)).toBe(1)
  // exe: 0x43F130 — the last frame (1150th, index 1149) ends the film
  // undrawn, 1149 × 40 ms in.
  expect(filmOver(FMV_03, 45_959)).toBe(false)
  expect(filmOver(FMV_03, 45_960)).toBe(true)

  const run = new FilmRun(FMV_03)
  expect(run.pass(0, NO_EXIT)).toEqual({ decode: [0], draw: 0, over: false })
  // exe: 0x43EF92 — too early, nothing decoded, the last frame stands.
  expect(run.pass(20, NO_EXIT)).toEqual({ decode: [], draw: null, over: false })
  // A slow pass decodes every frame come due and draws the newest.
  expect(run.pass(130, NO_EXIT)).toEqual({ decode: [1, 2, 3], draw: 3, over: false })
  const before = run.pass(45_959, NO_EXIT)
  expect(before.draw).toBe(1148)
  expect(before.over).toBe(false)
  // exe: 0x43EFA9 — the last frame is decoded and the film closes undrawn.
  expect(run.pass(45_960, NO_EXIT)).toEqual({ decode: [1149], draw: null, over: true })
  expect(run.over).toBe(true)
})

test('a bound control held as a film starts ends it on its first pass', { tag: '@nodata' }, () => {
  // exe: 0x43EFE6 — 0x480870 polled after the first blit, no latch.
  const run = new FilmRun(FMV_03)
  expect(run.pass(0, { controlHeld: true, keyCounted: false })).toEqual({ decode: [0], draw: 0, over: true })
  // …and a key the latch counted ends it the same pass (0x47EB9E, 0x43EFF5).
  const keyed = new FilmRun(FMV_03)
  expect(keyed.pass(400, NO_EXIT).over).toBe(false)
  expect(keyed.pass(440, { controlHeld: false, keyCounted: true }).over).toBe(true)
})

test('a key counts only after a key-up since the last one that counted', { tag: '@nodata' }, () => {
  const latch = new KeyUpLatch()
  // exe: 0x47EB6F — the latch starts clear: the session's first key arms
  // nothing and does nothing.
  expect(latch.keyDown()).toBe(false)
  // exe: 0x47F043 — every key-up arms it; an armed key-down counts and
  // disarms it (0x47EB7B).
  latch.keyUp()
  expect(latch.keyDown()).toBe(true)
  // Auto-repeat, or a second key with none released: the film goes on.
  expect(latch.keyDown()).toBe(false)
  expect(latch.keyDown()).toBe(false)
  latch.keyUp()
  latch.keyUp()
  expect(latch.keyDown()).toBe(true)
})

test("the bound controls are the sixteen key words and the pad's words 4..15", { tag: '@nodata' }, () => {
  const bindings = defaultBindings()
  // frontend/control-bindings.md: word 5 is SPACE (0x39), word 14 ESC (0x01).
  expect(boundKeyHeld(bindings, new Set([0x39]))).toBe(true)
  expect(boundKeyHeld(bindings, new Set([0x01]))).toBe(true)
  // 0x1E, A, is bound to no word.
  expect(boundKeyHeld(bindings, new Set([0x1e]))).toBe(false)
  expect(boundKeyHeld(bindings, new Set())).toBe(false)
  // exe: 0x45DA47 — any bit in common; FIRE is button 0 by default
  // (0x4823DB), PAUSE button 8 (0x482417).
  expect(boundButtonHeld(bindings, 0x0001)).toBe(true)
  expect(boundButtonHeld(bindings, 0x0100)).toBe(true)
  // Buttons 12..15 are in no default mask.
  expect(boundButtonHeld(bindings, 0xf000)).toBe(false)
  expect(boundButtonHeld(bindings, 0)).toBe(false)
})

test('flat black decodes to black', { tag: '@nodata' }, () => {
  // pigmap/bink.md: the films that open on black are Y 16, U 128, V 128.
  const picture = {
    width: 2,
    height: 2,
    y: new Uint8Array([16, 16, 16, 16]),
    u: new Uint8Array([128]),
    v: new Uint8Array([128])
  }
  const out = new Uint8ClampedArray(16)
  pictureToRgba(picture, out)
  expect([...out]).toEqual([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255])
})
