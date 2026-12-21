// THE AIM DIAL: its face, its stops and its needle, picture by picture.
//
// `[exe]` `library/aim-dial.md` in the disasm repo. The brass half-disc in the
// dashboard's top right corner is always drawn; over it a FACE of four 45°
// fans, each green where the aim can go and red where it cannot, the STOPS at
// the range's edges and the NEEDLE fade in when a weapon that aims is taken out
// and out when it is put away (the draw 0x4584E0). Which fans are green, which
// stops stand and where the needle starts are chosen for what the acting pig
// holds and what it sits in (0x45C130), and that choice is made at two moments
// only: for the local player when the skill menu shuts after it has been open
// five pictures (the weapon slot's routine 0x4591F0), for any other side on the
// first picture a new skill is in hand.
//
// **A PICTURE is the clock**, as for the name plates (lib/game/platesUp.ts):
// the frame 0x44E290 runs the dial, the slot and the slot's panel once a
// picture, one a 40 ms step (`scale/frame-rate.md`), so this steps once every
// `FRAME_SECONDS` and a frame that stalled is one picture.
//
// Pure, like the rest of lib/game: the battle hands in what is in hand and
// where the pig sits, the dashboard draws the picture this leaves.

import { FRAME_SECONDS } from './ballistics'
import type { Pig } from './game'
import type { Building } from './indoors'

/** The two colours of a fan, 0xRRGGBB, both written with alpha 0 (0x45C197,
 * 0x45C1E7; the constructor's green, 0x455D6F). */
export const DIAL_GREEN = 0x32c832
export const DIAL_RED = 0xc83232

/** The needle's angle, 4096 to the turn, as the draw turns it: 0xC00 points
 * left, which is level, and 0xE00 up and left, 45° above it (0x458784..
 * 0x4589B4, `library/aim-dial.md` § 0x4584E0 step 6). */
export const NEEDLE_LEVEL = 0xc00
export const NEEDLE_LOB = 0xe00

/** The fade: a level that rises by 3 a picture while under 50 and falls by 3
 * to 0 (0x4585A4..0x4585B0, 0x458672..0x458693), so it runs 0, 3, …, 51. */
export const FADE_STEP = 3
export const FADE_UNDER = 50

/** The stops' and the needle's alpha is five times the level, 255 at 51; the
 * fans' alpha is the level itself, 51 at most, 20 % opaque (0x4585C8,
 * 0x458643). */
export const STOP_ALPHA_PER_LEVEL = 5

/** The library's alpha test: a texel drawn at alpha under 8 is not drawn at all
 * (`library/aim-dial.md` § 0x4584E0, the draw's states). */
export const ALPHA_TEST = 8

/** `[HUD+0xC7C]`'s bits, the stops the draw stands (0x4589BF..0x458A5C): bit 1
 * `divide1`, the diagonal 45° above level; bit 2 `divide2`, the level line; bit
 * 4 `divide1` again, mirrored, the diagonal 45° below. */
export const STOP_LOB = 1
export const STOP_LEVEL = 2
export const STOP_LOW = 4

/** The weapon slot's counter: 0x13 from the constructor (0x4547D4), down 4 a
 * picture while the menu is up and back up 4 a picture after, reset at 0x14
 * (0x45927D, 0x459500, 0x459527..0x459536). */
const SLOT_START = 0x13
const SLOT_STEP = 4
const SLOT_TOP = 0x14
/** `[HUD+0xCA8]`'s "leave the slot as it is" (0x459234, 0x459AA7). */
const SLOT_KEEP = 5

/** The four fans, in the exe's order: 45..90° up, 0..45° up, 45..90° down,
 * 0..45° down (the records at 0x51C580, `library/aim-dial.md` § The pieces). */
export type Fans = readonly [number, number, number, number]

/** Where the acting pig is, as the band choice sorts it (`[pig+0x2EC]` and
 * the mount's kind, 0x45C15B..0x45C234). `Shelter` is every place whose arm
 * writes no colour: a tent, the shelter. */
