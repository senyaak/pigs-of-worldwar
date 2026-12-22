// PHASE 002 (domain) — the LOBS as balls a blast's sight line meets: every
// grenade in the air or lying about is in the blast's world, but never the one
// going off. Pure: the real lobs on flat ground, their blast's sight world
// asking them.
//
// Read in `weapons/fire/blast-sight-rays.md` (the disasm repo): a sphere the
// blast's sphere reaches is asked through its slot 0x408FC0
// (`movement/sphere-point.md`). The world step runs a projectile's `Detonate`,
// which makes its blast, and deletes it in the same pass (0x4A8985..0x4A899F,
// `weapons/fire/explosion-in-destructor.md`), its body with it through the base
// destructor 0x45E060 (0x4327BC, `weapons/projectile-destructor.md`); the blast
// sweeps at its own first update, later in the walk
// (`effects/child-first-update.md`). So a grenade is gone from its own blast's
// list.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { sightWorld } from '../src/lib/game/blastSight'
import { Game } from '../src/lib/game/game'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { ObstacleField } from '../src/lib/game/obstacles'
import { fromExeY } from '../src/lib/game/terrain'
import type { BattleEvent } from '../src/lib/game/events'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

/** 19 GRENADE, kind 24: a ball of 64 (0x4322AE). */
const GRENADE = 19
const Z = 100

/**
 * A pig high over the flat ground where a grenade is put down — its centre 150
 * across and 600 of the exe's units up, so both of the grenade's sight lines
 * to it pass through the grenade's own ball, which lies over its place
 * (lib/game/lobFlight.ts, `lobCentre`) — and the lobs, whose blasts' sight
 * world asks the lobs themselves.
 */
function field(): { lobs: Lobs; heard: BattleEvent[] } {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    heard.push(event)
  }
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
    spawns: [{ x: 0, z: Z + 150, y: -fromExeY(600) + 80, body: { footOffset: 80 } }]
  })
  const pig = game.currentPig
  const query = terrain(() => 0)
  const obstacles = new ObstacleField([])
  let lobs: Lobs | null = null
  const sight = sightWorld(query, obstacles, [], () => {
    if (lobs === null) throw new Error('a blast before the lobs exist')
    return lobs.spheres()
  })
  const shared = {
    pigs: () => [pig],
    targets: [],
    present: () => true,
    training: false,
    query,
    pose: { boneToWorld: () => ({ x: 0, y: 0, z: Z }) },
    random: () => 0.5,
    sight
  }
  const mines = createMines({ ...shared, ...NO_SHELLS }, emit)
  lobs = createLobs({ ...shared, obstacles, mines }, emit)
  return { lobs, heard }
}

test('R1 a grenade in the world is a ball of 64 a blast\'s line can meet; a doused one is not', { tag: '@nodata' }, () => {
  const { lobs } = field()
  const shot = lobs.drop(GRENADE, { x: 0, y: 0, z: Z }, 0, 0, 0)
  if (shot === null) throw new Error('19 has a row')
  // exe: weapons/fire/blast-sight-rays.md § [obj+0x29] — a projectile of a
  // sphere kind is a ball (0x4322AE: radius 64), asked whatever its owner's
  // byte (0x40A19C, 0x40A231).
  expect(lobs.spheres()).toEqual([expect.objectContaining({ key: shot, radius: 64 })])
  // exe: lib/game/shellShove.ts's read — one the water doused is out of the
  // physics while it sinks (0x437D57..0x437D60), never a sweep's candidate
  // (0x406A3F).
  shot.doused = true
  expect(lobs.spheres()).toEqual([])
})

test('R1 a grenade never hides anything from its own blast', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  lobs.drop(GRENADE, { x: 0, y: 0, z: Z }, 0, 0, 0)
  for (let frame = 0; lobs.live() > 0; frame++) {
    if (frame > 400) throw new Error('the grenade never went off')
    lobs.update(FRAME_SECONDS)
  }
  // exe: 0x4A8985..0x4A899F — the grenade is deleted before its blast sweeps,
  // so its own ball, which lies across both lines, cuts neither, and the pig
  // is hurt.
  const damage = heard.reduce((sum, event) => (event.kind === 'damaged' ? sum + event.amount : sum), 0)
  expect(damage).toBeGreaterThan(0)
})

test('R1 two grenades going off in one frame never hide anything from each other\'s blast', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  // Two dropped together on the same spot: the same fuse, so both go off in
  // the same frame, and each one's ball lies across both of the other's lines.
  lobs.drop(GRENADE, { x: 0, y: 0, z: Z }, 0, 0, 0)
  lobs.drop(GRENADE, { x: 0, y: 0, z: Z }, 0, 0, 0)
  let frame = 0
  for (; lobs.live() === 2; frame++) {
    if (frame > 400) throw new Error('the grenades never went off')
    lobs.update(FRAME_SECONDS)
  }
  expect(lobs.live(), 'both went off in the same frame').toBe(0)
  // exe: the world step deletes each projectile in the pass that runs its
  // `Detonate` (0x4A8985..0x4A899F), and each blast sweeps at its own first
  // update, later in the walk (`effects/child-first-update.md`, 0x48A579): so
  // both grenades are gone before either blast asks its lines, and the pig is
  // hurt by both.
  expect(heard.filter((event) => event.kind === 'damaged')).toHaveLength(2)
})
