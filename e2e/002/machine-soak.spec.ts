// PHASE 002 (domain) — THE FREEZE SOAK: machine against machine on three
// shipped maps, seeded, stepped until a side wins, and EVERY TURN must hand
// over. No app, no renderer: the battle is built out of real map data in plain
// Node, as `machine-mission.spec.ts` builds ESTU.
//
// Play met a battle against the computer that stopped (#135): "а в конце щас
// игра тупо зависла", the log ending on a shot with no turn after it. A turn
// in the exe ends through its waits, and every wait is for the world to be
// still — a body in the air included, however long it flies
// (`movement/flight-asleep.md`, 0x4952D4). So a wait that is never satisfied
// is a turn with no handover, and nothing on screen says so. This soak is the
// line under that: a turn that lasts past its clock and its beats fails, and
// the state at that moment is printed with it.
//
// What it found (#135): a body thrown against an object on a slope never
// lands. The step into the object is refused (`fly` in
// src/lib/game/locomotion.ts, the side-contact `[gap]` of
// docs/facts/movement.md), so the body stays on one spot, and each landing
// there bounces it again off the slope with the same speed; the turn waits for
// it for ever. The exe's own answer is the bounce off the object's side,
// #771. Until it is built the two seeds that hang are pinned below as KNOWN
// HANGS, and the day #771 lands they go red: move them to the soak's own list.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import type { ClipFrames } from '../../src/lib/game/clipPose'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import { isDead } from '../../src/lib/game/health'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { TURN_START_SECONDS } from '../../src/lib/game/game'
import type { Game, Pig } from '../../src/lib/game/game'
import type { LocomotionState } from '../../src/lib/game/locomotion'

const GRUNT = 'pcgru_me'

/**
 * The beats a turn may spend past its clock: the aftermath of a blow, the
 * WALK AWAY, the swim to shore, the sergeant's remark, a missed turn's card.
 *
 * The SOAK's own line, not a number of the game's: every beat waits for the
 * world to be still (`turns/aftermath.md`, 0x4952BC), and the exe puts no cap
 * on how long that takes. A hang never ends, so any finite line catches it;
 * this one is only how long a stuck battle runs before it is reported. Over
 * the 205 battles that handed every turn over, 26 campaign maps times seeds
 * 1..8, the worst turn ran 7.0 s past its clock, card included (#135), so a
 * minute leaves room for a slow fall without letting a stall hide.
 */
const BEATS_SECONDS = 60

/** Handovers before a battle with no verdict is called a stalemate rather
 * than played on: three times the longest battle the seeds below run. */
const MAX_TURNS = 400

/** The seeds each map is soaked on: every one reaches a verdict today. */
const SOAK: readonly { map: string; seeds: readonly number[] }[] = [
  // Campaign position 4, 60 s a turn (lib/game/turns.ts).
  { map: 'DEVI', seeds: [1, 2, 3, 4] },
  // Positions 7 and 8, 45 s a turn: the two maps a seed hung on.
  { map: 'TWIN', seeds: [1, 3, 5, 6] },
  { map: 'SNIPER', seeds: [2, 4, 7, 8] }
]

/** What one map is built from: read once, a battle built from it per seed. */
interface MapData {
  map: string
  terrain: Awaited<ReturnType<typeof loadTerrain>>
  loaded: Awaited<ReturnType<typeof loadMapObjects>>
  clips: ClipFrames[]
  teams: ReturnType<typeof nations>
  art: Awaited<ReturnType<typeof loadModel>>
}

const loadMap = async (map: string): Promise<MapData> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  return {
    map,
    terrain: await loadTerrain(path.join(maps, `${map}.PMG`)),
    loaded: await loadMapObjects(path.join(maps, `${map}.POG`)),
    clips: await loadClips(chars),
    teams: nations(await loadGameText(GAME_DIR, 'fetext')),
    art: await loadModel(path.join(chars, 'british.mad'), GRUNT)
  }
}

/** How a soaked battle came out. */
enum Outcome {
  /** A side won. */
  Verdict = 'verdict',
  /** A turn ran past its clock and its beats. */
  Stalled = 'stalled',
  /** `MAX_TURNS` handovers and nobody has won. */
  Stalemate = 'stalemate'
}

