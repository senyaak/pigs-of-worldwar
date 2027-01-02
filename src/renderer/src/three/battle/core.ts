// The scene's CORE: everything the battle scene built, handed whole to each
// of its parts in this folder. `three/battle.ts` builds it, in the order the
// pieces need each other.

import type { DetailDistances } from '../../../../lib/game/detailLevel'
import type { Engine } from '../../../../lib/game/engine'
import type { Game } from '../../../../lib/game/game'
import type { Obstacle } from '../../../../lib/game/obstacles'
import type { TerrainQuery } from '../../../../lib/game/terrain'
import type { SceneSound } from '../../contracts/sound'
import type { BattleAssets } from '../battle'
import type { Chase } from '../chase'
import type { DecoyArt } from '../decoyArt'
import type { MountArt } from '../mountArt'
import type { AirshipArt } from '../airshipArt'
import type { AnimalArt } from '../animalArt'
import type { DropInArt } from '../dropIn'
import type { EffectArt } from '../effects'
import type { Faces } from '../faces'
import type { GrenadeArt } from '../grenades'
import type { BulletArt } from '../shots'
import type { DropletFlameArt } from '../dropletFlames'
import type { FuseArt } from '../fuse'
import type { TrailArt } from '../trailArt'
import type { RocketArt } from '../rocketArt'
import type { JetpackArt } from '../jetpackArt'
import type { PackSmokeArt } from '../packSmokeArt'
import type { HeldWeapons } from '../heldWeapon'
import type { GroundMarkArt } from '../groundMarkArt'
import type { HoofPuffArt } from '../hoofPuffs'
import type { ColouredPuffArt } from '../colouredPuffArt'
import type { HurtSmokeArt } from '../hurtSmokeArt'
import type { TargetMarkerArt } from '../targetMarkerArt'
import type { NumberArt } from '../damageNumbers'
import type { ChimneySmokeArt } from '../chimneySmokeArt'
import type { MineArt } from '../mineArt'
import type { MarkArt } from '../projectileMarks'
import type { MineGround } from '../mineGround'
import type { MapProps } from '../props'
import type { RemainsArt } from '../remains'
import type { ShadowArt } from '../shadowArt'
import type { TargetCrossArt } from '../targetCrossArt'
import type { Terrain } from '../terrain'
import type { WaterGrid } from '../waterGrid'
import type { SceneHost } from '../scene'
import type { SkyArt } from '../sky'
import type { Squad } from '../squad'
import type { Tween } from '../tween'
import type { Weather } from '../weather'
import type { BrainLink } from './brainLink'
import type { SceneState } from './state'
import * as THREE from 'three'

export interface SceneCore {
  host: SceneHost
  assets: BattleAssets
  query: TerrainQuery
  game: Game
  /** Where a pig's body is stepped down (three/battle/bodies.ts). */
  detail: DetailDistances
  /** Which map this is, by name. */
  map: string
  onGameChanged: () => void
  sounds: SceneSound
  root: THREE.Group
  sky: SkyArt | null
  weather: Weather | null
  props: MapProps
  blockers: Obstacle[]
  squad: Squad
  /** Every pig's face (three/faces.ts). */
  faces: Faces
  dropInArt: DropInArt
  chase: Chase
  link: BrainLink
  engine: Engine
  battle: Engine['battle']
  scenery: Engine['scenery']
  swings: Engine['swings']
  heals: Engine['heals']
  shots: Engine['shots']
  grenades: Engine['grenades']
  mines: Engine['mines']
  effects: Engine['effects']
  effectArt: EffectArt
  /** The sprites of the hooves' puffs in the engine's list (three/hoofPuffs.ts). */
  hoofPuffArt: HoofPuffArt
  /** …and the puffs a hurt pig lets go (three/hurtSmokeArt.ts). */
  hurtSmokeArt: HurtSmokeArt
  /** …and what hangs on the projectiles: the trails (three/trailArt.ts), the fuses
   * (three/fuse.ts), the fire-rain flames (three/dropletFlames.ts) and the jetpack's
   * exhaust, every effect 6 with it (three/packSmokeArt.ts). */
  trailArt: TrailArt
  packSmokeArt: PackSmokeArt
  fuseArt: FuseArt
  dropletFlameArt: DropletFlameArt
  /** …and a mad pig's steam and the farts (three/colouredPuffArt.ts). */
  colouredPuffArt: ColouredPuffArt
  /** …and the marker a placed target leaves (three/targetMarkerArt.ts). */
  targetMarkerArt: TargetMarkerArt
  numberArt: NumberArt
  /** …and the smoke of a chimney (three/chimneySmokeArt.ts). */
  chimneySmokeArt: ChimneySmokeArt
  airDrops: Engine['airDrops']
  dropIn: Engine['dropIn']
  weapons: HeldWeapons
  openFov: number
  /** The bullets' spheres (three/shots.ts)… */
  bulletArt: BulletArt
  /** …and the rounds that wear a model, `WE_ROCKT` (three/rocketArt.ts). */
  rocketArt: RocketArt
  grenadeArt: GrenadeArt
  /** The guided missile's body, `WE_ROCKT` (three/rocketArt.ts,
   * lib/game/guided.ts)… */
  missileRocket: RocketArt
  /** …and the HOMING MISSILE's, `WE_ROCKT` nose first (three/rocketArt.ts,
   * lib/game/homing.ts). */
  homingRocket: RocketArt
  /** 50 JETPACK drawn (three/jetpackArt.ts). */
  jetpackArt: JetpackArt
  mineArt: MineArt
  markArt: MarkArt
  /** The crosses the targeting view has for its pigs (three/targetCrossArt.ts). */
  crossArt: TargetCrossArt
  mineGround: MineGround
  /** The spots under every pig, pickup and projectile (three/shadowArt.ts). */
  shadowArt: ShadowArt
  /** …and the marks lying on it, the hooves' prints (three/groundMarkArt.ts). */
  groundMarkArt: GroundMarkArt
  /** The map's ground (three/terrain.ts). */
  terrain: Terrain
  /** The water grid under the map (three/waterGrid.ts). */
  waterGrid: WaterGrid
  remainsArt: RemainsArt
  decoyArt: DecoyArt
  mountArt: MountArt
  /** 58 AIR STRIKE's airships drawn (three/airshipArt.ts). */
  airshipArt: AirshipArt
  /** The ambient airship drawn (three/airshipArt.ts). */
  ambientArt: AirshipArt
  /** The animals drawn (three/animalArt.ts). */
  animalArt: AnimalArt
  tween: Tween
  state: SceneState
}
