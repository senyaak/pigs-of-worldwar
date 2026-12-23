// PHASE 002 (headless) — A BULLET OR A BLADE ON THE ACTING PIG ENDS ITS TURN.
//
// The rule is `Pig::TakeDamage`'s, not any weapon's: when the routine's second
// argument, the cause, is 0 and the pig being hurt is the one being played,
// it calls `Game::EndTurn` (0x467C56..0x467C6B → 0x494430, `turns/notes.md`
// in the disasm repo). It sits above every death check, so one point is
// enough and the pig need not die. Every blow passes a cause of 0
// (`damage/dying-body.md` § No blow kills on the spot): a bullet through
// `Pig::HitByProjectile` (0x478835 and 0x4788AC), a blade through
// `Pig::HitByHandToHand` (0x47861E), a blast through the effect arm.
//
// The remake carries the cause as `blow` on the `damaged` event
// (lib/game/events.ts), and the battle's listener hands the turn on for it
// (lib/game/battle/listeners.ts). Three modules set it — the blast, the
// bullets and the blades — and `002/mines.spec.ts` pins the blast alone. This
// pins the other two, through the real modules on the battle's real bus.
//
// The acting pig's own round leaves it untouched and its own blade skips it
// (lib/game/launchHold.ts, lib/game/strikes.ts), so the hit comes from ANOTHER
// pig: the round is let go with that pig as its owner
// (`Bullets.release`, the path a fan's rounds take), and the swing is the
// real `createStrikes` with that pig as the one swinging, on the engine's own
// pose, bus and throw.
//
// The turn is watched on `game.handovers` and `game.currentPig`: `game.turn`
// is the ROUND, which moves only when the rotation comes back to a side it
// has already had (lib/game/game.ts).
//
// Engine-headless style, on the real map data: no app, no renderer.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine, STEP_SECONDS } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../../src/lib/game/events'
import { bodyExtent, originY } from '../../src/lib/game/body'
import type { Game, Pig } from '../../src/lib/game/game'
import { give } from '../../src/lib/game/inventory'
import { isDead } from '../../src/lib/game/health'
import { SKILL } from '../../src/lib/game/skills'
import { createStrikes } from '../../src/lib/game/strikes'

/** Where the acting pig is put: the hillside `002/knockback.spec.ts` uses,
 * open ground on ESTU. */
const STAND = { x: 6400, z: -8600 }

/** How far from the acting pig the round is let go, and the other pig stands
 * to swing. Inside a bayonet's reach (lib/game/melee.ts). */
const NEAR = 150

/** How long the turn is watched: past the beat after the blow and the beat
 * at the end of the turn, short of the turn's own clock. */
const WATCH_SECONDS = 15

interface Loaded {
  terrain: Awaited<ReturnType<typeof loadTerrain>>
  objects: ReturnType<typeof fielded>
  clips: Awaited<ReturnType<typeof loadClips>>
  teams: ReturnType<typeof nations>
  art: Awaited<ReturnType<typeof loadModel>>
  query: ReturnType<typeof buildQuery>
}

let loading: Promise<Loaded> | null = null
const load = (): Promise<Loaded> =>
  (loading ??= (async () => {
    const maps = path.join(GAME_DIR, 'Maps')
    const chars = path.join(GAME_DIR, 'Chars')
    const terrain = await loadTerrain(path.join(maps, 'ESTU.PMG'))
    const loaded = await loadMapObjects(path.join(maps, 'ESTU.POG'))
    return {
      terrain,
      objects: fielded(loaded.objects),
      clips: await loadClips(chars),
      teams: nations(await loadGameText(GAME_DIR, 'fetext')),
      art: await loadModel(path.join(chars, 'british.mad'), 'pcgru_me'),
      query: buildQuery(terrain.blocks, terrain.textures)
    }
  })())

interface Battle {
  game: Game
  engine: Engine
  bus: BattleBus
  heard: BattleEvent[]
  /** The pig being played. */
  acting: Pig
  /** A pig of the other side. */
  enemy: Pig
  /** A pig of the acting pig's own side, not the acting one — the control's
   * target. */
  mate: Pig | undefined
  /** Every clip, as the engine indexes them. */
  clips: Loaded['clips']
  /** Step until the turn is handed on, or `WATCH_SECONDS` run out; the frames
   * it took, or null. */
  watchTurn: (also?: () => void) => number | null
}

const battle = async (): Promise<Battle> => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) {
    test.skip(true, `no game install at ${GAME_DIR}`)
  }
  const loaded = await load()
  const game = musterGame({
    squads: mapSquads(loaded.objects, loaded.teams, []),
    map: 'ESTU',
    ground: loaded.query,
    bodyOf: () => bodyExtent(loaded.art.model.positions)
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: loaded.terrain.blocks,
      terrainArt: loaded.terrain.textures,
      objects: loaded.objects,
      clips: loaded.clips,
      skeleton: loaded.art.skeleton,
      map: 'ESTU',
      parachutes: false
    },
    query: loaded.query,
    seed: 7,
    onChanged: () => {},
    bus
  })
  while (engine.dropIn.running()) engine.update(STEP_SECONDS)
  game.cutTurnStart()
  const step = (frames: number): void => {
    for (let f = 0; f < frames; f++) engine.update(STEP_SECONDS)
  }
  const acting = game.currentPig
  engine.battle.warp(STAND.x, STAND.z, 0)
  step(60)
  const enemy = game.players.filter((player) => player !== game.currentPlayer)[0]?.pigs[0]
  if (enemy === undefined) throw new Error('ESTU fields no other side')
  const mate = game.currentPlayer.pigs.find((pig) => pig !== acting)
  // Out of the way: nobody but the pigs this spec places is near the hill.
  for (const pig of game.players.flatMap((player) => player.pigs)) {
    if (pig === acting) continue
    const x = STAND.x + 6000
    const z = STAND.z + 6000 + 400 * game.players.flatMap((one) => one.pigs).indexOf(pig)
    pig.position = { x, y: loaded.query.height(x, z), z }
  }
  heard.length = 0
  const watchTurn = (also?: () => void): number | null => {
    const handovers = game.handovers
    const limit = Math.round(WATCH_SECONDS / STEP_SECONDS)
    for (let frame = 1; frame <= limit; frame++) {
      if (also) also()
      engine.update(STEP_SECONDS)
      if (game.handovers !== handovers) return frame
    }
    return null
  }
  return { game, engine, bus, heard, acting, enemy, mate, clips: loaded.clips, watchTurn }
}