interface Soaked {
  outcome: Outcome
  turns: number
  battleSeconds: number
  /** The longest turn's seconds past its clock — the card included. */
  worstOver: number
  /** What the battle looked like when it stopped. */
  state: string
  engine: Engine
  game: Game
}

/** The flight a thrown pig is on: the battle's own for the acting pig, the
 * tumbles' for anybody else (lib/game/tumble.ts). */
const flightOf = (engine: Engine, game: Game, pig: Pig): LocomotionState | undefined => {
  if (pig === game.currentPig) {
    const loco = engine.battle.view().loco
    return loco.airborne === null ? undefined : loco
  }
  return engine.tumbles.flight(pig)
}

/** Everything a stuck turn could be waiting on, on one line each. */
const stateAt = (engine: Engine, game: Game, heard: BattleEvent[], battleSeconds: number, turnSeconds: number): string => {
  const view = engine.battle.view()
  const pig = game.currentPig
  const flights = game.players
    .flatMap((player) => player.pigs)
    .map((one) => ({ one, flight: flightOf(engine, game, one) }))
    .flatMap(({ one, flight }) =>
      flight === undefined || flight.airborne === null
        ? []
        : [
            `  in the air: ${one.name} (pig ${one.id}, hp ${one.health}) at ${Math.round(flight.x)},${Math.round(flight.y)},${Math.round(flight.z)} ` +
              `v ${Math.round(flight.airborne.vx)},${Math.round(flight.airborne.vy)},${Math.round(flight.airborne.vz)} ` +
              `aloft ${(flight.airborne.aloft ?? 0).toFixed(1)} s, against an object: ${flight.airborne.against === true}`
          ]
    )
  const decided = heard.filter((event) => event.kind === 'aiDecided').at(-1)
  return [
    `battle ${battleSeconds.toFixed(1)} s, this turn ${turnSeconds.toFixed(1)} s, clock ${game.turnSeconds} s with ${game.timeLeft.toFixed(1)} left${game.starting ? ' (card up)' : ''}`,
    `acting: side ${game.players.indexOf(game.currentPlayer)}, ${pig.name} (pig ${pig.id}, hp ${pig.health}) at ${Math.round(pig.position.x)},${Math.round(pig.position.y)},${Math.round(pig.position.z)}, holding ${pig.holding}`,
    `beats: aftermath ${view.aftermath !== null}, walk away ${view.walkAway !== null}, sergeant ${view.sergeant}, missed turn ${view.missing}, firing ${view.firing === null ? 'none' : view.firing.phase}`,
    `world: outside the line ${engine.walkHome.waiting()}, lobs ${engine.grenades.all().length}, rounds ${engine.shots.live().length}, thrown ${engine.tumbles.live()}, acting pig in the air ${view.loco.airborne !== null}`,
    ...flights,
    `last order: ${decided === undefined || decided.kind !== 'aiDecided' ? 'none' : JSON.stringify(decided.order)}`,
    `last events: ${heard
      .slice(-12)
      .map((event) => event.kind)
      .join(', ')}`
  ].join('\n')
}

