// The aim dial: which fans are green, which stops stand, where the needle
// starts, and the fade — picture by picture.
//
// `library/aim-dial.md` in the disasm repo; every number below is cited from
// it beside its assertion. lib/game/aimDial.ts. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import {
  DIAL_GREEN,
  DIAL_RED,
  DialPlace,
  NEEDLE_LEVEL,
  NEEDLE_LOB,
  STOP_LEVEL,
  STOP_LOB,
  STOP_LOW,
  bandsFor,
  dialPicture,
  dialPlace,
  newAimDial,
  raisesDial,
  stepAimDial
} from '../src/lib/game/aimDial'
import type { AimDial, DialFeed } from '../src/lib/game/aimDial'

const G = DIAL_GREEN
const R = DIAL_RED

/** A pig on foot, the local player's, menu shut, aiming level. */
const feed = (over: Partial<DialFeed> = {}): DialFeed => ({
  skill: null,
  place: DialPlace.Foot,
  aim: 0,
  local: true,
  menu: false,
  ...over
})

/** `n` of the exe's pictures with the same feed. */
const pictures = (dial: AimDial, n: number, with_: DialFeed): void => {
  for (let k = 0; k < n; k++) dialPicture(dial, with_)
}

/**
 * The local player takes `skill` out of the menu, as a player does: the menu
 * up for `open` pictures over what was in hand, then shut with the new skill
 * in hand. Returns the dial after the shutting picture.
 */
const chooseFromMenu = (
  dial: AimDial,
  skill: number,
  options: { open?: number; was?: number | null; place?: DialPlace } = {}
): AimDial => {
  const place = options.place ?? DialPlace.Foot
  pictures(dial, options.open ?? 6, feed({ skill: options.was ?? null, place, menu: true }))
  dialPicture(dial, feed({ skill, place }))
  return dial
}

/** A fresh dial with `skill` taken out from the menu and fully faded in. */
const fullyUp = (skill: number, place = DialPlace.Foot, aim = 0): AimDial => {
  const dial = chooseFromMenu(newAimDial(), skill, { place })
  pictures(dial, 20, feed({ skill, place, aim }))
  return dial
}

test('the colours are the exe\'s green and red', { tag: '@nodata' }, () => {
  // exe: library/aim-dial.md, 0x45C197 and 0x45C1E7 — 0x32C832 and 0xC83232.
  expect(DIAL_GREEN).toBe(0x32c832)
  expect(DIAL_RED).toBe(0xc83232)
})

test('R1: the face, the stops and the needle fade in over 17 pictures and out over 17', { tag: '@nodata' }, () => {
  const dial = newAimDial()
  // Nothing over the brass before a weapon is out (0x45876A..0x458772).
  pictures(dial, 3, feed())
  expect(dial.shown).toEqual({ face: null, stops: null, needle: null })

  // exe: 0x4585A4..0x4585B0 — the level rises 3 a picture while under 50.
  chooseFromMenu(dial, 7)
  const levels: number[] = [dial.level]
  for (let k = 0; k < 20; k++) {
    dialPicture(dial, feed({ skill: 7 }))
    levels.push(dial.level)
  }
  // Up on the shutting picture and 16 more: 3, 6, …, 51, then it holds.
  expect(levels.slice(0, 18)).toEqual(Array.from({ length: 17 }, (_, k) => 3 * (k + 1)).concat([51]))
  expect(levels.at(-1)).toBe(51)
  // exe: 0x4585C8 — the stops and the needle end at 5 × 51 = 255, solid.
  expect(dial.shown.needle?.alpha).toBe(255)
  expect(dial.shown.stops?.alpha).toBe(255)

  // exe: 0x492A6E, 0x4690CA — the menu opening puts the weapon away, and the
  // level falls 3 a picture (0x458672..0x458693): 17 pictures to nothing.
  const down: number[] = []
  for (let k = 0; k < 18; k++) {
    dialPicture(dial, feed({ skill: 7, menu: true }))
    down.push(dial.level)
  }
  expect(down.slice(0, 17)).toEqual(Array.from({ length: 17 }, (_, k) => 48 - 3 * k))
  expect(down[17]).toBe(0)
  expect(dial.shown).toEqual({ face: null, stops: null, needle: null })
})