/** A rifle round let go `NEAR` units off `target`, level with its body and
 * flying straight at it, credited to `owner`. */
const shootAt = (one: Battle, target: Pig, owner: Pig): void => {
  const at = {
    x: target.position.x + NEAR,
    y: originY(target.position.y, target.body),
    z: target.position.z
  }
  // A heading walks along (sin h, cos h) (lib/game/projectile.ts `fireShot`):
  // −x is a quarter turn back.
  expect(one.engine.shots.release(SKILL.RIFLE, at, -Math.PI / 2, 0, owner.id), 'the round left').toBe(true)
}

/** The `damaged` events that landed on `pig`. */
const blowsOn = (one: Battle, pig: Pig): Array<{ amount: number; blow?: boolean }> =>
  one.heard.filter(
    (event): event is Extract<BattleEvent, { kind: 'damaged' }> =>
      event.kind === 'damaged' && event.pig === pig.id
  )

test('a bullet on the acting pig ends its turn', async () => {
  const one = await battle()
  const handovers = one.game.handovers
  one.acting.health = 100
  shootAt(one, one.acting, one.enemy)
  const took = one.watchTurn()
  // exe: damage/dying-body.md, 0x478835 / 0x4788AC — the round's damage call
  // passes a cause of 0; turns/notes.md, 0x467C56..0x467C6B — cause 0 on the
  // played pig calls `Game::EndTurn` (0x494430).
  const blows = blowsOn(one, one.acting)
  expect(blows, 'the round landed on the acting pig').toHaveLength(1)
  expect(blows[0].blow, 'as a blow').toBe(true)
  // …above every death check: the pig lives, so no death handed it on
  // (0x467D4F is the death's own `EndTurn`).
  expect(isDead(one.acting), 'the acting pig is alive').toBe(false)
  expect(took, 'the turn was handed on').not.toBeNull()
  expect(one.game.handovers).toBe(handovers + 1)
  expect(one.game.currentPig, 'to another pig').not.toBe(one.acting)
})

test('a blade on the acting pig ends its turn', async () => {
  const one = await battle()
  const handovers = one.game.handovers
  one.acting.health = 100
  // The enemy stands NEAR off the acting pig, facing it, bayonet in hand.
  const { query } = one.engine
  const x = one.acting.position.x
  const z = one.acting.position.z - NEAR
  one.enemy.position = { x, y: query.height(x, z), z }
  one.enemy.heading = 0
  give(one.enemy.carrying, SKILL.BAYONET, 99)
  one.enemy.holding = SKILL.BAYONET
  // The real blade, swung by the enemy, on the engine's own pose, bus and
  // throw — the battle's own swing belongs to the acting pig.
  const swing = createStrikes(
    {
      pigs: () => one.game.players.flatMap((player) => player.pigs),
      targets: one.engine.targets,
      present: () => true,
      training: one.engine.training,
      pose: one.engine.pose,
      clips: one.clips,
      fling: (pig, velocity, ejected) => one.engine.battle.fling(pig, velocity, ejected)
    },
    one.bus.emit
  )
  expect(swing.begin(one.enemy), 'the swing began').toBe(true)
  const took = one.watchTurn(() => swing.update(STEP_SECONDS, one.enemy))
  // exe: damage/dying-body.md, 0x47861E — the blade's damage call passes a
  // cause of 0; turns/notes.md, 0x467C56..0x467C6B — cause 0 on the played
  // pig calls `Game::EndTurn` (0x494430).
  const blows = blowsOn(one, one.acting)
  expect(blows, 'the blade landed on the acting pig').toHaveLength(1)
  expect(blows[0].blow, 'as a blow').toBe(true)
  expect(isDead(one.acting), 'the acting pig is alive').toBe(false)
  expect(took, 'the turn was handed on').not.toBeNull()
  expect(one.game.handovers).toBe(handovers + 1)
  expect(one.game.currentPig, 'to another pig').not.toBe(one.acting)
})

test('a bullet on a pig that is not being played leaves the turn running', async () => {
  const one = await battle()
  const handovers = one.game.handovers
  // The acting pig's own mate if it has one, else the enemy: either way not
  // the pig being played.
  const target = one.mate ?? one.enemy
  const x = one.acting.position.x
  const z = one.acting.position.z + 2000
  target.position = { x, y: one.engine.query.height(x, z), z }
  target.health = 100
  shootAt(one, target, one.enemy === target ? one.acting : one.enemy)
  const took = one.watchTurn()
  // exe: turns/notes.md, 0x467C5A..0x467C69 — `EndTurn` only when the hurt
  // pig IS the played pig.
  expect(blowsOn(one, target), 'the round landed').toHaveLength(1)
  expect(took, 'the turn stayed').toBeNull()
  expect(one.game.handovers).toBe(handovers)
  expect(one.game.currentPig, 'with the same pig').toBe(one.acting)
})

