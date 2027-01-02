// PHASE 002 (domain) — THE AIM POSE AFTER THE WATER (#970): the splash takes it
// off the arms, and only some ways out put it back. A whole headless engine on
// flat fixture ground, a low deck standing in the water; no installation.
//
// `[exe]`, the disasm repo's `weapons/fire/may-act.md`: a step off the water, or a
// lift-off, puts the pose back when its new point is dry (0x46BE63, 0x46BFCF). A
// climb whose point is still water does not, and from then on the pig is out of
// the water: neither arm is reached again, and the arms stay down until something
// else that sets the pose does.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { answerPlain } from '../src/lib/game/landing'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import { SHORE, drawn, mount, scene, swimming } from './waterScene'
import type { Scene } from './waterScene'

/** The rifle's aim clip, over the arms while it is held up. */
const AIMING = weaponOf(SKILL.RIFLE).aimClip
/** Where the deck starts, a step of it under the sheet, and where that step ends;
 * the deck ends at the shore. */
const DECK = 0
const STEP = 256
/** A slab of the deck from `from` to `to`, its top at elevation `top`. Lying along
 * the map's axes (lib/formats/pog.ts: a stored yaw is a quarter turn off). */
const slab = (id: number, from: number, to: number, top: number): MapObject =>
  ({
    ...mount('BRIDGE_C'),
    id,
    x: (from + to) / 2,
    y: top - 50,
    yaw: -Math.PI / 2,
    box: { x: to - from, y: 100, z: 2048 }
  }) as unknown as MapObject
/** A deck a swimmer climbs onto in two steps, the water still under it. */
const deck = (): MapObject[] => [slab(1, DECK, STEP, -40), slab(2, STEP, SHORE, 20)]

/** A pig that swam to the deck with `skill` in its hand, and stands on it. */
const climbed = (skill: Parameters<Scene['take']>[0] = SKILL.RIFLE): Scene => {
  const one = scene(DECK - 200, { objects: deck() })
  const { engine } = one
  one.take(skill)
  one.step(5)
  expect(swimming(one), 'it starts in the water').toBe(true)
  engine.battle.setIntent(1, 0, true)
  one.until(() => engine.battle.view().loco.x > STEP + 100, 'it climbs onto the deck')
  engine.battle.setIntent(0, 0, false)
  one.step(5)
  expect(swimming(one), 'out of the water').toBe(false)
  expect(engine.battle.view().mayAct, 'it may act').toBe(true)
  const { x, z, airborne } = engine.battle.view().loco
  expect(airborne).toBeNull()
  expect(engine.query.isWater(x, z), 'over the water still').toBe(true)
  // exe: weapons/fire/may-act.md, 0x46BE6D..0x46BFCF — only a dry new point has the pose.
  expect(one.worn(), 'the arms are down').toMatchObject({ arms: -1, holding: skill })
  return one
}

test('WHEN it climbs onto an object with the water still under it THEN the arms stay down, on dry ground after it too', { tag: '@nodata' }, () => {
  const one = climbed()
  const { engine } = one
  engine.battle.setIntent(1, 0, true)
  one.until(() => !engine.query.isWater(engine.battle.view().loco.x, engine.battle.view().loco.z), 'it walks to dry ground')
  one.step(10)
  engine.battle.setIntent(0, 0, false)
  one.step(10)
  // exe: 0x46BC61..0x46BC6E → 0x46BFD9 — a step that starts out of the water is
  // on neither arm.
  expect(one.worn()).toMatchObject({ arms: -1, holding: SKILL.RIFLE })
})

test('WHEN its aim is moved THEN the arms come up', { tag: '@nodata' }, () => {
  const one = climbed()
  one.engine.battle.setAim(1)
  one.step(2)
  one.engine.battle.setAim(0)
  one.step(2)
  // exe: 0x492D30, 0x492DCA — the aim keys' change poses the weapon (0x46A8FC..0x46A91E).
  expect(one.worn().arms).toBe(AIMING)
})

test('WHEN another weapon is drawn THEN the arms come up with it', { tag: '@nodata' }, () => {
  const one = climbed()
  one.take(SKILL.BAZOOKA)
  drawn(one)
  one.step(2)
  // exe: 0x46E7EE — the draw's end poses the weapon.
  expect(one.worn().arms).toBe(weaponOf(SKILL.BAZOOKA).aimClip)
})

