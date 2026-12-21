// PHASE 002 (domain) — #728: what a bee or a butterfly goes to. Pure.
//
// `objects/animals.md` § What a bee or a butterfly goes to (the disasm repo):
// the choice 0x4395C0..0x439898. The exe's `rand()` is scripted, so each
// assertion says which draw it is. lib/game/animalSeek.ts, lib/game/hoverFlight.ts.

import { test, expect } from '@playwright/test'

import type { Rand } from '../src/lib/game/ambientAirship'
import { KIND, makeAnimal } from '../src/lib/game/animals'
import type { Animal } from '../src/lib/game/animals'
import { ThingKind, scoreOf, seek } from '../src/lib/game/animalSeek'
import type { SeekWorld, Thing } from '../src/lib/game/animalSeek'
import { stepHover } from '../src/lib/game/hoverFlight'

/** `rand()` answering `draws` in turn, and failing the spec past the end. */
const scripted = (...draws: number[]): Rand => {
  let at = 0
  return () => {
    if (at >= draws.length) throw new Error(`rand drawn a ${at + 1}th time`)
    return draws[at++]
  }
}

const pig = (over: Partial<Thing>): Thing => ({
  key: 'pig:1',
  kind: ThingKind.Pig,
  x: 100,
  y: -200,
  z: 300,
  out: false,
  health: 10,
  computerInCampaign: false,
  acting: false,
  ...over
})

const bee = (id = 0): Animal => {
  const one = makeAnimal(id, KIND.BEE, { x: 0, y: -1000, z: 0 }, 0, () => 0)
  one.y = -1000
  return one
}

const world = (things: Thing[], claims = new Map<string, number>()): SeekWorld => ({ things, claims, ground: () => -40 })

test('#728 R4: the scores — an outhouse 45, boots 15, a pig 15 or 25, +10 off turn, less its health over 30', { tag: '@nodata' }, () => {
  // exe: objects/animals.md, 0x439609, 0x439610 — BOG 0x2D, BOOTS 0xF.
  expect(scoreOf({ ...pig({}), kind: ThingKind.Bog })).toBe(45)
  expect(scoreOf({ ...pig({}), kind: ThingKind.Boots })).toBe(15)
  // exe: 0x43962C, 0x43965C — a pig 0xF, +0xA when not the pig on turn.
  expect(scoreOf(pig({ acting: true }))).toBe(15)
  expect(scoreOf(pig({}))).toBe(25)
  // exe: 0x439646 — 0x19 for the computer's side in a game of one player.
  expect(scoreOf(pig({ computerInCampaign: true }))).toBe(35)
  // exe: 0x43965F..0x439679 — over 30 points, less each point over.
  expect(scoreOf(pig({ health: 30 }))).toBe(25)
  expect(scoreOf(pig({ health: 31.9 }))).toBe(24)
  expect(scoreOf(pig({ health: 50 }))).toBe(5)
  // exe: 0x439617..0x439625 — state 1 or 8: none.
  expect(scoreOf(pig({ out: true }))).toBe(0)
})

test('#728 R4: the first of the highest is claimed and the target is 256..383 over it', { tag: '@nodata' }, () => {
  const one = bee(3)
  const claims = new Map<string, number>()
  const boots: Thing = { ...pig({ key: 'object:9', x: 900, y: -60, z: -900 }), kind: ThingKind.Boots }
  const target = pig({ key: 'pig:2' })
  // exe: 0x43967F — rand & 0x3F on every score not 0, in the list's order:
  // boots 15 + 0x3F = 78, the pig 25 + 0x35 = 78 — a tie, and 0x439689's jle
  // keeps the first; then 0x439816 — the hover's rand & 0x7F, 0x7F.
  seek(one, world([boots, target], claims), scripted(0x3f, 0x35, 0x7f))
  expect(one.follows).toBe('object:9')
  expect(claims.get('object:9')).toBe(3)
  // exe: 0x4397C9..0x439860 — its x, z and y + 0x100 + (rand & 0x7F).
  expect(one.target).toEqual({ x: 900, y: -60 - 256 - 0x7f, z: -900 })
  // exe: 0x439867..0x43988C — the height the body's own y.
  expect(one.height).toBe(-1000)
})

test('#728 R4: a thing another animal has is visited once, not followed', { tag: '@nodata' }, () => {
  const one = bee(4)
  const claims = new Map<string, number>([['pig:1', 0]])
  // exe: 0x43971A..0x4397C4 — [obj'+0x14] set: the target over it and
  // [obj+0xA8] cleared.
  seek(one, world([pig({})], claims), scripted(0, 0))
  expect(one.follows).toBeNull()
  expect(one.target).toEqual({ x: 100, y: -200 - 256, z: 300 })
  expect(claims.get('pig:1')).toBe(0)
})

test('#728 R4: nothing to find — a random spot 256..383 over the ground', { tag: '@nodata' }, () => {
  const one = bee()
  // exe: 0x4396AA..0x43970E — x then z ((rand % 0x30) − 0x18) << 9, the ground
  // there (0x4A5140) + 0x100 + (rand & 0x7F); a pig out scores none and draws
  // no jitter.
  seek(one, world([pig({ out: true })]), scripted(0x18, 0x19, 0x10))
  expect(one.follows).toBeNull()
  expect(one.target).toEqual({ x: 0, y: -40 - 256 - 0x10, z: 512 })
})

test('#728 R4: it lets go of what it had first; with nothing better it takes it again', { tag: '@nodata' }, () => {
  const one = bee(1)
  one.follows = 'pig:1'
  const claims = new Map<string, number>([['pig:1', 1]])
  // exe: 0x4395C9..0x4395D5 — [obj'+0x14] = 0; nothing above 0 leaves
  // [obj+0xA8] as it was, so the thing just let go is claimed again
  // (0x4396A0, 0x4397C9).
  seek(one, world([pig({ out: true })], claims), scripted(0))
  expect(one.follows).toBe('pig:1')
  expect(claims.get('pig:1')).toBe(1)
})

test('#728 R4: one arrival in 32 looks for something', { tag: '@nodata' }, () => {
  const one = bee()
  one.target = { x: 0, y: -1000, z: 0 }
  const things = [pig({})]
  // exe: 0x439164..0x43916F — rand & 0x1F of 0: the choice; then the pig's
  // jitter, the hover's rand, and the frame's own jitter (0x439489).
  stepHover(one, { ...world(things), where: () => null }, scripted(0x20, 0, 0, 0))
  expect(one.follows).toBe('pig:1')
})