test('R1: a weapon put away fades the dial out; one that does not aim never raises it', { tag: '@nodata' }, () => {
  // exe: 0x46909E..0x4690C2 — the gate is written for 6..34, 39..49 and 50.
  for (let skill = 1; skill <= 66; skill++) {
    const raises = (skill >= 6 && skill <= 34) || (skill >= 39 && skill <= 50)
    expect(raisesDial(skill), `skill ${skill}`).toBe(raises)
  }
  expect(raisesDial(null)).toBe(false)

  const dial = fullyUp(7)
  // Hands emptied: `ReadyWeapon(0)` (0x4690CA).
  pictures(dial, 17, feed({ skill: null }))
  expect(dial.level).toBe(0)
})

test('R2: four quarters green or red, at most 20 % opaque; the needle left for level, up for up', { tag: '@nodata' }, () => {
  const dial = fullyUp(7)
  // exe: 0x458634..0x458660 — the fans' alpha byte is the level, 51 of 255.
  expect(dial.shown.face).toEqual({ fans: [G, G, G, G], alpha: 51 })
  expect(51 / 255).toBeCloseTo(0.2)
  // exe: 0x458584..0x458598 — the needle is the aim less 0x400: level shows as
  // 0xC00, which the draw points left (0x458784..0x4589B4).
  expect(dial.shown.needle?.angle).toBe(NEEDLE_LEVEL)
  dialPicture(dial, feed({ skill: 7, aim: 0x200 }))
  expect(dial.shown.needle?.angle, '45° up shows up and left').toBe(NEEDLE_LOB)

  // exe: the alpha test passes 8 and up — the face's first two steps, alpha 3
  // and 6, are not drawn; the stops and the needle, at 15 and 30, are.
  const early = chooseFromMenu(newAimDial(), 7)
  expect(early.shown.face).toBeNull()
  expect(early.shown.needle?.alpha).toBe(15)
})

test('R3: a gun, 6..18 but 16 — all four green, no stop, the needle from level through ±90', { tag: '@nodata' }, () => {
  for (let skill = 6; skill <= 18; skill++) {
    if (skill === 16) continue
    // exe: 0x45C187..0x45C1D2 — four greens, `[HUD+0xC7C]` 0, needle 0xC00.
    expect(bandsFor(DialPlace.Foot, skill), `skill ${skill}`).toEqual({
      fans: [G, G, G, G],
      stops: 0,
      needle: NEEDLE_LEVEL
    })
  }
  // The first angle shows until the dial is fully in, then the aim
  // (0x45856D, 0x458575).
  const dial = chooseFromMenu(newAimDial(), 7)
  dialPicture(dial, feed({ skill: 7, aim: 0x300 }))
  expect(dial.shown.needle?.angle).toBe(NEEDLE_LEVEL)
  pictures(dial, 20, feed({ skill: 7, aim: 1023 }))
  expect(dial.shown.needle?.angle, '+90° is straight up').toBe((1023 - 0x400) & 0xfff)
  dialPicture(dial, feed({ skill: 7, aim: -1023 }))
  expect(dial.shown.needle?.angle, '−90° is straight down').toBe((-1023 - 0x400) & 0xfff)
  expect(dial.shown.stops?.bits).toBe(0)
})

test('R4: a lob, 19..34 but 28 — all four green, no stop, the needle from 45° up', { tag: '@nodata' }, () => {
  for (let skill = 19; skill <= 34; skill++) {
    if (skill === 28) continue
    // exe: 0x45C1A6..0x45C1BA → 0x45C20A — needle 0xE00.
    expect(bandsFor(DialPlace.Foot, skill), `skill ${skill}`).toEqual({
      fans: [G, G, G, G],
      stops: 0,
      needle: NEEDLE_LOB
    })
  }
  const dial = chooseFromMenu(newAimDial(), 19)
  dialPicture(dial, feed({ skill: 19 }))
  expect(dial.shown.needle?.angle).toBe(NEEDLE_LOB)
  // Fully in, it follows the aim down past level: no floor for a lob.
  pictures(dial, 20, feed({ skill: 19, aim: -0x100 }))
  expect(dial.shown.needle?.angle).toBe((-0x100 - 0x400) & 0xfff)
})

