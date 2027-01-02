// A headless battle watched the way the screen watches it: the scene's own choice of
// view (`followSubject`) and its own rig, on a lens that draws nothing.

import * as THREE from 'three'

import type { Engine } from '../src/lib/game/engine'
import type { Game, Pig } from '../src/lib/game/game'
import type { Point } from '../src/lib/game/pose'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { stanceNow } from '../src/renderer/src/three/battle/drawn'
import { followSubject } from '../src/renderer/src/three/battle/subject'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import type { Soldier } from '../src/renderer/src/three/squad'
import { terrain } from './fixture'

export interface BattleLens {
  /** The picture `delta` after the last one; null puts the camera straight there. */
  picture: (delta: number | null) => void
  /** Which view the last picture was taken in. */
  view: () => string
  /** How far the lens stands from a point of the game's (Y-down). */
  off: (point: Point) => number
  /** Which way the lens looks over the ground, a heading. */
  facing: () => number
}

export const battleLens = ({ engine, game }: { engine: Engine; game: Game }): BattleLens => {
  const lens = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(lens, terrain(() => 0))
  const soldiers = new Map<Pig['id'], Soldier>()
  /** The soldier of a pig that has a body on the field, as the squad keeps them. */
  const soldierOf = (id: Pig['id']): Soldier | undefined => {
    const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === id)
    if (pig === undefined || pig.gone || game.waiting(pig)) return undefined
    const soldier = soldiers.get(id) ?? ({ pig, node: new THREE.Object3D() } as unknown as Soldier)
    soldiers.set(id, soldier)
    return soldier
  }
  const stance = stanceNow({ engine })
  const state = { now: engine.snapshot(), before: stance, after: stance, lastView: '', flight: null, opening: null }
  const core = {
    engine,
    game,
    state,
    chase,
    dropInArt: { riseOver: () => 0 },
    tween: { at: (_key: unknown, now: Point) => now },
    squad: { of: soldierOf }
  } as unknown as SceneCore
  return {
    picture(delta) {
      state.now = engine.snapshot()
      state.before = stanceNow({ engine })
      state.after = state.before
      const soldier = soldierOf(game.currentPig.id)
      for (const { pig, node } of soldiers.values()) node.position.y = pig.position.y
      if (soldier !== undefined) soldier.node.position.y = state.after.y
      if (delta === null) chase.reset()
      followSubject(core, soldier, delta ?? 0)
    },
    view: () => state.lastView,
    off: ({ x, y, z }) => lens.position.distanceTo(new THREE.Vector3(x, -y, -z)),
    facing() {
      const ahead = lens.getWorldDirection(new THREE.Vector3())
      return Math.atan2(ahead.x, -ahead.z)
    }
  }
}