export enum DialPlace {
  Foot = 'foot',
  Vehicle = 'vehicle',
  BigGun = 'bigGun',
  Pillbox = 'pillbox',
  Shelter = 'shelter'
}

/** The building kinds the band choice tells apart, the remake's 1-based
 * `kind` of `[[pig+0x170]+0xD4]` 0 and 3 (lib/game/boardArm.ts). */
const BIG_GUN = 1
const PILLBOX = 4

/** The place a pig standing in `inside` (or out of everything) has. */
export const dialPlace = (inside: Pick<Building, 'mount' | 'kind'> | null): DialPlace => {
  if (inside === null) return DialPlace.Foot
  if (inside.mount === 'vehicle') return DialPlace.Vehicle
  if (inside.kind === BIG_GUN) return DialPlace.BigGun
  if (inside.kind === PILLBOX) return DialPlace.Pillbox
  return DialPlace.Shelter
}

/**
 * Whether taking `skill` out raises the dial: `Pig::ReadyWeapon` writes the
 * gate `[HUD+0xC6E]` only for a skill in 6..34, 39..49 or 50 (0x46909E..
 * 0x4690C2). Putting the weapon away clears it (0x4690CA), and the menu puts it
 * away when it opens (0x492A6E).
 */
export const raisesDial = (skill: Pig['holding']): boolean =>
  skill !== null && ((skill >= 6 && skill <= 0x22) || (skill >= 0x27 && skill <= 0x32))

/** The steep set: 16 GUIDED MISSILE, 28 MORTAR, 50 JETPACK (0x45C172..
 * 0x45C185), the floor list of `Pig::ChangeAimAngle` (lib/game/aim.ts). */
const STEEP = new Set([0x10, 0x1c, 0x32])

/** The lobs, whose needle starts 45° up: 0x13..0x22, 0x27..0x2C and 0x2F..0x31
 * (0x45C1A6..0x45C1D8). */
const lobs = (skill: NonNullable<Pig['holding']>): boolean =>
  (skill >= 0x13 && skill <= 0x22) || (skill >= 0x27 && skill <= 0x2c) || (skill >= 0x2f && skill <= 0x31)

/** What the band choice writes: the four fans, the stops, and the needle's
 * first angle. `fans` and `stops` are null where the arm writes neither. */
export interface Bands {
  fans: Fans | null
  stops: number | null
  needle: number
}

const G = DIAL_GREEN
const R = DIAL_RED

/** 0x45C130's arms, for what is in hand and where (`library/aim-dial.md`
 * § 0x45C130, the table). */
export function bandsFor(place: DialPlace, skill: Pig['holding']): Bands {
  switch (place) {
    case DialPlace.Vehicle:
      // Any vehicle: no kind test (0x45C281..0x45C2A5).
      return { fans: [G, G, R, R], stops: STOP_LEVEL, needle: NEEDLE_LEVEL }
    case DialPlace.BigGun:
      return { fans: [R, G, R, R], stops: STOP_LOB | STOP_LEVEL, needle: NEEDLE_LEVEL }
    case DialPlace.Pillbox:
      return { fans: [R, G, R, G], stops: STOP_LOB | STOP_LOW, needle: NEEDLE_LEVEL }
    case DialPlace.Shelter:
      return { fans: null, stops: null, needle: NEEDLE_LEVEL }
    case DialPlace.Foot: {
      const held = skill ?? 0
      if (STEEP.has(held)) return { fans: [G, R, R, R], stops: STOP_LOB, needle: NEEDLE_LOB }
      return { fans: [G, G, G, G], stops: 0, needle: lobs(held) ? NEEDLE_LOB : NEEDLE_LEVEL }
    }
  }
}

