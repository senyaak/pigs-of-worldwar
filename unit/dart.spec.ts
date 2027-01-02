// PHASE 002 (domain) — a DART's flight: weightless until its age passes its
// life, then plain gravity; skimming water at the frame's end, as the exe's
// landscape handler does after the physics' response. Pure, no Electron.
//
// `weapons/fire/water-skip.md` § After the kick: where a dart goes, and
// § Under the surface; `weapons/fire/static-contact-response.md`. The worked
// flights are `weapons/fire/dart-after-skim.py`'s, which runs the exe's own
// ground walk 0x40B980 and response 0x414010 frame by frame.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { flyDart, launchDart } from '../src/lib/game/dart'
import { surfaceCrossing } from '../src/lib/game/groundSegment'
import type { DartEnd, DartFlight, DartWorld } from '../src/lib/game/dart'
import { fireShot } from '../src/lib/game/projectile'
import type { Shot } from '../src/lib/game/projectile'
import type { BattleEvent } from '../src/lib/game/events'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'

const MEDIC_DART = 17

/** Flat open water at height 0 over the whole map (terrain type 4 with the
 * water flag, as every wet sample of CAMP, BAY and ARCHI). */
const POND = terrain(() => 0, () => ({ type: TILE_WATER | 4 }))
/** …and flat dry ground at 0. */
const FIELD = terrain(() => 0)

interface Flown {
  shot: Shot
  flight: DartFlight
  events: BattleEvent[]
  /** Where the mine arm was asked, once per contact the walk reported. */
  trod: { x: number; z: number }[]
  world: DartWorld
}

/** A dart at the start of a frame at `at`, `along` +x and `down` a frame
 * (Y-down: a positive `down` is falling), having flown `frames` frames. */
function dart(query: typeof POND, at: { x: number; y: number; z: number }, along: number, down: number, frames: number): Flown {
  const shot = fireShot(MEDIC_DART, at, Math.PI / 2, 0)
  if (!shot) throw new Error('17 is a gun')
  shot.vx = fromExeSpeed(along)
  shot.vy = fromExeSpeed(down)
  shot.vz = 0
  shot.age = frames
  const flight: DartFlight = { ...launchDart(shot), frames }
  const events: BattleEvent[] = []
  const trod: { x: number; z: number }[] = []
  const world: DartWorld = {
    query,
    mines: {
      tread: (x, z) => {
        trod.push({ x, z })
        return false
      }
    },
    meets: () => null,
    grounded: () => {},
    reach: 85
  }
  return { shot, flight, events, trod, world }
}

/**
 * A dart at 299 a frame arriving `degrees` below the level, whose frame —
 * the one after `frames` flown — crosses flat water at `x` at the fraction
 * `f` of its travel (`dart-after-skim.py`'s `arrive`). Set at the START of
 * that frame.
 */
function arriving(degrees: number, f: number, x: number, frames: number): Flown {
  const a = (degrees * Math.PI) / 180
  const along = 299 * Math.cos(a)
  const down = 299 * Math.sin(a)
  return dart(POND, { x: x - f * along, y: -f * down, z: 100 }, along, down, frames)
}

/** One of the exe's frames, ended. */
const frame = (flown: Flown): DartEnd | null =>
  flyDart(flown.shot, flown.flight, FRAME_SECONDS, flown.world, (event) => flown.events.push(event))?.end ?? null

const perFrame = (perSecond: number): number => perSecond * FRAME_SECONDS
const skims = (flown: Flown): number => flown.events.filter((one) => one.kind === 'skimmed').length

