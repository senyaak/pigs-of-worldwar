// PHASE 002 (domain) — a bouncing grenade CLICKS. Pure, no Electron.
//
// Read out of the exe (`anim/moment-sounds.md` § The grenade's bounce): the
// projectile's landscape contact 0x4377D0 and object contact 0x4381F0 end in
// one switch on the kind, whose bounce arm (0x438103, 0x43837B) plays 30
// I_PICKUP for kinds 24..33 and 37 at `min(60, speed / 10)` and
// `100 + (rand & 63)`, only past two gates: the contact's speed over 10, and
// the counter `[proj+0xC8]`, which the update counts up once a frame
// (0x435F39) and the arm zeroes (0x43815E, 0x4383DA), over 3. Off a pig the
// object contact leaves before the switch (0x4382D6).
//
// `lib/game/lobs.ts` and `lib/game/lobClick.ts` are on trial; the audio half
// is `audio/battleAudio.ts`.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { lobOf } from '../src/lib/game/grenade'
import type { Lob, Lobbed } from '../src/lib/game/grenade'
import { clickOnBounce, clicks } from '../src/lib/game/lobClick'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

/** 19 GRENADE: id 412, kind 24 (lib/game/grenade.ts). */
const GRENADE = 19
/** 33 MEDICINE BALL: id 425, kind 37. */
const BALL = 33
const ROW = lobOf(GRENADE)!

/** The clicks heard so far. */
const clicked = (heard: BattleEvent[]): Extract<BattleEvent, { kind: 'lobBounced' }>[] =>
  heard.flatMap((one) => (one.kind === 'lobBounced' ? [one] : []))

interface Rig {
  lobs: Lobs
  shot: Lobbed
  heard: BattleEvent[]
}

/**
 * A battle of lobs over ground of height `ground` (up, as the fixture takes it) with one
 * lob of `skill` in it at `place`, moving at `velocity` exe units a frame, its
 * click counter at `sinceClick`.
 */
function rig(
  skill: number,
  place: { x: number; y: number; z: number },
  velocity: { x: number; y: number; z: number },
  sinceClick: number,
  world: { ground?: number; obstacles?: Obstruction; pigs?: Pig[]; wet?: boolean } = {}
): Rig {
  const heard: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => world.pigs ?? [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(
        () => world.ground ?? 0,
        () => (world.wet === true ? { type: TILE_WATER | 4 } : {})
      ),
      obstacles: world.obstacles ?? NO_OBSTACLES,
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    (event) => heard.push(event)
  )
  expect(lobs.drop(skill, place, 0, 0, 0)).not.toBeNull()
  const shot = lobs.all()[0]
  shot.vx = fromExeSpeed(velocity.x)
  shot.vy = fromExeSpeed(velocity.y)
  shot.vz = fromExeSpeed(velocity.z)
  shot.sinceClick = sinceClick
  return { lobs, shot, heard }
}

/** Step the battle at the engine's own step through `frames` of the exe's,
 * calling `seen` once each has ended (unit/lobContact.spec.ts). */
const framesOf = (lobs: Lobs, frames: number, seen: (frame: number) => void = () => {}): void => {
  let steps = 0
  for (let frame = 1; frame <= frames; frame++) {
    while (steps < Math.ceil((frame * FRAME_SECONDS) / STEP_SECONDS - 1e-9)) {
      lobs.update(STEP_SECONDS)
      steps++
    }
    seen(frame)
  }
}

/** A lob of this row's kind for the gates alone. */
const lobbed = (sinceClick: number): Lobbed => ({
  id: 0,
  skill: GRENADE,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  heading: 0,
  aim: 0,
  fuse: 5,
  age: 0,
  sinceClick,
  spin: { x: 0, y: 0, z: 0 },
  resting: false,
  unturned: false,
  doused: false,
  sink: null
})

/** One bounce of a grenade whose counter is at `sinceClick`, at `speed` exe
 * units a frame: the volume heard, or null. */
const bounce = (sinceClick: number, speed: number, row: Lob = ROW): number | null => {
  const heard: BattleEvent[] = []
  clickOnBounce(lobbed(sinceClick), row, fromExeSpeed(speed), (event) => heard.push(event))
  const [one] = clicked(heard)
  return one === undefined ? null : one.volume
}

