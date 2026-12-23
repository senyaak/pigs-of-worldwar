// PHASE 002 (domain) — THE WATER TAKES NO WEAPON OUT OF A HAND (#970): a pig that
// swims holds what it held, and one that sits in a mount standing on a water tile
// is not in the water at all. A whole headless engine on flat fixture ground, the
// keys pressed the way the input layer presses them; no installation.
//
// `[exe]`, the disasm repo: the routine that draws a weapon and puts it away is
// 0x469090 (`weapons/fire/weapon-in-hand-stamp.md`), and none of its nine callers
// stands on a water arm. The splash, 0x470190, only ends what the hands were
// doing: a draw is over at once with the weapon in the hand, and the weapon's own
// animation channel is cleared (`weapons/fire/may-act.md`, 0x4702B1..0x470313).

import { expect, test } from '@playwright/test'

import { ActionPress } from '../src/lib/game/battle/actionKey'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { kill } from '../src/lib/game/health'
import { ANIM } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import { SHORE, drawn, mount, scene, seat, swimming } from './waterScene'

test.describe('inside a mount that stands on water', () => {
  for (const { name, skill } of [
    { name: 'SHELTER', skill: SKILL.RIFLE },
    { name: 'AMLAUNCH', skill: SKILL.RIFLE },
    // …and one with a gun of its own, afloat.
    { name: 'AM_TANK', skill: SKILL.TANK_BAZOOKA }
  ]) {
    test(`WHEN a pig sits in a ${name} on a water tile THEN its weapon stays in its hand and it can shoot`, { tag: '@nodata' }, () => {
      // Off dry ground: a pig keeps the clip it goes in with.
      const one = scene(SHORE + 300, { objects: [mount(name)] })
      const { engine, pig } = one
      seat(one)
      one.take(skill)
      one.step(10)
      expect(pig.holding, 'in the hand').toBe(skill)
      // exe: objects/inside-update.md, 0x46D74F..0x46D761 — a pig in state 3 or 4
      // runs no ground update: it is not in the water, it does not swim, and
      // `[pig+0x384]` stands at 0 (weapons/fire/may-act.md, 0x467A88).
      expect(swimming(one), 'it does not swim').toBe(false)
      expect(one.worn().clip, 'nor wears the swim').not.toBe(ANIM.SWIM)
      expect(engine.battle.view().mayAct, 'it may act').toBe(true)
      one.press()
      expect(engine.battle.view().firing !== null || engine.battle.situation().charging, 'the press is answered').toBe(true)
      expect(pig.holding).toBe(skill)
    })
  }

  test('WHEN the turn ends THEN no pig in a mount on water is put into the swim', { tag: '@nodata' }, () => {
    const one = scene(SHORE + 300, { objects: [mount('AMLAUNCH')] })
    const { pig, game } = one
    seat(one)
    while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
    one.until(
      () => {
        // exe: 0x46D74F..0x46D761 — the splash is the ground update's.
        expect(one.worn().clip).not.toBe(ANIM.SWIM)
        return game.currentPig !== pig
      },
      'the other side has its turn'
    )
    one.step(20)
    expect(one.worn().clip, "through another's turn").not.toBe(ANIM.SWIM)
  })
})