test('R1: a dart meeting water at 10° at the very end of its frame leaves with 289.7 along and 0.5 + 59 up', { tag: '@nodata' }, () => {
  // A hair short of 1, so the frame does end under the surface: the exe's
  // walk reports a crossing only for a segment that reaches it.
  const flown = arriving(10, 1 - 1e-9, 150, 4)
  expect(frame(flown)).toBeNull()
  // exe: static-contact-response.md, "A dart on water", 10° at f = 1 —
  // (289.7, +0.5) out of 0x414010; then water-skip.md, 0x437ED6..0x437F0B —
  // ftol(299) / 5 = 59 ADDED straight up by 0x4A9260. Not ended (0x437F10).
  expect(perFrame(flown.shot.vx)).toBeCloseTo(289.7, 1)
  expect(-perFrame(flown.shot.vy)).toBeCloseTo(0.5 + 59, 1)
  expect(skims(flown)).toBe(1)
})

test('R1: …crossing halfway through its frame it leaves with 294.3 along and −50.5 + 59 up', { tag: '@nodata' }, () => {
  const flown = arriving(10, 0.5, 150, 4)
  expect(frame(flown)).toBeNull()
  // exe: static-contact-response.md, 10° at f = 0.5: (294.3, −50.5); the kick
  // 59 on top (water-skip.md, 0x437ED6..0x437F0B).
  expect(perFrame(flown.shot.vx)).toBeCloseTo(294.3, 1)
  expect(-perFrame(flown.shot.vy)).toBeCloseTo(-50.5 + 59, 1)
})

test('R1: a dart meeting water plunging, or slower than 150, is doused', { tag: '@nodata' }, () => {
  // exe: water-skip.md, 0x437C92 — falling at least as fast as it travels is a
  // plunge (class 0, 0x407772), which douses whatever the speed.
  const steep = arriving(60, 0.5, 150, 4)
  expect(frame(steep)).toBe('water')
  expect(steep.events.map((one) => one.kind)).toEqual(['doused'])
  // exe: 0x437C8C — `cmp ax, 96h; jb` on the contact's truncated speed.
  const slow = dart(POND, { x: 150, y: -10, z: 100 }, 140, 20, 4)
  expect(frame(slow)).toBe('water')
  expect(slow.events.map((one) => one.kind)).toEqual(['doused'])
  // …and 150 itself is not under it: it skims.
  const just = dart(POND, { x: 150, y: -10, z: 100 }, Math.sqrt(150 * 150 - 20 * 20) + 1e-6, 20, 4)
  expect(frame(just)).toBeNull()
  expect(skims(just)).toBe(1)
})

test('R1: a skim that leaves it heading down sends it on under the water to the map\'s edge', { tag: '@nodata' }, () => {
  // exe: water-skip.md § Under the surface; dart-after-skim.py, "20 deg, f = 0.5,
  // from the map's centre heading +x": the contact leaves −99.2, the kick
  // makes it −40.2, and nothing is reported again — on its 62nd frame (the
  // script's frame 56 after the skim on the sixth) it is past x 15871 at
  // 16009, 6949.8 under, and the edge test finishes it (0x436044..0x43614C).
  const flown = arriving(20, 0.5, 150, 5)
  let ended: DartEnd | null = null
  // The battle's own step, 1/60 s: the dart's frames are the exe's whatever
  // the step.
  for (let step = 0; step < 6000 && !ended; step++) {
    ended = flyDart(flown.shot, flown.flight, 1 / 60, flown.world, (event) => flown.events.push(event))?.end ?? null
  }
  expect(ended).toBe('air')
  expect(flown.flight.frames).toBe(62)
  // …and puts it back on the x it had a frame before, 281 short (0x436110..0x43613E).
  expect(flown.shot.x).toBeCloseTo(15728, -1)
  expect(flown.shot.y).toBeCloseTo(6949.8, 0)
  expect(skims(flown)).toBe(1)
  // One contact in all: the skim's own. Under the surface there is no floor.
  expect(flown.trod).toHaveLength(1)
})

