// PHASE 002 (domain) — SHOCKWAVE, skill 56, the ACE's unlimited push. Pure.
//
// The arm is 0x47CCA0 (`weapons/fire/hero-five.md` in the disasm repo): the
// suicide's arm with the pig left standing — `0x487AD0(x, z, 0x56, 0x800, 1,
// 0x2616, 0x780)`, fifteen points over a field of 2048 at a force of 9750,
// and none of the suicide's three removal calls, so the burst sweeps the pig
// that set it off as well. It runs at the END of clip 81, after the ten-frame
// fuse (the end-of-sequence byte map 0x473638, `weapons/espionage.md`).
// lib/game/shockwave.ts.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import {
  SHOCKWAVE_BLAST,
  SHOCKWAVE_DAMAGE,
  SHOCKWAVE_FORCE,
  createShockwave
} from '../src/lib/game/shockwave'
import { SACRIFICE_BLAST } from '../src/lib/game/suicide'
import { SUICIDE_EFFECT_ID, flingSpeed } from '../src/lib/game/blast'
import { BLAST_CORE, blastReach, lobOf } from '../src/lib/game/grenade'
import { isDead } from '../src/lib/game/health'
import { amountOf, give, UNLIMITED } from '../src/lib/game/inventory'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { ClipTiming } from '../src/lib/game/clips'
import type { Velocity } from '../src/lib/game/tumble'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'

const ACE = 16
const GRUNT = 0

/** An ACE at the origin and whoever else the spec stands up beside it — the
 * kit is `outfit`'s, so the unlimited shockwave is the exe's record and not a
 * fixture's (lib/game/kits.ts). */
const squad = (others: { x: number; z: number }[]): Pig[] => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['ace'] },
      // A side with nobody on it is refused, so a lone pig is a one-sided
      // battle — which is all a spec of the user alone needs.
      ...(others.length > 0 ? [{ name: 'B', pigNames: others.map((_, i) => `other${i}`) }] : [])
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: ACE },
      ...others.map((one) => ({ ...one, heading: 0, pigClass: GRUNT }))
    ]
  })
  return game.players.flatMap((player) => player.pigs)
}

/** Clip 81 at fifty frames — two seconds — and nothing else timed. */
const CLIP_FRAMES = 50
const clips = (): ClipTiming[] => {
  const all: ClipTiming[] = []
  all[weaponOf(SKILL.SHOCKWAVE).attackClip] = { frameCount: CLIP_FRAMES }
  return all
}

interface Field {
  wave: ReturnType<typeof createShockwave>
  events: BattleEvent[]
  thrown: Map<number, Velocity>
}

const field = (pigs: Pig[]): Field => {
  const events: BattleEvent[] = []
  const thrown = new Map<number, Velocity>()
  const wave = createShockwave(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      fling: (pig, velocity) => thrown.set(pig.id, velocity),
      clips: clips()
    },
    (event) => events.push(event)
  )
  return { wave, events, thrown }
}

/** Press, then run the fuse and the clip out. */
const use = ({ wave }: Field, pig: Pig): void => {
  expect(wave.begin(pig)).toBe(true)
  wave.update(FIRE_FUSE + CLIP_FRAMES / CLIP_FPS + 0.01)
}

test('the ACE carries it unlimited, and it plays clip 81', { tag: '@nodata' }, () => {
  const [ace] = squad([])
  // exe: kits.ts's class 16 record — `[56, -1]`, the one unlimited slot the
  // ACE adds over class 15 (unit/weapons/elite.spec.ts).
  expect(amountOf(ace.carrying, SKILL.SHOCKWAVE)).toBe(UNLIMITED)
  // exe: the skill record 0x4D7320 + 56·80 — attack clip 81, the one 51, 53
  // and 55 share (`weapons/fire/press-camera.md`, the hold table).
  expect(weaponOf(SKILL.SHOCKWAVE).attackClip).toBe(81)
})

test('fifteen points over 2048, at a force of 9750', { tag: '@nodata' }, () => {
  // exe: weapons/fire/hero-five.md, 0x47CCA0 — the push at 0x47CD06 is
  // `0x487AD0(x, z, 0x56, 0x800, 1, 0x2616, 0x780)`.
  // 0x780 = 1920 in 128ths: FIFTEEN points at the core.
  expect(SHOCKWAVE_DAMAGE).toBe(1920)
  expect(SHOCKWAVE_DAMAGE / DAMAGE_UNIT).toBe(15)
  // 0x800 = 2048, the field — the suicide's own (0x47CC06).
  expect(SHOCKWAVE_BLAST).toBe(2048)
  expect(SHOCKWAVE_BLAST).toBe(SACRIFICE_BLAST)
  // 0x2616 = 9750, the FORCE: harder than anything in the weapon table — the
  // SUPER TNT's 6500 is the row maximum (unit/weapons/unclaimed.spec.ts).
  expect(SHOCKWAVE_FORCE).toBe(9750)
  expect(SHOCKWAVE_FORCE).toBeGreaterThan(lobOf(38)!.force)
})