/** What the battle tells the dial each picture. */
export interface DialFeed {
  /** The skill in hand, `[game+0x458]`; null is the exe's 0. */
  skill: Pig['holding']
  place: DialPlace
  /** The aim 0x46A960 reads: the pig's own on foot, the mount's barrel inside
   * one, 4096 to the turn, up positive. */
  aim: number
  /** The acting side is the local player's, vtbl+0x18 answering 0
   * (`army/team-kind.md`). */
  local: boolean
  /** The skill menu is up, `[game+0x460]`. */
  menu: boolean
}

/** What one picture shows over the brass. Alphas are bytes, 0..255. */
export interface DialPicture {
  /** The four fans' colours and their one alpha, or null when they are not
   * drawn: nothing at level 0, nothing under the alpha test. */
  face: { fans: Fans; alpha: number } | null
  /** The stops' bits and their alpha, or null at level 0. */
  stops: { bits: number; alpha: number } | null
  /** The needle's angle and its alpha, or null at level 0. */
  needle: { angle: number; alpha: number } | null
}

export interface AimDial {
  /** `[HUD+0xC78]`, 0..51. */
  level: number
  /** The fans' colours, and the top byte of their vertex colour. */
  fans: Fans
  fanAlpha: number
  /** `[HUD+0xC7C]`. The constructor never writes it (`field-writers.py C7C`);
   * the remake has no heap leftovers, so it starts at no stop. */
  stops: number
  /** `[0x51D394]`, a global that outlives the battle: 0 at the start. */
  needle: number
  /** `[HUD+0xCB0]` and `[HUD+0xCB4]`: the skill the choice was made for, −1
   * for none, and whether it was made (0x4547DE, 0x4547E8). */
  chosenFor: number
  chosen: boolean
  /** The weapon slot: `[HUD+0xCA4]`, `[HUD+0xCA8]`, `[HUD+0xCAC]`. */
  slot: { held: number; next: number; counter: number }
  /** Seconds since the last picture. */
  clock: number
  /** What the last picture showed. */
  shown: DialPicture
}

const NOTHING: DialPicture = { face: null, stops: null, needle: null }

/** The dial a battle's HUD is built with (0x4544E0): faded out, four green
 * fans, the slot's counter at 0x13. `needle` carries the global over. */
export const newAimDial = (needle = 0): AimDial => ({
  level: 0,
  fans: [G, G, G, G],
  fanAlpha: 0,
  stops: 0,
  needle,
  chosenFor: -1,
  chosen: false,
  slot: { held: 0, next: 0, counter: SLOT_START },
  clock: 0,
  shown: NOTHING
})

/** 0x45C130: the face, the stops and the needle's first angle, if the gate is
 * up (0x45C130..0x45C14B). The fans are written with alpha 0 (0x45C2C6). */
function choose(dial: AimDial, feed: DialFeed, gate: boolean): void {
  if (!gate) return
  const bands = bandsFor(feed.place, feed.skill)
  dial.needle = bands.needle
  // An arm that writes no colour still runs the tail, with stack bytes the
  // remake cannot have (`library/aim-dial.md` § Defects): the fans are left as
  // they were. No skill that raises the dial is offered in such a place.
  if (bands.fans !== null) {
    dial.fans = bands.fans
    dial.fanAlpha = 0
  }
  if (bands.stops !== null) dial.stops = bands.stops
}

/** 0x4584E0 up to its draw: the choice for a side not the local player's, the
 * fade, and the needle's angle. Returns that angle. */