test('R1: a dart sinking past 32769 under is put at 31766 over the same spot, still falling, and is doused coming down', { tag: '@nodata' }, () => {
  // exe: water-skip.md, 0x435F65..0x435F7C — the height clamp compares the
  // truncated height as a word (`cmp ax, 7C16h`, 0x435F6A), so a height of
  // −32769..−33769 reads as 31767..32767 and is put at 31766 (a defect,
  // docs/facts/exe-fixes.md).
  const deep = { x: 5344, y: 32700, z: 100 }
  const flown = dart(POND, deep, 198.5, 400, 101)
  expect(frame(flown)).toBeNull()
  expect(flown.shot.y).toBeCloseTo(-31766, 6)
  expect(flown.shot.x).toBeCloseTo(5344 + 198.5, 6)
  // Still falling, gravity's 10 on: the clamp touches the height alone.
  expect(perFrame(flown.shot.vy)).toBeCloseTo(410, 6)
  // …and it comes down onto the water as a plunge (class 0), doused
  // (0x437C92; dart-after-skim.py, the corner case: "DOUSED").
  let ended: DartEnd | null = null
  for (let i = 0; i < 200 && !ended; i++) ended = frame(flown)
  expect(ended).toBe('water')
  expect(flown.events.map((one) => one.kind)).toEqual(['doused'])
})

test('R1: a skim that leaves it climbing but under the surface brings it out on the fourth frame with nothing reported', { tag: '@nodata' }, () => {
  // exe: dart-after-skim.py, R2 crossing at x 150: 10° at f = 0.5 ends its
  // frame 26.0 under; three frames under (17.4, 8.9, 0.4) with nothing
  // reported, out on the fourth at +8.1 — inside one tile, a rising contact
  // (class 2, 0x40778E) that the response leaves alone (0x4141F4) and the water
  // arm passes on (0x437E70): no sound, no spray, no kick.
  const flown = arriving(10, 0.5, 150, 5)
  const heights: number[] = []
  for (let i = 0; i < 5; i++) {
    expect(frame(flown)).toBeNull()
    heights.push(-flown.shot.y)
  }
  const expected = [-26.0, -17.4, -8.9, -0.4, 8.1]
  heights.forEach((height, i) => expect(height).toBeCloseTo(expected[i], 1))
  expect(-perFrame(flown.shot.vy)).toBeCloseTo(8.5, 1)
  expect(skims(flown)).toBe(1)
  // The walk reported the skim and the rising contact (x 1180 → 1475, one tile).
  expect(flown.trod).toHaveLength(2)
  // …then it climbs to 187 while its life runs, arcs, and meets the water again
  // on the script's frame 33 at 303 a frame: a skim with a kick of 60 that
  // leaves it heading down 8.8, under for good, and out at the edge on the
  // script's frame 53, at 15892, 2100.5 under.
  let ended: DartEnd | null = null
  for (let i = 0; i < 200 && !ended; i++) ended = frame(flown)
  expect(skims(flown)).toBe(2)
  expect(ended).toBe('air')
  expect(flown.flight.frames).toBe(6 + 53)
  // …from x 15892, put back where it stood a frame before (0x436110..0x43613E).
  expect(flown.shot.x).toBeCloseTo(15597, -1)
  expect(flown.shot.y).toBeCloseTo(2100.5, 0)
})

test('R1: …crossing a tile edge on its way out, the walk reports nothing at all', { tag: '@nodata' }, () => {
  // exe: dart-after-skim.py, crossing at x 400: the frame out runs 1430 → 1725
  // across x 1536 — "from under, up through it after the edge: nothing"
  // (movement/heightfield-segment.md).
  const flown = arriving(10, 0.5, 400, 5)
  for (let i = 0; i < 5; i++) expect(frame(flown)).toBeNull()
  expect(-flown.shot.y).toBeCloseTo(8.1, 1)
  expect(flown.trod).toHaveLength(1)
})

