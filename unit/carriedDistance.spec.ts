// #1841: THE VIEWS THAT STAND TWICE AS FAR OFF while the acting pig is in a building or
// a vehicle, beside the weapon-in-hand view (unit/doorDistance.spec.ts): whole headless
// battles watched through the scene's own rig (unit/battleLens.ts).
//
// `[exe]` the distance spring 0x4A0960 counts the mode's row twice for an acting pig
// with a carrier, in every mode but 9 (0x4A0991..0x4A09C9; lib/game/rowDistance.ts,
// docs/facts/camera.md). Each case is met on foot too, at the row's own distance.

import { expect, test } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { JET_AHEAD } from '../src/lib/game/jetCamera'
import { createLocomotion } from '../src/lib/game/locomotion'
import type { Point } from '../src/lib/game/pose'
import { ShotLook } from '../src/lib/game/shotCamera'
import { SKILL } from '../src/lib/game/skills'
import { battleLens } from './battleLens'
import type { BattleLens } from './battleLens'
import { terrain } from './fixture'
import { draw, letGo, mountAhead, press, shotBattle } from './shotBattle'
import type { ShotBattle, ShotBattleSetup } from './shotBattle'

/** exe: the mode table 0x4D9528, column 0 — rows 0, 0x0A and 0x10. Mode 0x12's 1700 is its handler's own (0x4A4827), without what the exe takes off it near the ground (docs/facts/camera.md). */
const CHASE_ROW = 3072
const JET_ROW = 5000
const PRESS_ROW = 1500
const THROW_ROW = 1700

interface Watched extends ShotBattle {
  lens: BattleLens
  /** Steps, each with its picture. */
  watch: (count?: number) => void
}

/** A battle with its lens, the shooter sitting in the `mount` in front of it, or on
 * foot in front of nothing. */
const watched = (mount: string | null, setup: ShotBattleSetup = {}): Watched => {
  const objects = [...(setup.objects ?? []), ...(mount === null ? [] : [mountAhead(mount, 0)])]
  const one = shotBattle({ ...setup, objects })
  const { engine, shooter } = one
  if (mount !== null) {
    const { x, z } = shooter.position
    engine.indoors.seat(shooter, engine.indoors.all()[0], createLocomotion(terrain(() => 0), x, z, shooter.heading))
  }
  const lens = battleLens(one)
  lens.picture(null)
  return {
    ...one,
    lens,
    watch(count = 1) {
      for (let at = 0; at < count; at++) {
        one.step()
        lens.picture(STEP_SECONDS)
      }
    }
  }
}

/** `out` along `heading` from `at`, and `up` over it. */
const past = (at: Point, heading: number, out: number, up: number): Point => ({
  x: at.x + Math.sin(heading) * out,
  y: at.y - up,
  z: at.z + Math.cos(heading) * out
})

for (const [mount, skill, rows] of [
  [null, 19, 1],
  ['TANK', SKILL.TANK_BAZOOKA, 2],
  ['BIG_GUN', SKILL.LONG_RANGE_SHELL, 2]
] as const) {
  test(`R1 the throw view on a pig ${mount === null ? 'on foot' : `in a ${mount}`}: ${rows} of its row`, { tag: '@nodata' }, () => {
    const one = watched(mount)
    draw(one, skill, mount === null)
    one.engine.battle.setSighting(true)
    one.watch(200)
    expect(one.lens.view()).toBe('throw')
    const { loco } = one.now()
    // exe: 0x4A46E4, 0x4A4740 — it looks 200 ahead of the pig and 400 over it, here
    // over the rig's own 150; 0x4A484D — the row's distance from there.
    expect(one.lens.off(past(loco, loco.heading, 200, 550))).toBeCloseTo(rows * THROW_ROW, 0)
  })
}

/** A crate that comes down as the turn begins that is this many handovers off. */
const counted = (handover: number): MapObject => {
  const fields = new Int16Array(31)
  fields.set([4000, 24, 4000, 5])
  fields.set([6, 6, 6], 8)
  fields[12] = handover
  fields[7] = 67
  fields[14] = 19
  fields[15] = 0x300
  fields[16] = 20
  return objectFromFields('CRATE1', fields)
}

