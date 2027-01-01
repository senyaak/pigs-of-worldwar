// PHASE 002 (domain) — A PIG NOT ON TURN THAT DROWNS has no camera and holds no turn
// (#1270). A whole headless battle with a pond in it; no installation.
//
// Outside camera mode 2 (#1503) only the turn-end pass sends the camera to a corpse
// (0x497791..0x4977A7), and a corpse in the water marks itself (0x46F60D), so no
// pass finds it:
// `damage/dying-body.md` § The camera on a dying pig.

import { test, expect } from '@playwright/test'

import { DeathKind } from '../src/lib/game/corpses'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import { noShoreDeath } from '../src/lib/game/noShore'
import { POND, field } from './sargeField'
import type { Field } from './sargeField'

/** ABLE's turn being played, and `pig` in the pond on its last 128th. */
const drown = (on: Field, pig: Pig): void => {
  pig.health = 1 / 128
  pig.position = { ...POND }
  on.heard.length = 0
  on.until('the water taking it', () => isDead(pig))
}

const kinds = (on: Field, kind: BattleEvent['kind']): number => on.heard.filter((event) => event.kind === kind).length

/** The turn is ABLE's to play, and nothing has the camera but its own chase. */
const played = (on: Field, when: string): void => {
  const [able] = on.ours
  const view = on.engine.battle.view()
  expect(on.game.currentPig, when).toBe(able)
  expect(view.aftermath, `${when}: no spot is watched`).toBeNull()
  expect(view.visited, `${when}: nor the pig`).toBeNull()
  expect(on.engine.battle.situation().locked, `${when}: the controls are ABLE's`).toBe(false)
}

/** Step until `pig` is off the map, ABLE walking all the while and the clock
 * running: every step of it is the turn being played. */
const playThrough = (on: Field, pig: Pig): number => {
  const [able] = on.ours
  on.engine.battle.setIntent(1, 0, true)
  let steps = 0
  while (!pig.gone) {
    const clock = on.game.timeLeft
    const from = { ...able.position }
    on.engine.update(STEP_SECONDS)
    steps++
    played(on, `step ${steps}`)
    // exe: damage/dying-body.md, 0x48FECD — no mode 13..16, and the hold down.
    expect(clock - on.game.timeLeft, `step ${steps}: the clock`).toBeCloseTo(STEP_SECONDS, 6)
    // The walk's own first steps turn the clip over.
    if (steps > 5) {
      expect(Math.hypot(able.position.x - from.x, able.position.z - from.z), `step ${steps}: the walk`).toBeGreaterThan(0)
    }
    expect(steps, 'the body goes').toBeLessThan(400)
  }
  return steps
}

for (const side of ['a foe', 'a mate'] as const) {
  test(`#1270 R1 WHEN ${side} drowns in the middle of a turn THEN the camera stays and the turn goes on`, { tag: '@nodata' }, () => {
    const on = field(1, 1, { pond: true })
    const pig = side === 'a foe' ? on.theirs[1] : on.ours[1]
    drown(on, pig)
    // exe: damage/dying-body.md, 0x46F60D, 0x46F732 — it dies on with no pass.
    expect(playThrough(on, pig), 'its clip played out').toBeGreaterThan(5)
    expect(on.heard.find((event) => event.kind === 'dying')).toMatchObject({ pig: pig.id, wet: true })
    expect(on.heard.find((event) => event.kind === 'remains')).toMatchObject({ pig: pig.id, death: DeathKind.Water })
    // …and its bang leaves the turn as it was.
    for (let step = 0; step < 25; step++) {
      on.engine.update(STEP_SECONDS)
      played(on, `${step} steps after the bang`)
    }
    expect(kinds(on, 'cameraReset'), 'no camera to give back').toBe(0)
  })
}

test('#1270 R1 WHEN it drowns for want of a shore THEN the camera stays and the turn goes on', { tag: '@nodata' }, () => {
  const on = field(1, 1, { pond: true })
  const [, dog] = on.theirs
  dog.position = { ...POND }
  on.heard.length = 0
  // exe: damage/remains.md, 0x4731F5 — the dispatcher at once, and its tail sets a
  // camera in mode 2 alone (weapons/fire/shockwave-camera.md, 0x468AD4).
  on.bus.emit(noShoreDeath(on.engine.query, dog))
  expect(dog.gone).toBe(true)
  for (let step = 0; step < 25; step++) {
    on.engine.update(STEP_SECONDS)
    played(on, `${step} steps after`)
  }
})

test('#1270 R1 WHEN the turn ends while it drowns THEN the end waits for the body, the camera not going to it', { tag: '@nodata' }, () => {
  const on = field(1, 1, { pond: true })
  const [, dog] = on.theirs
  drown(on, dog)
  on.until('its clip on', () => kinds(on, 'dying') > 0)
  on.game.hurryTurn(STEP_SECONDS / 2)
  on.until('the other side on turn', () => {
    const view = on.engine.battle.view()
    expect(view.aftermath, 'no spot is watched').toBeNull()
    expect(view.visited?.pig, 'nor the pig').not.toBe(dog.id)
    const over = on.game.currentPlayer === on.game.players[1]
    // exe: turns/pass-state-7.md, 0x46FA64 — state 7 raises the wait's flag.
    if (!dog.gone) expect(over, 'handed on before the body is gone').toBe(false)
    return over
  })
  expect(dog.gone).toBe(true)
  // …and the pass, which never finds it, passes it over (0x497709).
  expect(on.game.currentPig).not.toBe(dog)
})

test('UNCHANGED: the acting pig drowned has the camera, and its turn ends', { tag: '@nodata' }, () => {
  // Its own end's camera is #1614's.
  const on = field(1, 1, { pond: true })
  const [able] = on.ours
  able.health = 1 / 128
  on.engine.battle.warp(POND.x, POND.z, 0)
  on.until('its clip on', () => kinds(on, 'dying') > 0)
  expect(on.engine.battle.view().aftermath?.on).toBe(`pig:${able.id}`)
  on.until('the other side on turn', () => on.game.currentPlayer === on.game.players[1])
  expect(able.gone).toBe(true)
})

test('UNCHANGED: the acting pig dead for want of a shore has its beat, and its turn ends', { tag: '@nodata' }, () => {
  const on = field(1, 1, { pond: true })
  const [able] = on.ours
  able.position = { ...POND }
  on.bus.emit(noShoreDeath(on.engine.query, able))
  expect(able.gone).toBe(true)
  expect(on.engine.battle.view().aftermath, 'the spot is watched').toMatchObject({ at: { x: POND.x, z: POND.z } })
  // exe: damage/remains.md, 0x4731FA..0x47320F — the turn handed on.
  on.until('the other side on turn', () => on.game.currentPlayer === on.game.players[1])
})
