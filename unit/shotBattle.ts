// A whole headless battle for what the camera does after a shot: flat ground,
// with open water ahead or none, the shooter's hand in the middle of its body, and the snapshot's
// words for the camera read a step at a time.

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { BrainPort } from '../src/lib/game/brainPort'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import type { TargetPose } from '../src/lib/game/homingAim'
import { SKILL } from '../src/lib/game/skills'
import { ShotKind, ShotLook } from '../src/lib/game/shotCamera'
import type { BattleSnapshot } from '../src/lib/game/snapshot'
import { TerrainQuery } from '../src/lib/game/terrain'
import { buildWaterMask } from '../src/lib/game/watermask'
import { bearingPitch } from '../src/lib/game/targetView'
import { terrain, terrainBlocks } from './fixture'

const HOMING = 34
/** Open water: type 4 under the water bit, all-wet art. */
const OPEN_WATER = 0x24

/** Where the screen's camera stands: height up, 4096ths. */
export const LENS: TargetPose = { camera: { x: -3000, y: 1500, z: 0 }, yaw: 0, pitch: 4000 }

export interface ShotBattle {
  game: Game
  engine: Engine
  bus: BattleBus
  shooter: Pig
  others: Pig[]
  heard: BattleEvent[]
  now: () => BattleSnapshot
  step: (count?: number) => void
  /** Steps until `done`, or a failure after `seconds`. */
  until: (what: string, done: () => boolean, seconds?: number) => void
}

export interface ShotBattleSetup {
  /** Open water from this z on. */
  shore?: number
  objects?: MapObject[]
  /** Where the other side's pigs stand. */
  others?: { x: number; z: number }[]
  /** A death match between two sides, whose pigs come back. */
  scoreGame?: Game['scoreGame']
  /** The network game's own rules: nobody's sights sway in one (0x47FC21), so what
   * a shot does can be held against the same shot beside it. */
  networkGame?: boolean
  /** The machine's brain, playing the shooter's side. */
  brain?: BrainPort
}

/** `name` in front of the pig, near enough for its door, and `yaw` of its own. */
export const mountAhead = (name: string, yaw: number): MapObject =>
  ({
    id: 1,
    name,
    type: 0,
    x: 0,
    y: 176,
    z: 800,
    yaw,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: new Int16Array(31)
  }) as unknown as MapObject

export function shotBattle({ shore, objects = [], others = [{ x: 0, z: 12000 }], scoreGame, networkGame = false, brain }: ShotBattleSetup = {}): ShotBattle {
  const config = {
    players: [
      { name: 'A', pigNames: ['a'] },
      { name: 'B', pigNames: others.map((_, at) => `b${at}`) }
    ],
    spawns: [{ x: 0, z: 0, heading: 0 }, ...others.map((at) => ({ ...at, heading: 0 }))]
  }
  const game = new Game(config, scoreGame === undefined ? 1 : 2, false, scoreGame ?? null)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const wet = shore !== undefined
  const blocks = wet ? terrainBlocks(flat, (_x, z) => (z > shore ? { type: OPEN_WATER, texture: 0 } : {})) : terrainBlocks(flat)
  const query = wet
    ? new TerrainQuery(
        blocks,
        buildWaterMask(blocks, [
          {
            width: 2,
            height: 2,
            rgba: new Uint8Array(2 * 2 * 4),
            palette: Uint16Array.from([0x8000 | 0x1234]),
            indices: Uint8Array.from([0, 0, 0, 0])
          }
        ])
      )
    : terrain(flat)
  const engine = createEngine({
    world: {
      game,
      blocks,
      terrainArt: [],
      objects,
      clips: Array.from({ length: 128 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 15 * 3) })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    seed: 7,
    onChanged: () => {},
    query,
    pose: { boneToWorld: ({ position: { x, y, z } }) => ({ x, y: y - 160, z }) },
    computer: (side) => brain !== undefined && side === 0,
    networkGame,
    ...(brain === undefined ? {} : { brain })
  })
  const [shooter] = game.players[0].pigs
  for (const pig of game.players.flatMap((player) => player.pigs)) {
    pig.health = 90
    pig.body = { footOffset: 160 }
  }
  engine.battle.setLens(LENS)
  engine.update(STEP_SECONDS)
  game.cutTurnStart()
  const step = (count = 1): void => {
    for (let at = 0; at < count; at++) engine.update(STEP_SECONDS)
  }
  return {
    game,
    engine,
    bus,
    shooter,
    others: game.players[1].pigs,
    heard,
    now: engine.snapshot,
    step,
    until(what, done, seconds = 40) {
      for (let spent = 0; spent < seconds; spent += STEP_SECONDS) {
        if (done()) return
        step()
      }
      throw new Error(`${what}: not in ${seconds} s`)
    }
  }
}