for (const [mount, rows] of [
  [null, 1],
  ['PILLBOX', 2]
] as const) {
  test(`R2 a crate coming down as the turn of a pig ${mount === null ? 'on foot' : `in a ${mount}`} begins: ${rows} of its row`, { tag: '@nodata' }, () => {
    const one = watched(mount, { objects: [counted(2)] })
    const { game, engine } = one
    while (game.handovers < 2) {
      game.cutTurnStart()
      game.hurryTurn(STEP_SECONDS / 2)
      one.step()
      engine.battle.cutTurnBeat()
    }
    expect(game.currentPig).toBe(one.shooter)
    one.lens.picture(null)
    let least = Infinity
    let most = 0
    one.until('the crate down', () => {
      const { aftermath } = one.now()
      if (aftermath === null) return true
      one.lens.picture(STEP_SECONDS)
      expect(one.lens.view()).toBe('ride')
      least = Math.min(least, one.lens.off(aftermath.at))
      most = Math.max(most, one.lens.off(aftermath.at))
      return false
    })
    // exe: 0x4A111C — mode 0's row from the crate, whatever the acting pig is doing
    // elsewhere; the view trails the crate down.
    expect(least).toBeGreaterThan(rows * CHASE_ROW * 0.95)
    expect(most).toBeLessThan(rows * CHASE_ROW * 1.15)
  })
}

for (const [mount, rows] of [
  [null, 1],
  ['BIG_GUN', 2]
] as const) {
  test(`R2 the mine the ground refused a MINE SHELL, its pig ${mount === null ? 'on foot' : `in the ${mount}`}: ${rows} of its row`, { tag: '@nodata' }, () => {
    const one = watched(mount)
    letGo(one, SKILL.MINE_SHELL, 0x200)
    const lands = (): boolean => one.now().shot?.look === ShotLook.Turn && one.engine.grenades.live() === 0
    one.until('the mines down', lands)
    const [lying] = one.engine.mines.laid()
    // exe: weapons/mines/plant-pass.md — a pig inside 512 refuses it (0x436fd0)
    one.others[0].position = { x: lying.x + 300, y: 0, z: lying.z }
    one.engine.mines.bedAll()
    let off = 0
    one.until('it gone off', () => {
      const { shot } = one.now()
      if (shot === null) return true
      one.lens.picture(STEP_SECONDS)
      if (shot.look !== ShotLook.Jet) return false
      expect(one.lens.view()).toBe('rideJet')
      off = one.lens.off(past(shot.at, shot.heading, JET_AHEAD, 0))
      return false
    })
    // exe: 0x4A4565 — mode 0x0A's row from 1024 ahead of the mine
    expect(off / JET_ROW).toBeCloseTo(rows, 1)
  })
}

for (const door of [false, true]) {
  test(`R2 the charge the clock ran out over, its pig ${door ? 'climbing into a PILLBOX' : 'on foot'}: ${door ? 2 : 1} of its row`, { tag: '@nodata' }, () => {
    const one = watched(null, { objects: [mountAhead('PILLBOX', 0)] })
    const { engine, game, shooter } = one
    press(one, SKILL.TNT)
    one.until('the charge laid and the pig handed back', () => one.now().lobs.length === 1 && shooter.holding === null && !engine.battle.situation().locked)
    if (door) {
      engine.battle.action(ActionPress.DoorOrPutAway)
      one.watch()
      expect(engine.anim.animating(shooter), 'on the climb').toBe(true)
    }
    game.hurryTurn(STEP_SECONDS / 2)
    let far = 0
    one.watch()
    const through = (): boolean => !door || engine.anim.animating(shooter)
    for (let at = 0; at < 24 && through(); at++) {
      expect(engine.indoors.inside(shooter), 'not in yet').toBeNull()
      expect(one.lens.view()).toBe('press')
      const { charge } = one.now()
      if (charge === null) throw new Error('the camera is on no charge')
      far = one.lens.off(charge.at)
      one.watch()
    }
    // exe: 0x4A3949 — mode 0x10's row from the charge, and the climb's first frame
    // has the carrier (0x46A2BB)
    if (door) expect(far).toBeGreaterThan(1.6 * PRESS_ROW)
    else expect(far).toBeLessThan(1.2 * PRESS_ROW)
  })
}
