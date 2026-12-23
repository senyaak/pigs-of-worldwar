// PHASE 002 (domain) — A PIG IN A MOUNT THAT STANDS ON WATER IS DRY THROUGH EVERY
// BEAT (#970): at the end of its turn, at the start of the next one, and in the
// settle beat. A whole headless engine on flat fixture ground, with what follows
// the engine's word on the water, the splash and the camera; no installation.
//
// `[exe]`, the disasm repo's `objects/inside-update.md`: a pig in state 3 or 4
// leaves its update before the ground's (0x46D74F..0x46D761), whose water arm is
// the one that splashes (`water/splash.md`, 0x470190).

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import type { MapObject } from '../src/lib/formats/pog'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { ANIM, createLocomotion } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { BATTLE_SOUNDS, createBattleSounds } from '../src/renderer/src/audio/battle'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { earsThat } from './listening'
import { SHORE, mount, scene, seat, swimming } from './waterScene'
import type { Scene } from './waterScene'

/** One step, and the pig is dry after it: the engine's word, the clip, the splash
 * cue, and the camera, which takes a swimmer's sink back off the height it frames
 * (three/chase.ts, `framedY`). */
const watcher = (one: Scene): (() => void) => {
  const heard: string[] = []
  const sounds = createBattleSounds(earsThat((ask) => void heard.push(ask.sound)))
  const lens = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(lens, one.engine.query)
  const look = (): number => {
    const { loco } = one.engine.battle.view()
    sounds.follow(loco, loco.swimming)
    // One heading for all of it, so the height it frames is its only mover: how far
    // up or down it has to look at the pig.
    chase.follow({ ...loco, heading: 0 }, loco.y, 0, null, 'blade')
    return lens.getWorldDirection(new THREE.Vector3()).y
  }
  const stood = look()
  return () => {
    one.step()
    if (one.game.currentPig !== one.pig) return
    // exe: objects/inside-update.md, 0x46D74F..0x46D761.
    expect.soft(look(), 'the camera frames it at one height').toBeCloseTo(stood, 3)
    expect.soft(heard, 'no splash').not.toContain(BATTLE_SOUNDS.splash.sound)
    expect(swimming(one), 'it does not swim').toBe(false)
    expect(one.worn().clip).not.toBe(ANIM.SWIM)
  }
}

const runOut = ({ game }: Scene): void => {
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
}
const during = (watch: () => void, done: () => boolean, what: string): void => {
  for (let k = 0; !done(); k++) {
    if (k > 60 / STEP_SECONDS) throw new Error(`not in a minute: ${what}`)
    watch()
  }
}

test('WHEN its turn ends THEN it is dry to the last step of it', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 300, { objects: [mount('AMLAUNCH')] })
  seat(one)
  const watch = watcher(one)
  runOut(one)
  during(watch, () => one.game.currentPig !== one.pig, 'its turn is over')
})

test('WHEN its turn comes round THEN it is dry under the card and after the press', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 300, { objects: [mount('AMLAUNCH')] })
  const { game, pig } = one
  seat(one)
  const watch = watcher(one)
  runOut(one)
  one.until(() => game.currentPig !== pig, 'its turn is over')
  game.cutTurnStart()
  one.step()
  runOut(one)
  during(watch, () => game.currentPig === pig, 'its turn comes round')
  // Under the START OF TURN card…
  expect(game.starting).toBe(true)
  for (let k = 0; k < 5; k++) watch()
  // …and after the press.
  game.cutTurnStart()
  for (let k = 0; k < 20; k++) watch()
})

test('WHEN a settle beat runs and hands it back THEN it is dry through the beat and after it', { tag: '@nodata' }, () => {
  // A launch by the shore, whose door is on the dry side of it.
  const launch: MapObject = { ...mount('AMLAUNCH'), x: 600 }
  const one = scene(SHORE + 300, { objects: [launch], mates: 1 })
  const { engine, game, pig } = one
  seat(one)
  const mate = game.players[0].pigs[1]
  engine.indoors.goIn(mate, engine.indoors.all()[0], createLocomotion(engine.query, mate.position.x, mate.position.z, 0))
  one.step(2)
  const watch = watcher(one)
  one.take(SKILL.EJECT_PIG)
  one.step(10)
  one.press()
  engine.battle.setFiring(false, false)
  during(watch, () => engine.indoors.inside(mate) === null && !engine.battle.climbingIn(mate) && mate.position.x > SHORE, 'the mate is out')
  // exe: turns/run-away-modes.md § The door button, 0x47CA79..0x47CAA0 — a pig put
  // out of a vehicle on dry ground opens the settle beat, whichever pig it is.
  during(watch, () => engine.battle.situation().locked, 'the beat is on')
  during(watch, () => !engine.battle.situation().locked, 'the turn is handed back')
  expect(game.currentPig).toBe(pig)
  for (let k = 0; k < 20; k++) watch()
})