test('the user is hurt and thrown by its own burst, and lives', { tag: '@nodata' }, () => {
  const [ace] = squad([])
  const world = field([ace])
  const before = ace.health
  use(world, ace)
  // exe: 0x47CCA0 — none of the suicide's removal calls (0x4A8BA0 /
  // 0x4A9EE0 / 0x4A9E50), so the pig is in its own sweep, at the core:
  // the whole fifteen…
  expect(ace.health).toBe(before - 15)
  expect(isDead(ace)).toBe(false)
  const hit = world.events.find((event) => event.kind === 'damaged' && event.pig === ace.id)
  expect(hit).toMatchObject({ amount: 15, blow: true })
  // …and the whole force, straight up — a burst inside the footprint goes up
  // (lib/game/tumble.ts, `hurlVelocity`); up is negative y in game space.
  const flung = world.thrown.get(ace.id)
  expect(flung).toBeDefined()
  expect(flung!.vx).toBe(0)
  expect(flung!.vz).toBe(0)
  expect(flung!.vy).toBeCloseTo(-flingSpeed(SHOCKWAVE_FORCE, 1), 6)
})

test('everything in reach is thrown with it, and it is the suicide burst', { tag: '@nodata' }, () => {
  const [ace, near, far] = squad([
    { x: 1000, z: 0 },
    // The rim is the core's 512 past the reach (lib/game/grenade.ts, `blastShare`).
    { x: BLAST_CORE + blastReach(SHOCKWAVE_BLAST) + 500, z: 0 }
  ])
  const world = field([ace, near, far])
  const nearBefore = near.health
  const farBefore = far.health
  use(world, ace)
  // exe: 0x47CD06 — effect id 0x56, the suicide's (0x47CC06), which is also
  // what the remake keys the E_1000P sound and the picture on.
  const blasts = world.events.filter((event) => event.kind === 'blasted')
  expect(blasts).toHaveLength(1)
  expect(blasts[0]).toMatchObject({ effect: SUICIDE_EFFECT_ID })
  expect(SUICIDE_EFFECT_ID).toBe(0x56)
  // A pig inside the field takes a share and is thrown AWAY from the ACE.
  expect(near.health).toBeLessThan(nearBefore)
  expect(near.health).toBeGreaterThan(nearBefore - 15)
  expect(world.thrown.get(near.id)!.vx).toBeGreaterThan(0)
  // …and one past it is left alone.
  expect(far.health).toBe(farBefore)
  expect(world.thrown.has(far.id)).toBe(false)
})

test('nothing lands before the fuse and the clip have run', { tag: '@nodata' }, () => {
  const [ace] = squad([])
  const world = field([ace])
  const before = ace.health
  expect(world.wave.begin(ace)).toBe(true)
  // A second press while one is under way starts nothing.
  expect(world.wave.begin(ace)).toBe(false)
  // exe: weapons/fire/press-camera.md — `Pig::Fire`'s arm 0x469501 only
  // asks for the press view: no mutter at the press.
  expect(world.events.some((event) => event.kind === 'muttered')).toBe(false)
  world.wave.update(FIRE_FUSE + 0.01)
  // The fuse is out and clip 81 is on: `Pig::Attack` (0x469751).
  expect(world.events).toContainEqual({ kind: 'clip', pig: ace.id, index: 81, once: true })
  expect(world.wave.running()).toBe(true)
  expect(ace.health).toBe(before)
  // exe: the end-of-sequence byte map 0x473638 hands 56 to the fire
  // dispatcher — the burst is at the clip's end.
  world.wave.update(CLIP_FRAMES / CLIP_FPS)
  expect(world.wave.running()).toBe(false)
  expect(ace.health).toBe(before - 15)
})

test('the ACE keeps it, and a crate-given one is spent and put away', { tag: '@nodata' }, () => {
  const [ace] = squad([])
  ace.holding = SKILL.SHOCKWAVE
  use(field([ace]), ace)
  // Unlimited: `Pig::Attack`'s spend leaves a −1 slot alone (0x469751,
  // `weapons/melee.md`).
  expect(amountOf(ace.carrying, SKILL.SHOCKWAVE)).toBe(UNLIMITED)
  expect(ace.holding).toBe(SKILL.SHOCKWAVE)

  // A GRUNT handed one by a crate: the slot goes, and the last one puts the
  // hands away at the clip's end (0x46E3EE, `weapons/melee.md`).
  const [, grunt] = squad([{ x: 5000, z: 5000 }])
  give(grunt.carrying, SKILL.SHOCKWAVE, 1)
  grunt.holding = SKILL.SHOCKWAVE
  const before = grunt.health
  use(field([grunt]), grunt)
  expect(amountOf(grunt.carrying, SKILL.SHOCKWAVE)).toBe(0)
  expect(grunt.holding).toBeNull()
  expect(grunt.health).toBe(before - 15)
})