test('R1: coming down onto water again, under about 60 down it skims up; at 100 down only past 0.89 of its frame', { tag: '@nodata' }, () => {
  // exe: dart-after-skim.py part 4 — at 294 along and d down, what 0x414010
  // leaves plus the kick ftol(speed)/5: 52 down climbs at every f; 100 down
  // climbs only for f above 0.892.
  const at = (down: number, f: number): number => {
    const flown = dart(POND, { x: 150 - f * 294, y: -f * down, z: 100 }, 294, down, 10)
    expect(frame(flown)).toBeNull()
    return -perFrame(flown.shot.vy)
  }
  // (At the very start of the frame the dart would already be on the
  // surface, which the walk does not report: f = 0.01 stands for 0.)
  expect(at(52, 0.01)).toBeGreaterThan(0)
  expect(at(52, 0.5)).toBeGreaterThan(0)
  expect(at(100, 0.85)).toBeLessThan(0)
  expect(at(100, 0.9)).toBeGreaterThan(0)
})

test('R2: weightless while its age is 30 or under, then gravity of 10 a frame squared; its life never ends it', { tag: '@nodata' }, () => {
  const flown = dart(FIELD, { x: -15000, y: -10000, z: 100 }, 300, 0, 0)
  const falls: number[] = []
  let ended: DartEnd | null = null
  for (let i = 0; i < 200 && !ended; i++) {
    ended = frame(flown)
    falls.push(perFrame(flown.shot.vy))
  }
  // exe: row +0x24 = 0 (0x4C25F4), so the body maker attaches no gravity
  // (0x4A8E4B..0x4A8E55) and the drag is skipped for the type (0x410DEA): a
  // straight line at constant velocity…
  for (let i = 0; i < 31; i++) expect(falls[i]).toBe(0)
  // …until the tail sees its age over the life of 30 (0x4368F5..0x436917),
  // which attaches plain gravity, 10 a frame squared (0x4AA0EC), from the step
  // after: the update that brings its age to 31 is its 31st.
  expect(falls[31]).toBeCloseTo(10, 6)
  expect(falls[40]).toBeCloseTo(100, 6)
  // Its life of 30 (0x4320EE) did not end it…
  expect(falls.length).toBeGreaterThan(31)
  // …the ground did (R2's next scenario).
  expect(ended).toBe('ground')
})

test('R2: it ends on dry ground, and at the map\'s edge', { tag: '@nodata' }, () => {
  // exe: water-skip.md — the ground: state 6 (0x437F31); the edge: x past
  // 15871 finishes it (0x436044..0x43614C).
  const ground = dart(FIELD, { x: 0, y: -40, z: 100 }, 200, 80, 3)
  expect(frame(ground)).toBe('ground')
  // …telling it where it stopped, for its sound (#558: map 0x4381C4,
  // 0x43806C..0x4380FC).
  expect(ground.events).toEqual([{ kind: 'roundGrounded', at: { x: ground.shot.x, y: ground.shot.y, z: ground.shot.z } }])
  const edge = dart(FIELD, { x: 15700, y: -500, z: 100 }, 299, 0, 3)
  expect(frame(edge)).toBe('air')
  // exe: 0x436110..0x43613E — put back on its stored x and z, and no height is.
  expect(edge.shot).toMatchObject({ x: 15700, y: -500, z: 100 })
})

test('the walk finds a crossing from above, and from under only up through one tile', { tag: '@nodata' }, () => {
  // exe: dart-after-skim.py part 2, the walk 0x40B980 on flat ground at 0
  // (Y-down here: above is a negative y).
  const at = (a: [number, number], b: [number, number]): number | null => {
    const hit = surfaceCrossing(FIELD, { x: a[0], y: -a[1], z: 100 }, { x: b[0], y: -b[1], z: 100 })
    return hit === null ? null : Math.round(hit.x)
  }
  expect(at([100, 30], [300, -30])).toBe(200)
  expect(at([400, 30], [700, -30])).toBe(550)
  expect(at([100, -30], [300, -50])).toBeNull()
  expect(at([400, -30], [700, -50])).toBeNull()
  expect(at([100, -10], [300, 10])).toBe(200)
  expect(at([400, -10], [700, 10])).toBeNull()
  expect(at([300, -10], [600, 10])).toBeNull()
  expect(at([400, -10], [1100, 40])).toBeNull()
})
