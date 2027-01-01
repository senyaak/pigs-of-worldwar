// What the scene remembers from one frame to the next: the camera's own
// clocks, the last reading of the battle and the stances it is drawn between,
// and the scratch vectors the camera's sums run through.

import type { Engine } from '../../../../lib/game/engine'
import type { Stepped } from '../../../../lib/game/cameraSteps'
import type { MapFlight } from '../../../../lib/game/mapFlight'
import { SHIPPED_PATCHES } from '../../../../lib/game/patches'
import { newPlatesUp } from '../../../../lib/game/platesUp'
import type { BattleView, PlatesUp } from '../../../../lib/game/platesUp'
import type { BattleSnapshot } from '../../../../lib/game/snapshot'
import { stanceNow } from './drawn'
import type { Stance } from './drawn'
import type { OpeningView } from './openingView'
import * as THREE from 'three'

export interface SceneState {
  /** Scratch for the camera's position in GAME space: the root is turned half a
   * turn about x, so the world's y and z are the game's negated. */
  eyeInGame: THREE.Vector3
  /** Whether the patch that fades what hides the acting pig is on
   * (lib/game/patches.ts, `seeThrough.ts`). */
  seeThrough: boolean
  /** …and the map's own pair, so asking for the eye between frames cannot
   * disturb what the see-through test is holding. */
  mapEye: THREE.Vector3
  mapLook: THREE.Vector3
  /** Seconds the battle has been on screen. */
  time: number
  /** …and the plates' pair, for the same reason (`plates.ts`). */
  plateEye: THREE.Vector3
  plateLook: THREE.Vector3
  /** Which view the battle was last watched from: what the name plates go by
   * (lib/game/platesUp.ts), and how a spec tells the rig's views apart
   * (three/debug.ts, `view`). */
  lastView: BattleView
  /** Whether the name plates are up, and how far faded in. */
  plates: PlatesUp
  /**
   * The last reading of the battle, and the ONLY thing below draws from it
   * (lib/game/snapshot.ts).
   *
   * Held rather than asked for again: the dashboard asks for plates and numbers
   * between frames, and two readings of one frame would be two different
   * pictures.
   */
  now: BattleSnapshot
  /** Where the acting pig stood at the last two step boundaries — the two the
   * picture is drawn between (`drawn.ts`). */
  before: Stance
  after: Stance
  /** The last frame's own length, seconds — kept only so a spec can pair a
   * displacement with the time that produced it (three/debug.ts, `frame`). */
  lastFrame: number
  /** The flight over the map, the pause's and the pregame card's, while it has
   * the camera (`survey.ts`). */
  flight: Stepped<MapFlight> | null
  /** What the card's close did with the camera, until the first turn takes it
   * (`openingView.ts`). */
  opening: OpeningView | null
}

export const createSceneState = (engine: Engine): SceneState => {
  const stance = stanceNow({ engine })
  return {
    eyeInGame: new THREE.Vector3(),
    seeThrough: SHIPPED_PATCHES.seeThrough,
    mapEye: new THREE.Vector3(),
    mapLook: new THREE.Vector3(),
    plateEye: new THREE.Vector3(),
    plateLook: new THREE.Vector3(),
    time: 0,
    lastView: 'chase',
    plates: newPlatesUp(),
    now: engine.snapshot(),
    before: stance,
    after: stance,
    lastFrame: 0,
    flight: null,
    opening: null
  }
}