test('R1: a grenade landing at 400 a frame clicks at 40', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md, 0x438103..0x43815E — the volume is a tenth of
  // the contact's speed, 0x43811A..0x438130.
  expect(bounce(4, 400)).toBe(40)
  // …through the battle: it falls 395 in its frame and the frame's gravity of
  // 10 (0x410F12) makes the contact 405, a tenth of it 40.
  const { lobs, heard } = rig(GRENADE, { x: 0, y: -200, z: 0 }, { x: 0, y: 395, z: 0 }, 4)
  framesOf(lobs, 1)
  expect(clicked(heard)).toEqual([{ kind: 'lobBounced', at: expect.anything(), volume: 40 }])
})

test('R1: at 800 it clicks at 60, the cap', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md, 0x43811A — `min(60, speed / 10)`.
  expect(bounce(4, 800)).toBe(60)
  expect(bounce(4, 599)).toBe(59)
  expect(bounce(4, 0xfff)).toBe(60)
})

test('R1: at a speed of 10 or less it is silent, over 10 it clicks', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md, 0x438107 and 0x43837B — `speed <= 10` leaves.
  expect(bounce(4, 10)).toBeNull()
  expect(bounce(4, 10.9), 'the speed is chopped to a whole unit (0x4AE390)').toBeNull()
  expect(bounce(4, 11)).toBe(1)
})

test('R1: within three frames of the last click it is silent', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md, 0x43810C and 0x438384 — `[proj+0xC8] <= 3`
  // leaves; the arm zeroes it (0x43815E).
  expect(bounce(3, 400)).toBeNull()
  expect(bounce(4, 400)).toBe(40)
  const shot = lobbed(9)
  clickOnBounce(shot, ROW, fromExeSpeed(400), () => {})
  expect(shot.sinceClick).toBe(0)
})

test('R1: a grenade hitting the ground over and over clicks at most once in four frames', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md — the update counts `[proj+0xC8]` up once a
  // frame (0x435F39) after the frame's contacts are pumped (0x4A8955 before
  // 0x4A8982), so after a click on frame n the next is on frame n + 4 at the
  // soonest. A grenade bouncing down to its bob on grass touches the ground
  // every two or three frames (weapons/fire/blast-push-projectile.md § A
  // grenade lying on the ground).
  const { lobs, heard } = rig(GRENADE, { x: 0, y: -200, z: 0 }, { x: 0, y: 395, z: 0 }, 4)
  const frames: number[] = []
  framesOf(lobs, 100, (frame) => {
    for (let i = frames.length; i < clicked(heard).length; i++) frames.push(frame)
  })
  expect(frames[0]).toBe(1)
  expect(frames.length).toBeGreaterThan(1)
  for (let i = 1; i < frames.length; i++) expect(frames[i] - frames[i - 1]).toBeGreaterThanOrEqual(4)
  // …and lying in its bob it goes on touching at over 10, so it goes on
  // ticking, quietly, to the end of its fuse.
  expect(frames[frames.length - 1]).toBeGreaterThan(90)
  expect(clicked(heard)[clicked(heard).length - 1].volume).toBeLessThan(5)
})

test('R1: a fresh grenade counts from 0, so it clicks only once it has flown four frames', { tag: '@nodata' }, () => {
  // exe: nothing in the projectile's construction writes `[proj+0xC8]`
  // (0x431F00..0x43258D, its base 0x45DE90..0x45E02E): its heap block's old
  // contents start it. The remake keeps no heap and starts it at 0
  // (docs/facts/exe-fixes.md), and the count runs once a frame after the
  // contacts (0x4A8955, 0x4A8982).
  const born = rig(GRENADE, { x: 0, y: -200, z: 0 }, { x: 0, y: 395, z: 0 }, 0)
  expect(born.shot.sinceClick, 'lib/game/grenade.ts `lob` builds it at 0').toBe(0)
  framesOf(born.lobs, 1)
  expect(clicked(born.heard), 'its first frame').toEqual([])
  const flown = rig(GRENADE, { x: 0, y: -3000, z: 0 }, { x: 0, y: 395, z: 0 }, 0)
  let first = 0
  framesOf(flown.lobs, 10, (frame) => {
    if (first === 0 && clicked(flown.heard).length > 0) first = frame
  })
  expect(first).toBeGreaterThanOrEqual(5)
})