test('WHEN it only jumps THEN the arms stay down', { tag: '@nodata' }, () => {
  const one = climbed()
  const { engine } = one
  engine.battle.jump()
  one.until(() => engine.battle.view().loco.airborne !== null, 'it jumps')
  one.until(() => engine.battle.view().loco.airborne === null, 'it lands')
  one.until(() => engine.battle.view().mayAct, 'it is up')
  one.step(2)
  // exe: 0x46E9B2..0x46EA16 — a plain jump's landing poses nothing.
  expect(one.worn().arms).toBe(-1)
})

test('WHEN it gets up from a flight THEN the arms come up', { tag: '@nodata' }, () => {
  const one = climbed()
  const { engine, pig } = one
  engine.battle.fling(pig, { vx: 1500, vy: -900, vz: 0 })
  one.until(() => engine.battle.view().loco.airborne === null, 'it comes down')
  expect(swimming(one), 'on dry ground').toBe(false)
  expect(one.worn().arms, 'not before it is up').toBe(-1)
  one.until(() => engine.battle.view().mayAct, 'it is up')
  one.step(2)
  // exe: 0x46ECA2 — the end of the get-up after a flight.
  expect(one.worn().arms).toBe(AIMING)
})

test('WHEN it is sent off a pig pressed into it and gets up THEN the arms come up', { tag: '@nodata' }, () => {
  const one = climbed()
  const { bus, engine, game, pig } = one
  const [enemy] = game.players[1].pigs
  // Beside it along the deck: the hop takes each about 150 away from the other, and
  // neither may come off the slab, or the enemy wades ashore through this pig.
  enemy.position = { x: pig.position.x, y: pig.position.y, z: pig.position.z - 60 }
  answerPlain(enemy, { flying: false, speed: 10, onObject: false, surface: 0 }, bus.emit)
  one.step()
  expect(engine.battle.situation().locked, 'the settle beat').toBe(true)
  one.until(() => !engine.battle.situation().locked, 'the turn is handed back')
  expect(game.currentPig, 'the same pig has the turn').toBe(pig)
  one.step(2)
  expect(swimming(one), 'never in the water').toBe(false)
  // exe: 0x46ECA2 — the pig's update runs in every mode (0x4A8982).
  expect(one.worn().arms).toBe(AIMING)
})

test('WHEN it stabs THEN the arms come up as the swing ends', { tag: '@nodata' }, () => {
  const one = climbed(SKILL.BAYONET)
  one.press()
  // exe: 0x46E757 — an attack's clip that ends with the weapon still in the hand.
  one.until(() => one.worn().arms === weaponOf(SKILL.BAYONET).aimClip, 'the arms are up')
})

for (const { name, skill, up } of [
  // exe: weapons/fire/burst.md § 8, 0x479CBD — the sights climb after each round.
  { name: 'the RIFLE BURST THEN the arms come up', skill: SKILL.RIFLE_BURST, up: true },
  // exe: 0x4D7550, record 7's attack clip, is −1 — a shot plays nothing, and nothing
  // at its end poses the weapon.
  { name: 'the RIFLE THEN the arms stay down', skill: SKILL.RIFLE, up: false }
])
  test(`WHEN it fires ${name}`, { tag: '@nodata' }, () => {
    const one = climbed(skill)
    let fired = false
    one.bus.on((event) => {
      if (event.kind === 'fired') fired = true
    })
    one.press()
    one.until(() => fired, 'the shot is away')
    one.step(3)
    expect(one.worn().arms).toBe(up ? weaponOf(skill).aimClip : -1)
  })

test('WHEN its next turn starts THEN a weapon in its hand is held up', { tag: '@nodata' }, () => {
  const one = climbed()
  const { engine, pig } = one
  // The turn's start (`Game::NextTurn`, 0x48F5DE → 0x4944F0) puts the weapon away,
  // so nothing of the last turn's arms is left in it.
  engine.battle.focus(pig)
  one.step(2)
  expect(one.worn().arms).toBe(AIMING)
})