/** One battle, both sides the machine's, stepped a battle step at a time. */
const soak = (data: MapData, seed: number): Soaked => {
  const { map, terrain, loaded, clips, teams, art } = data
  const objects = fielded(loaded.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map,
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrain.blocks,
      terrainArt: terrain.textures,
      objects,
      clips,
      skeleton: art.skeleton,
      map,
      parachutes: true
    },
    query,
    seed,
    onChanged: () => {},
    bus,
    // EVERYBODY is the machine; the patches are the shipped game's.
    computer: () => true
  })
  // A battle step is the exe's 40 ms (docs/facts/time.md, 0x48F02B).
  while (engine.dropIn.running()) engine.update(FRAME_SECONDS)
  // The line a turn may not cross: the card at most (lib/game/game.ts), the
  // clock (lib/game/turns.ts, the map's position), and the beats.
  const line = TURN_START_SECONDS + game.turnSeconds + BEATS_SECONDS
  let battleSeconds = 0
  let turnStart = 0
  let handovers = game.handovers
  let turns = 0
  let worstOver = 0
  const done = (outcome: Outcome): Soaked => ({
    outcome,
    turns,
    battleSeconds,
    worstOver,
    state: stateAt(engine, game, heard, battleSeconds, battleSeconds - turnStart),
    engine,
    game
  })
  while (engine.battle.view().ending === null) {
    engine.update(FRAME_SECONDS)
    battleSeconds += FRAME_SECONDS
    if (game.handovers !== handovers) {
      handovers = game.handovers
      worstOver = Math.max(worstOver, battleSeconds - turnStart - game.turnSeconds)
      turnStart = battleSeconds
      if (++turns >= MAX_TURNS) return done(Outcome.Stalemate)
    }
    if (battleSeconds - turnStart > line) return done(Outcome.Stalled)
  }
  worstOver = Math.max(worstOver, battleSeconds - turnStart - game.turnSeconds)
  return done(Outcome.Verdict)
}

const skipWithoutGame = (): void => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) {
    test.skip(true, `no game install at ${GAME_DIR}`)
  }
}

for (const { map, seeds } of SOAK) {
  test(`machine against machine on ${map}: every turn hands over, to a verdict (seeds ${seeds.join(', ')})`, async () => {
    test.setTimeout(120_000)
    skipWithoutGame()
    const data = await loadMap(map)
    for (const seed of seeds) {
      const battle = soak(data, seed)
      const survivors = battle.game.players.map((player) => player.pigs.filter((pig) => !isDead(pig)).length)
      console.log(
        `${map} seed ${seed}: ${battle.outcome} after ${battle.turns} turns, ${Math.round(battle.battleSeconds)} s of battle; worst turn ${battle.worstOver.toFixed(1)} s past its clock; standing ${survivors.join(' v ')}`
      )
      expect(battle.outcome, `${map} seed ${seed}: a turn with no handover\n${battle.state}`).not.toBe(Outcome.Stalled)
      expect(battle.outcome, `${map} seed ${seed}: no side won\n${battle.state}`).toBe(Outcome.Verdict)
    }
  })
}

/**
 * KNOWN HANGS — #771. Each of these seeds throws a pig against an object on a
 * slope, and the turn never ends. Pinned as the soak catches them today, with
 * what holds the turn: a body in the air, held against an object, that has not
 * moved in two seconds of battle. When #771 builds the exe's bounce off the
 * side (`movement/pig-contact.md`, 0x411CC2..0x411D1F), these go red: move the
 * seed into `SOAK` above and delete the case.
 */
const KNOWN_HANGS: readonly { map: string; seed: number }[] = [
  { map: 'TWIN', seed: 8 },
  { map: 'SNIPER', seed: 3 }
]

for (const { map, seed } of KNOWN_HANGS) {
  test(`KNOWN HANG #771: ${map} seed ${seed} — a pig thrown against an object on a slope never lands`, async () => {
    test.setTimeout(60_000)
    skipWithoutGame()
    const battle = soak(await loadMap(map), seed)
    console.log(`${map} seed ${seed}: ${battle.outcome} after ${battle.turns} turns\n${battle.state}`)
    expect(battle.outcome, 'the soak catches the turn with no handover').toBe(Outcome.Stalled)
    const { engine, game } = battle
    const held = game.players
      .flatMap((player) => player.pigs)
      .map((pig) => ({ pig, flight: flightOf(engine, game, pig) }))
      .filter(({ flight }) => flight !== undefined && flight.airborne !== null && flight.airborne.against === true)
    expect(held.length, 'a body is in the air, held against an object').toBe(1)
    const [{ pig }] = held
    const before = { ...pig.position }
    for (let step = 0; step < 50; step++) engine.update(FRAME_SECONDS)
    const after = flightOf(engine, game, pig)
    expect(after === undefined ? null : after.airborne, 'and two seconds later it is still in the air').not.toBeNull()
    expect(Math.hypot(pig.position.x - before.x, pig.position.z - before.z), 'on the same spot').toBe(0)
  })
}
