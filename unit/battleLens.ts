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
  const stance = stanceNow({ engine })
  const state = { now: engine.snapshot(), before: stance, after: stance, lastView: '', flight: null, opening: null }
  const core = {
    engine,
    state,
    chase,
    dropInArt: { riseOver: () => 0 },
    tween: { at: (_key: unknown, now: Point) => now },
    squad: { of: (id: Pig['id']) => soldiers.get(id) }
  } as unknown as SceneCore
  return {
    picture(delta) {
      state.now = engine.snapshot()
      state.before = stanceNow({ engine })
      state.after = state.before
      const acting = game.currentPig
      const soldier = soldiers.get(acting.id) ?? ({ pig: acting, node: new THREE.Object3D() } as unknown as Soldier)
      soldiers.set(acting.id, soldier)
      soldier.node.position.y = state.after.y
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