test('R1: a grenade bouncing off an object clicks like one off the ground', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md — the object contact's arm 0x43837B..0x4383DA is
  // the landscape's again, on its own speed `+0x14` (0x43826D..0x43827E).
  const wall: Obstruction = { ...NO_OBSTACLES, stopper: (x) => (x > 300 ? 1 : null) }
  const { lobs, heard } = rig(GRENADE, { x: 0, y: -3000, z: 0 }, { x: 405, y: 0, z: 0 }, 4, { obstacles: wall })
  framesOf(lobs, 1)
  expect(clicked(heard)).toEqual([{ kind: 'lobBounced', at: expect.anything(), volume: 40 }])
})

test('R1: a grenade skipping off water clicks after the skim', { tag: '@nodata' }, () => {
  // exe: weapons/fire/water-skip.md — a skip in any state but 2 falls through
  // 0x437F10 into the landing code and on to the kind switch (0x437F4B →
  // 0x43804B), whose bounce arm is the click's (anim/moment-sounds.md,
  // 0x438103). Flat at 405 a frame, it meets the water on its second frame at
  // a speed of 405.5.
  const { lobs, heard } = rig(GRENADE, { x: 0, y: -1, z: 0 }, { x: 405, y: 0, z: 0 }, 4, { wet: true })
  framesOf(lobs, 2)
  const kinds = heard.map((one) => one.kind).filter((kind) => kind === 'skimmed' || kind === 'lobBounced')
  expect(kinds).toEqual(['skimmed', 'lobBounced'])
  expect(clicked(heard)[0].volume).toBe(40)
})

test('R1: a grenade going through a pig makes no click', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md, 0x4382D6 — the object contact sends a pig's body
  // (type 0x1357) to 0x438462 before the switch, so no bounce arm runs.
  const pig = new Game({
    players: [{ name: 'Tommy', pigNames: ['Pig0'] }],
    spawns: [{ x: 0, z: 0, y: 0, body: { footOffset: 100, crownRise: 80 } }]
  }).players[0].pigs[0]
  const { lobs, shot, heard } = rig(GRENADE, { x: -800, y: -100, z: 0 }, { x: 200, y: 0, z: 0 }, 4, {
    ground: -20000,
    pigs: [pig]
  })
  let inside = false
  framesOf(lobs, 8, () => {
    if (Math.abs(shot.x - pig.position.x) < PIG_SIDE) inside = true
  })
  expect(inside, 'it went through the pig').toBe(true)
  expect(clicked(heard)).toEqual([])
})

test('UNCHANGED: only kinds 24..33 and 37 click', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md — the bounce arm is the switch's for kinds
  // 24..33 and 37 (byte maps 0x4381C4, 0x43856C); ids 412..421 and 425.
  for (let kind = 0; kind <= 54; kind++) {
    expect(clicks(kind), `kind ${kind}`).toBe((kind >= 24 && kind <= 33) || kind === 37)
  }
  expect(lobOf(BALL)!.kind).toBe(37)
  const ball = rig(BALL, { x: 0, y: -200, z: 0 }, { x: 0, y: 395, z: 0 }, 4)
  framesOf(ball.lobs, 1)
  expect(clicked(ball.heard)).toHaveLength(1)
  // A bouncing lob outside them — a kind no row of the set holds — is silent.
  let others = 0
  for (let skill = 0; skill < 0x200; skill++) {
    const row = lobOf(skill)
    if (row === null || clicks(row.kind)) continue
    others++
    expect(bounce(4, 400, row), `skill ${skill}, kind ${row.kind}`).toBeNull()
  }
  expect(others).toBeGreaterThan(0)
})

test('the click is I_PICKUP at the event\'s volume and a pitch of 100 to 163', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md, 0x438159 and 0x4383D5 — `Sound::Play(30
  // I_PICKUP, volume, 100 + (rand & 63))`; index 30 is I_PICKUP
  // (anim/audio-events.md).
  const played: { name: string; gain: number; rate: number }[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) => void played.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
  }
  const audio = createBattleAudio(() => bank)
  audio.listen({ kind: 'lobBounced', at: { x: 0, y: 0, z: 0 }, volume: 40 })
  expect(played.map((one) => one.name)).toEqual(['I_PICKUP'])
  expect(played[0].gain).toBeCloseTo(0.4, 6)
  expect(played[0].rate).toBeGreaterThanOrEqual(1)
  expect(played[0].rate).toBeLessThanOrEqual(1.63)
})