test('R5: the mortar, the guided missile and the jetpack — the steep quarter green, a stop at 45° up, the needle never lower', { tag: '@nodata' }, () => {
  for (const skill of [28, 16, 50]) {
    // exe: 0x45C1E7..0x45C214 — c0 green, the rest red, `[HUD+0xC7C]` 1, 0xE00.
    expect(bandsFor(DialPlace.Foot, skill), `skill ${skill}`).toEqual({
      fans: [G, R, R, R],
      stops: STOP_LOB,
      needle: NEEDLE_LOB
    })
  }
  const dial = fullyUp(28, DialPlace.Foot, 0)
  expect(dial.shown.face?.fans).toEqual([G, R, R, R])
  expect(dial.shown.stops?.bits).toBe(STOP_LOB)
  // exe: 0x458754..0x458765 — flag 1 holds the needle at 0xE00 or above.
  expect(dial.shown.needle?.angle).toBe(NEEDLE_LOB)
  dialPicture(dial, feed({ skill: 28, aim: 0x300 }))
  expect(dial.shown.needle?.angle).toBe(0xf00)
})

test('R6: the big gun — only level..45° up green, stops at level and 45° up, the needle from level', { tag: '@nodata' }, () => {
  // exe: 0x45C25C..0x45C27F — c1 green, the rest red, `[HUD+0xC7C]` 3.
  expect(bandsFor(DialPlace.BigGun, 39)).toEqual({
    fans: [R, G, R, R],
    stops: STOP_LOB | STOP_LEVEL,
    needle: NEEDLE_LEVEL
  })
  const dial = fullyUp(39, DialPlace.BigGun)
  expect(dial.shown.face?.fans).toEqual([R, G, R, R])
  expect(dial.shown.stops?.bits).toBe(STOP_LOB | STOP_LEVEL)
})

test('R7: a tank, any vehicle — both upper quarters green, both lower red, a stop at level', { tag: '@nodata' }, () => {
  // exe: 0x45C281..0x45C2A5 — no kind test, `[HUD+0xC7C]` 2.
  expect(bandsFor(DialPlace.Vehicle, 47)).toEqual({ fans: [G, G, R, R], stops: STOP_LEVEL, needle: NEEDLE_LEVEL })
  for (let kind = 0; kind <= 6; kind++) {
    expect(dialPlace({ mount: 'vehicle', kind }), `vehicle kind ${kind}`).toBe(DialPlace.Vehicle)
  }
  const dial = fullyUp(47, DialPlace.Vehicle)
  expect(dial.shown.face?.fans).toEqual([G, G, R, R])
  expect(dial.shown.stops?.bits).toBe(STOP_LEVEL)
})

test('R8: a pillbox — the two quarters by level green, the steep two red, stops at 45° up and 45° down', { tag: '@nodata' }, () => {
  // exe: 0x45C231..0x45C25A — `[[pig+0x170]+0xD4]` 3, c1 and c3 green,
  // `[HUD+0xC7C]` 5; bit 4 is divide1 mirrored below level (0x4589F5..0x458A5C).
  expect(bandsFor(DialPlace.Pillbox, 45)).toEqual({
    fans: [R, G, R, G],
    stops: STOP_LOB | STOP_LOW,
    needle: NEEDLE_LEVEL
  })
  // The remake's building kinds are 1-based: D4 0 is 1, D4 3 is 4
  // (lib/game/boardArm.ts).
  expect(dialPlace({ mount: 'building', kind: 1 })).toBe(DialPlace.BigGun)
  expect(dialPlace({ mount: 'building', kind: 4 })).toBe(DialPlace.Pillbox)
  for (const kind of [2, 3, 5, 6]) expect(dialPlace({ mount: 'building', kind })).toBe(DialPlace.Shelter)
  expect(dialPlace(null)).toBe(DialPlace.Foot)
  const dial = fullyUp(45, DialPlace.Pillbox)
  expect(dial.shown.face?.fans).toEqual([R, G, R, G])
  expect(dial.shown.stops?.bits).toBe(STOP_LOB | STOP_LOW)
})