function drawPass(dial: AimDial, feed: DialFeed, gate: boolean): number {
  const held = feed.skill ?? 0
  // 0x4584FA..0x45853C.
  if (held === 0) dial.chosenFor = -1
  else if (!dial.chosen) {
    if (feed.local) dial.chosenFor = -1
    else {
      dial.chosen = true
      dial.chosenFor = held
      choose(dial, feed, gate)
    }
  }
  let angle: number
  if (gate) {
    if (dial.level < FADE_UNDER) angle = dial.needle
    else {
      // 0x458584..0x458598: the aim less 90°, kept.
      angle = (Math.round(feed.aim) - 0x400) & 0xfff
      dial.needle = angle
    }
    if (dial.level < FADE_UNDER) {
      dial.level += FADE_STEP
      dial.fanAlpha = dial.level
    }
  } else {
    angle = dial.needle
    if (dial.level > 0) {
      dial.level = Math.max(0, dial.level - FADE_STEP)
      dial.fanAlpha = dial.level
    }
  }
  // 0x458754..0x458765: the steep set's needle never below 45° up.
  if (dial.stops === STOP_LOB && angle < NEEDLE_LOB) angle = NEEDLE_LOB
  return angle
}

/** 0x4591F0, the weapon slot's routine. */
function slotPass(dial: AimDial, feed: DialFeed, gate: boolean): void {
  const held = feed.skill ?? 0
  const { slot } = dial
  if (!feed.local) {
    // 0x459213..0x459225.
    if (dial.chosenFor !== held) dial.chosen = false
    return
  }
  slot.next = SLOT_KEEP
  const menu = feed.menu ? 1 : 0
  if (menu === 0) {
    if (slot.held === 0) return
    // 0x4594CF..0x459536: the menu has shut.
    slot.next = slot.held
    if (slot.counter === 0) choose(dial, feed, gate)
    slot.counter += SLOT_STEP
    if (dial.chosenFor !== held) dial.chosen = false
    if (slot.counter >= SLOT_TOP) {
      slot.next = 0
      slot.counter = SLOT_START
    }
    return
  }
  if (slot.held !== 0) {
    slot.held = menu
    return
  }
  // 0x459270..0x4592B1: the menu is up and the slot not yet with it.
  slot.counter -= SLOT_STEP
  slot.next = 0
  if (slot.counter < 0) {
    slot.counter = 0
    slot.next = menu
  }
  slot.held = menu
}

/** 0x459550, the slot's panel: what it does to the slot and the choice. */
function panelPass(dial: AimDial, feed: DialFeed): void {
  if (!feed.local) return
  const held = feed.skill ?? 0
  const { slot } = dial
  // 0x4595B4..0x45960E: a new skill in hand, with the slot shut, is noted.
  if (slot.held === 0 && dial.chosenFor !== held && held !== 0) {
    dial.chosenFor = held
    dial.chosen = true
  }
  // 0x459AA1..0x459AAC.
  if (slot.next !== SLOT_KEEP) slot.held = slot.next
}

/** What the draw lays down this picture (0x45876A..0x458A66). */
function pictureOf(dial: AimDial, angle: number): DialPicture {
  if (dial.level === 0) return NOTHING
  const alpha = Math.min(255, dial.level * STOP_ALPHA_PER_LEVEL)
  return {
    face: dial.fanAlpha >= ALPHA_TEST ? { fans: dial.fans, alpha: dial.fanAlpha } : null,
    stops: { bits: dial.stops, alpha },
    needle: { angle, alpha }
  }
}

/** One of the exe's pictures: the dial, then the slot, then the panel, the
 * frame's order (0x44E54C, 0x44E570, 0x44E5A7). */
export function dialPicture(dial: AimDial, feed: DialFeed): void {
  const gate = raisesDial(feed.skill) && !feed.menu
  const angle = drawPass(dial, feed, gate)
  dial.shown = pictureOf(dial, angle)
  slotPass(dial, feed, gate)
  panelPass(dial, feed)
}

/** One frame of the screen, `seconds` long: the picture it is due, if it is. */
export function stepAimDial(dial: AimDial, feed: DialFeed, seconds: number): void {
  dial.clock += seconds
  if (dial.clock < FRAME_SECONDS) return
  dial.clock -= FRAME_SECONDS
  // A pass draws one picture after however many steps were due (0x47FC49).
  if (dial.clock >= FRAME_SECONDS) dial.clock = 0
  dialPicture(dial, feed)
}