/** The shooter lets one of `skill` go at `aim`, 4096ths over level, with no
 * press: the fire arm alone. */
export const letGo = ({ engine, shooter }: ShotBattle, skill: number, aim: number, charge = GAUGE_FULL / 4): void => {
  shooter.holding = skill
  const gone =
    skill === SKILL.GUIDED_MISSILE
      ? engine.guided.launch(shooter, aim)
      : skill === HOMING
        ? engine.homing.fire(shooter, aim, GAUGE_FULL, { x: 0, y: 0, z: 6000 })
        : engine.shots.fire(shooter, aim) || engine.grenades.throwOne(shooter, aim, charge)
  if (!gone) throw new Error(`skill ${skill} did not go`)
}

/** `skill` in the shooter's hand, drawn. A weapon of its own unless the shooter
 * sits in the mount whose it is. */
export const draw = (one: ShotBattle, skill: number, own = true): void => {
  if (own) one.shooter.carrying.push({ skill, amount: 5 })
  one.shooter.holding = skill
  one.step()
  one.until('the weapon drawn', () => one.engine.battle.view().mayAct, 5)
}

/** What is in hand pointed by the aim keys as far as `aim`, 4096ths over level:
 * a burst's later rounds go by it. */
export const point = (one: ShotBattle, aim: number): void => {
  one.engine.battle.setAim(Math.sign(aim))
  one.until(`the aim at ${aim}`, () => Math.abs(one.engine.battle.view().aimAngle) >= Math.abs(aim), 10)
  one.engine.battle.setAim(0)
}

/** Fire pressed with `skill` in hand, the way a player does. */
export const press = (one: ShotBattle, skill: number): void => {
  draw(one, skill)
  pressFire(one)
}

/** Fire tapped. */
export const pressFire = (one: ShotBattle): void => {
  one.engine.battle.setFiring(true, true)
  one.step()
  one.engine.battle.setFiring(false, false)
}

/** The camera in a word: the shot it is on with the skill of it, or its mode. */
export const camera = (one: ShotBattle): string => {
  const { visited, blast, shot, missile, homing, bullets, lobs } = one.now()
  if (visited !== null) return `mode 3 on ${visited.pig}`
  if (blast !== null) return 'mode 2'
  if (missile !== null || homing !== null) return 'the missile'
  if (shot === null) return 'the turn'
  if (shot.look === ShotLook.Still) return 'still'
  if (shot.look === ShotLook.Jet) return 'on the mine'
  const list = shot.of === ShotKind.Round ? bullets : lobs
  const flying = (shot.of === ShotKind.Round ? one.engine.shots.live() : one.engine.grenades.all()).find(({ id }) => id === shot.id)
  if (flying === undefined || !list.some(({ id }) => id === shot.id)) return `${shot.look} lying`
  return `${shot.look} ${flying.skill}`
}

/** How far mode 2 is from looking straight at `pig`, in 4096ths of yaw. */
export const offTheMark = (one: ShotBattle, pig: Pig): number => {
  const { blast } = one.now()
  if (blast === null) throw new Error('mode 2 is not up')
  const to = bearingPitch(blast.camera, { x: pig.position.x, y: 160 - pig.position.y, z: pig.position.z })
  return Math.abs(((blast.yaw - to.yaw + 0x1800) & 0xfff) - 0x800)
}

/** What the camera goes through from now on, each view once as it changes, until
 * nothing of the shot is left. */
export const views = (one: ShotBattle, seconds = 40): string[] => {
  const seen = [camera(one)]
  const { engine } = one
  one.until(
    'the shot over',
    () => {
      const now = camera(one)
      if (seen[seen.length - 1] !== now) seen.push(now)
      const { missile, homing } = one.now()
      return !engine.shots.busy() && engine.grenades.live() === 0 && missile === null && homing === null
    },
    seconds
  )
  return seen
}