test('R9: a menu opened and shut in under five pictures keeps the last weapon\'s face, stops and first angle', { tag: '@nodata' }, () => {
  // First the mortar, from a menu held long enough.
  const dial = fullyUp(28)
  expect(dial.shown.face?.fans).toEqual([G, R, R, R])
  // exe: 0x4594EF runs only with the slot's counter at 0; from 0x13 it drops 4
  // a picture with the menu up (0x45927D) and reaches 0 on the fifth. Four
  // pictures are not enough: the rifle comes out under the mortar's face.
  chooseFromMenu(dial, 7, { open: 4, was: 28 })
  pictures(dial, 20, feed({ skill: 7, aim: 0 }))
  expect(dial.shown.face?.fans, 'still the mortar\'s').toEqual([G, R, R, R])
  expect(dial.shown.stops?.bits).toBe(STOP_LOB)
  expect(dial.shown.needle?.angle, 'still floored at 45° up').toBe(NEEDLE_LOB)

  // Five pictures are, from a fresh counter.
  const held = fullyUp(28)
  chooseFromMenu(held, 7, { open: 5, was: 28 })
  pictures(held, 20, feed({ skill: 7, aim: 0 }))
  expect(held.shown.face?.fans).toEqual([G, G, G, G])
  expect(held.shown.stops?.bits).toBe(0)
  expect(held.shown.needle?.angle).toBe(NEEDLE_LEVEL)
})

test('R9: the counter a short menu left behind is not reset — the next menu needs fewer pictures', { tag: '@nodata' }, () => {
  // exe: 0x459250..0x459256 — with the menu shut and the slot clear, the
  // routine returns before the counter climbs back, so a short open leaves it.
  const dial = newAimDial()
  chooseFromMenu(dial, 7, { open: 1 })
  expect(dial.slot.counter).toBe(0x13 - 4)
  pictures(dial, 30, feed({ skill: 7 }))
  expect(dial.slot.counter, 'not climbed back').toBe(0x13 - 4)
  // …so four pictures now reach 0, and the choice is made.
  chooseFromMenu(dial, 28, { open: 4, was: 7 })
  pictures(dial, 20, feed({ skill: 28 }))
  expect(dial.shown.face?.fans).toEqual([G, R, R, R])
})

test('another side\'s choice is made on the first picture its new skill is in hand', { tag: '@nodata' }, () => {
  // exe: 0x458516..0x458535 — a side whose kind is not 0 gets the call from the
  // dial itself, before the fade; no menu is asked about.
  const dial = newAimDial()
  dialPicture(dial, feed({ skill: 28, local: false }))
  expect(dial.stops).toBe(STOP_LOB)
  expect(dial.needle).toBe(NEEDLE_LOB)
  pictures(dial, 20, feed({ skill: 28, local: false }))
  expect(dial.shown.face?.fans).toEqual([G, R, R, R])
  // A change of skill clears the choice in the slot's routine (0x459213..
  // 0x459225), and the next picture's dial chooses again.
  dialPicture(dial, feed({ skill: 7, local: false }))
  expect(dial.stops, 'not yet').toBe(STOP_LOB)
  dialPicture(dial, feed({ skill: 7, local: false }))
  expect(dial.stops).toBe(0)
})

test('a picture is 40 ms of the screen, and a stall is one picture', { tag: '@nodata' }, () => {
  const dial = newAimDial()
  chooseFromMenu(dial, 7)
  const level = dial.level
  stepAimDial(dial, feed({ skill: 7 }), FRAME_SECONDS / 2)
  expect(dial.level).toBe(level)
  stepAimDial(dial, feed({ skill: 7 }), FRAME_SECONDS / 2)
  expect(dial.level).toBe(level + 3)
  // exe: 0x47FC49 — a pass draws one picture after however many steps were due.
  stepAimDial(dial, feed({ skill: 7 }), FRAME_SECONDS * 5)
  expect(dial.level).toBe(level + 6)
})
