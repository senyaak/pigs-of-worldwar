// PHASE 002 (domain) — A PIG DEAD IN THE MIDDLE OF SOMETHING AT THE TURN'S END (#1811):
// up and out over the top where the thing's middle is under the pig's and its top is the
// nearest face, and where it is over it, thrown down and back to the same spot, look after look, with no end. The exe's
// own defect, built as it is (docs/facts/exe-fixes.md): what is held here is three looks of
// it, and no run is endless.
//
// `[exe]`, the disasm repo: `turns/shove-out.md` § Dead in the middle, whose numbers
// `turns/shove-out.py` runs.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { FIXED, fromExeSpeed } from '../src/lib/game/ballistics'
import type { Bounciness } from '../src/lib/game/ballistics'
import { MAX_SLOTS } from '../src/lib/game/inventory'
import { PROPOINT_TYPE } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { CRATE, flings, put, scene, squeals, thing } from './shoveScene'
import type { Scene } from './shoveScene'

const Z = 3000
/** A thing whose middle has the acting pig's x and z. */
const over = (name: string, size: Point, more: Partial<MapObject> = {}): MapObject => ({ ...thing(CRATE, name, 0, size), z: Z, ...more })

/** The acting pig put on level ground dead in the middle of `body`, its side the computer's
 * and its kit full, and its turn ended. */
const deadIn = (body: MapObject, tileType = 0): Scene => {
  const one = scene({ objects: [body], tileType, computer: () => true })
  const { acting, friend, engine } = one
  acting.carrying.length = 0
  for (let skill = 100; acting.carrying.length < MAX_SLOTS; skill++) acting.carrying.push({ skill, amount: 1 })
  put(friend, 2000, 0, Z)
  engine.battle.warp(0, Z, 0)
  one.step(1)
  one.endTurn()
  return one
}

/** What one look of 0x47D800 found, and the hop it made of it. */
interface Look {
  at: Point
  pair: Bounciness
  /** The highest its feet came over the ground. */
  peak: number
}

const fixed = ({ friction, restitution }: Bounciness): [number, number] => [Math.round(friction * FIXED), Math.round(restitution * FIXED)]

/** The next look and its hop, run till the pig is down. */
const look = (one: Scene): Look => {
  const { acting, engine } = one
  let pair = engine.battle.view().loco.bounciness
  one.until('the next look', () => {
    const { loco } = engine.battle.view()
    if (loco.airborne === null) pair = loco.bounciness
    return loco.airborne !== null
  })
  const hops = flings(one.heard, acting)
  let peak = 0
  one.until('it is down', () => {
    peak = Math.max(peak, -acting.position.y)
    return !engine.battle.aloft(acting)
  })
  return { at: hops[hops.length - 1].at, pair, peak }
}

test.describe('R2 #1811: its middle under the thing’s, on level, dry, free ground', () => {
  const DRUM = over('DRUM', { x: 256, y: 384, z: 256 })
  const SHELTER = over('SHELTER', { x: 832, y: 384, z: 640 })
  const TALL = over('CRATE4', { x: 256, y: 384, z: 256 })
  const POINT = over('PROPOINT', { x: 192, y: 384, z: 192 }, { type: PROPOINT_TYPE, contents: { weapon: null, amount: 1 } })
  /** The drum's table: 8.9 at the third step. A SHELTER's underside is met on the way up,
   * and takes of it. */
  const BODIES: [string, MapObject, number | null][] = [
    ['a drum', DRUM, 8.9],
    ['a tall prop', TALL, 8.9],
    ['a SHELTER', SHELTER, null],
    ['a promotion point, a computer’s pig with a full kit', POINT, 8.9]
  ]

  for (const [name, body, peak] of BODIES) {
    test(`${name}: thrown straight down and back to the same spot, look after look, and the turn does not end`, { tag: '@nodata' }, () => {
      const one = deadIn(body)
      const { game, acting, heard } = one
      const { health } = acting
      const looks = [look(one), look(one), look(one)]
      const hops = flings(heard, acting)
      expect(hops).toHaveLength(3)
      for (const hop of hops) {
        // exe: 0x47DDA7, 0x47DDBC — 32 a frame along the line from its middle to the pig's,
        // which is plumb: the pitch 0xC00.
        expect(hop.vy).toBeCloseTo(fromExeSpeed(32), 6)
        expect(hop.vx).toBeCloseTo(0, 6)
        expect(hop.vz).toBeCloseTo(0, 6)
      }
      for (const { at, pair } of looks) {
        // exe: 0x4711D8, 0x4715A0 — the ground stops it under 25 a frame and puts it back
        // where it stood.
        expect(at.x).toBeCloseTo(0, 9)
        expect(at.y).toBeCloseTo(0, 9)
        expect(at.z).toBeCloseTo(Z, 9)
        // exe: 0x4715C7..0x4715F5, 0x46FF4C..0x46FF8A — and with the pair it had.
        expect(fixed(pair)).toEqual([0x400, 0xa66])
      }
      expect(looks[2].at.y).toBeCloseTo(looks[1].at.y, 9)
      expect(looks[2].pair).toEqual(looks[1].pair)
      // exe: `turns/shove-out.md` § Dead in the middle — the first step moves a pig still
      // standing, so the ground sends it back with no kick (0x46D1C6..0x46D1EE, 0x4712E0).
      for (const { peak: got } of looks) {
        if (peak === null) expect(got).toBeLessThan(9)
        else expect(got).toBeCloseTo(peak, 1)
      }
      // A squeal at each (0x47DDE3), no health lost, and nobody else's turn
      // (0x495329..0x49533D).
      expect(squeals(heard)).toHaveLength(3)
      expect(acting.health).toBe(health)
      expect(game.currentPig).toBe(acting)
    })
  }
})

test.describe('R1 #1811: its middle over the thing’s', () => {
  // exe: `turns/shove-out.md` § Dead in the middle, "Up": out of a deck after one hop; a
  // block taller than its lift, 128 (0x479A57..0x479AAB), may take it two.
  for (const [name, y, most] of [
    ['a deck 128 high', 128, 1],
    ['a block 300 high', 300, 2]
  ] as const) {
    test(`${name}: up, on top of it, and the turn ends`, { tag: '@nodata' }, () => {
      const one = deadIn(over('CRATE4', { x: 512, y, z: 512 }))
      const { game, engine, acting, heard } = one
      one.until('the next turn', () => game.currentPig !== acting)
      const hops = flings(heard, acting)
      expect(hops.length).toBeGreaterThanOrEqual(1)
      expect(hops.length).toBeLessThanOrEqual(most)
      // exe: 0x47DDA7, 0x47DDBC — plumb, the pitch 0x400.
      expect(hops[0].vy).toBeCloseTo(-fromExeSpeed(32), 6)
      expect(hops[0].vx).toBeCloseTo(0, 6)
      expect(hops[0].vz).toBeCloseTo(0, 6)
      // The remake puts it on the top itself (lib/game/liftClear.ts).
      expect(-acting.position.y).toBeCloseTo(y, 6)
      expect(acting.position.x).toBeCloseTo(0, 6)
      expect(acting.position.z).toBeCloseTo(Z, 6)
      expect(engine.battle.aloft(acting)).toBe(false)
    })
  }
})