test.describe('R1 in the water', () => {
  for (const { kind, skill } of [
    { kind: 'a gun', skill: SKILL.RIFLE },
    { kind: 'a melee weapon', skill: SKILL.BAYONET },
    { kind: 'a lob', skill: SKILL.GRENADE },
    { kind: 'a charge', skill: SKILL.TNT }
  ]) {
    test(`WHEN a pig holding ${kind} swims THEN it still holds it, and holds it when it climbs out`, { tag: '@nodata' }, () => {
      const one = scene(SHORE + 300, { facing: 'water' })
      const { engine, pig } = one
      one.take(skill)
      drawn(one)
      engine.battle.setIntent(1, 0, true)
      one.until(() => swimming(one), 'it walks into the water')
      one.step(25)
      engine.battle.setIntent(0, 0, false)
      one.step(2)
      // exe: 0x469090's callers, no water test.
      expect(pig.holding, 'in the water').toBe(skill)
      expect(one.worn()).toMatchObject({ clip: ANIM.SWIM, holding: skill })
      // exe: weapons/fire/may-act.md, 0x467A88 — and it cannot be used there.
      expect(engine.battle.view().mayAct).toBe(false)
      one.press()
      expect(engine.battle.view().firing).toBeNull()
      expect(engine.battle.situation().charging).toBe(false)
      engine.battle.setFiring(false, false)
      engine.battle.setIntent(-1, 0, false)
      one.until(() => !swimming(one), 'it backs out')
      one.step(5)
      engine.battle.setIntent(0, 0, false)
      one.step(5)
      expect(pig.holding, 'out of it').toBe(skill)
      expect(engine.battle.view().readying, 'with nothing to draw again').toBe(0)
      expect(engine.battle.view().mayAct).toBe(true)
    })
  }

  test('WHEN a pig aiming a gun goes into the water THEN its arms are the swim’s, and aim again when it is out', { tag: '@nodata' }, () => {
    const one = scene(SHORE + 300, { facing: 'water' })
    const { engine } = one
    one.take(SKILL.RIFLE)
    drawn(one)
    one.step()
    const aiming = weaponOf(SKILL.RIFLE).aimClip
    expect(one.worn().arms).toBe(aiming)
    engine.battle.setIntent(1, 0, true)
    one.until(() => swimming(one), 'it walks into the water')
    one.step(10)
    // exe: 0x47030A..0x470313 — the splash clears the weapon channel.
    expect(one.worn().arms).toBe(-1)
    engine.battle.setIntent(-1, 0, false)
    one.until(() => !swimming(one), 'it backs out')
    one.step(2)
    // exe: 0x46BE1B..0x46BE63 — and the step off the water puts the aim pose back.
    expect(one.worn().arms).toBe(aiming)
  })

  test('WHEN a pig goes into the water with its weapon half drawn THEN the draw is over at once and the weapon is in its hand', { tag: '@nodata' }, () => {
    const one = scene(SHORE + 30, { facing: 'water' })
    const { engine, pig } = one
    one.take(SKILL.RIFLE)
    expect(engine.battle.view().readying, 'being drawn').toBeGreaterThan(0)
    engine.battle.setIntent(1, 0, true)
    one.until(() => swimming(one), 'it walks into the water')
    // exe: 0x4702B1..0x4702E9 — a draw running is finished with the model in the hand.
    expect(engine.battle.view().readying).toBe(0)
    expect(pig.holding).toBe(SKILL.RIFLE)
  })

  test('WHEN the armed pig drowns THEN its weapon is out of its hand as the dying starts', { tag: '@nodata' }, () => {
    const one = scene(0)
    const { pig, bus } = one
    const heard: BattleEvent[] = []
    bus.on((event) => heard.push(event))
    one.step(5)
    one.take(SKILL.RIFLE)
    kill(pig, bus.emit)
    one.until(() => heard.some((event) => event.kind === 'dying' && event.pig === pig.id), 'the dying clip starts')
    // exe: 0x46F711 and 0x46F72D — the edge of state 6 to 7.
    expect(pig.holding).toBeNull()
    expect(one.worn()).toMatchObject({ clip: ANIM.DROWNING, holding: null })
  })

  test('WHEN ACTION is pressed in the water THEN the player puts the weapon away', { tag: '@nodata' }, () => {
    const one = scene(0)
    one.step(5)
    one.take(SKILL.RIFLE)
    expect(one.pig.holding).toBe(SKILL.RIFLE)
    one.engine.battle.action(ActionPress.DoorOrPutAway)
    one.step(2)
    // exe: 0x4936D1..0x49372B — ahead of the gate at 0x493739.
    expect(one.pig.holding).toBeNull()
  })
})
