// PHASE 002 (domain) — THE FREEZE SOAK: machine against machine on four
// shipped maps, seeded, stepped until a side wins or the battle stands still
// for ever the way the exe's does (`Standoff`), and EVERY TURN must hand over.
// No app, no renderer: the battle is built out of real map data in plain Node,
// as `machine-mission.spec.ts` builds ESTU.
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
// landed, held on one spot while the slope bounced it for ever. The bounce off
// the object's side ended that (#771, unit/sideBounce.spec.ts); the seeds it
// hung are in the list below. And a step that never ended (#1335): the path
// grid of a pig standing on the grid's rim, filled for ever
// (unit/searchGridRim.spec.ts).

import path from 'node:path'
import { existsSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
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
import { projectileOf } from '../../src/lib/game/projectile'
import type { TerrainQuery } from '../../src/lib/game/terrain'
import { SKILL } from '../../src/lib/game/skills'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { TURN_START_SECONDS } from '../../src/lib/game/game'
import type { Game, Pig } from '../../src/lib/game/game'
import type { LocomotionState } from '../../src/lib/game/locomotion'

const GRUNT = 'pcgru_me'

/**
 * The beats a turn may spend past its clock: the aftermath of a blow, the
 * wait at the turn's end, the swim to shore, the sergeant's remark, a missed
 * turn's card.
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

/**
 * Handovers in a row that decide nothing before the battle is taken for the
 * exe's standoff (docs/facts/computer-standoff.md): one side's last pigs, each
 * a SCOUT, SNIPER or SPY with the ground in the way of every gun shot it has,
 * or the enemy past the gun's reach (`hasShot`), end every turn in 55 HIDE
 * (0x44A0CE..0x44A0F2), and the other side, whose every enemy is hidden, finds
 * nobody to target (0x44A81A, 0x448FDD) and ends every turn in 65 SKIP TURN
 * (0x441914..0x441929). No computer pig walks on the PC (0x461AD8..0x461B0F),
 * so nothing it does changes the next round. The soak's own line, not a number
 * of the game's: on DEVI and SNIPER, seeds 1 to 12, no battle that reached a
 * verdict had two such turns in a row, and each that did not ended on more than
 * 300 of them (#1295).
 */
const STANDOFF_TURNS = 40

/** The seeds each map is soaked on. DEVI's 1 to 4 and SNIPER's 2 have been the
 * exe's standoff (#1295); which seeds are moves with every change to a battle,
 * so none is pinned as one. */
const SOAK: readonly { map: string; seeds: readonly number[] }[] = [
  // Campaign position 4, 60 s a turn (lib/game/turns.ts).
  { map: 'DEVI', seeds: [1, 2, 3, 4] },
  // Positions 7 and 8, 45 s a turn: the two maps a seed hung on before #771,
  // TWIN's 4 and 8 and SNIPER's 3.
  { map: 'TWIN', seeds: [1, 3, 4, 5, 6, 8] },
  { map: 'SNIPER', seeds: [1, 2, 3, 4, 7, 8] },
  // Position 12, 45 s a turn: in its sixteenth turn M. CHIEN thinks on tile
  // (10, 7), the path grid's first row, where the battle froze before #1335.
  { map: 'OASIS', seeds: [2] }
]

/** How long one battle may run on this machine before it is stopped: a step
 * that never ends is no turn to time, and would hang the run instead of
 * failing it. A turn that is only long is the battle clock's to fail, so this
 * line is far past the slowest battle: 15 to 55 seconds here, and TWIN's seed 8
 * was stopped at 120 while other slots had the machine (#1295). */
const BATTLE_MS = 300_000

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
  /** The exe's own standoff: `STANDOFF_TURNS` of nothing but hiding and
   * having nobody to target. */
  Standoff = 'standoff',
  /** A turn ran past its clock and its beats. */
  Stalled = 'stalled',
  /** `MAX_TURNS` handovers, nobody has won and it is no standoff. */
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
              `up for ${flight.airborne.counted ?? 0} frames`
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

/** Whether every enemy of this side still alive is hidden. */
const allHidden = (game: Game, side: number): boolean =>
  game.players.every((player, at) => at === side || player.pigs.every((pig) => isDead(pig) || pig.hidden))

/** A gun's shot flies 299 a frame, and the ground is looked at once a frame
 * (exe: `ai/aim-solver.md` § The straight branch). */
const SHOT_FRAME = 299

/** …and the shot is lost where the ground comes nearer under it than this (exe:
 * 0x4161B5..0x4161D3, the bullets' row; the flames' and the rocket's is wider,
 * so one of those given up between the two counts as a shot to take). */
const SHOT_CLEARANCE = 48

/** A pig's body stands this far over its soles, and a gun's shot flies from
 * body to body (`ai/aim-solver.md` § The straight branch, 0x479878). */
const BODY_OVER_SOLES = 160

/** What a pig on foot throws or launches at an enemy: 19 GRENADE to 34 HOMING
 * MISSILE (exe: the lobbed shots, 0x447B88..0x447BAB) but 33, which heals. The
 * charges laid at a pig's feet, 35 to 38, are not among them. */
const thrown = (skill: number): boolean => skill >= SKILL.GRENADE && skill <= 34 && skill !== SKILL.MEDICINE_BALL

/** Whether the straight line from one pig's body to another's stays clear of
 * the ground. Heights are Y-down. */
const groundClear = (query: TerrainQuery, from: Pig['position'], to: Pig['position']): boolean => {
  const far = Math.hypot(to.x - from.x, to.z - from.z)
  for (let out = SHOT_FRAME; out < far; out += SHOT_FRAME) {
    const part = out / far
    const line = from.y + (to.y - from.y) * part - BODY_OVER_SOLES
    const ground = query.height(from.x + (to.x - from.x) * part, from.z + (to.z - from.z) * part)
    if (ground < line + SHOT_CLEARANCE) return false
  }
  return true
}

/**
 * Whether the pig whose turn begins has a shot to take from where it stands,
 * worked out here from the map and the kit and never asked of the computer's
 * own aim (lib/game/gunLine.ts), so that a fault there is seen.
 *
 * - A gun that hurts, at an enemy that is not hidden, within the gun's
 *   straight reach and with the whole line clear of the ground. The reach is
 *   exe: `ai/aim-solver.md` § The straight branch, its life and three frames
 *   more (`SHOT_FRAME`).
 * - Anything thrown or launched, with any enemy not hidden: the late drop
 *   throws a lob even where its search found no landing
 *   (exe: 0x445766..0x445797), so a pig that holds one does not hide.
 *
 * NOT covered: what stands on the ground. A shot only a wall, a prop or a
 * friend stops counts as one to take, so such a battle fails here as a
 * stalemate and is looked at. Nor a blow or a charge laid, which the computer
 * walks to and on the PC cannot: a pig that ought to have struck an enemy
 * beside it is not told from one that has nothing.
 */
const hasShot = (game: Game, query: TerrainQuery): boolean => {
  const me = game.currentPig
  const seen = game.players
    .filter((player) => player !== game.currentPlayer)
    .flatMap((player) => player.pigs.filter((pig) => !isDead(pig) && !pig.hidden))
  return me.carrying.some(({ skill, amount }) => {
    if (amount === 0) return false
    if (thrown(skill)) return seen.length > 0
    const gun = projectileOf(skill)
    if (gun === null || gun.damage === 0) return false
    const reach = (gun.life + 3) * SHOT_FRAME
    return seen.some(
      ({ position }) =>
        Math.hypot(position.x - me.position.x, position.z - me.position.z) <= reach &&
        groundClear(query, me.position, position)
    )
  })
}

/** What the soak knows of a turn as it begins, before its pig has thought. */
interface Before {
  /** Every enemy of the side to play is hidden. */
  unseen: boolean
  /** Its pig has a shot to take (`hasShot`). */
  shot: boolean
}

/**
 * Whether the turn `heard` tells is one of the standoff's two: nothing was
 * fired, struck or walked, and it ended in HIDE by a pig that had no shot to
 * take (`hasShot`, which says what it does not cover), or in SKIP TURN by a pig
 * that from its first think listed nothing with every enemy hidden. A HIDE with
 * a shot open, or a pass with an enemy in sight, is neither: a battle stuck on
 * those is still a stalemate.
 */
const decidesNothing = (heard: readonly BattleEvent[], before: Before): boolean => {
  const decided = heard.filter((event) => event.kind === 'aiDecided')
  if (decided.some(({ order }) => !['watch', 'hold', 'fire'].includes(order.kind))) return false
  const held = decided.flatMap(({ order }) => (order.kind === 'hold' ? [order.skill] : []))
  if (held.length !== 1) return false
  if (held[0] === SKILL.HIDE) return !before.shot
  return (
    held[0] === SKILL.SKIP_TURN &&
    before.unseen &&
    decided.every(({ thought }) => thought !== null && thought.candidates.length === 0)
  )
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
  const look = (): Before => ({
    unseen: allHidden(game, game.players.indexOf(game.currentPlayer)),
    shot: hasShot(game, query)
  })
  // The turn being played: where its events start, what was so as it began, and
  // how many before it decided nothing.
  let turnHeard = heard.length
  let before = look()
  let nothing = 0
  const done = (outcome: Outcome): Soaked => ({
    outcome,
    turns,
    battleSeconds,
    worstOver,
    state: stateAt(engine, game, heard, battleSeconds, battleSeconds - turnStart),
    game
  })
  while (engine.battle.view().ending === null) {
    engine.update(FRAME_SECONDS)
    battleSeconds += FRAME_SECONDS
    if (game.handovers !== handovers) {
      handovers = game.handovers
      worstOver = Math.max(worstOver, battleSeconds - turnStart - game.turnSeconds)
      turnStart = battleSeconds
      nothing = decidesNothing(heard.slice(turnHeard), before) ? nothing + 1 : 0
      turnHeard = heard.length
      before = look()
      turns++
      if (nothing >= STANDOFF_TURNS) return done(Outcome.Standoff)
      if (turns >= MAX_TURNS) return done(Outcome.Stalemate)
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
  // A test for each battle, so the line of one is not spent by those before it.
  for (const seed of seeds) {
    test(`machine against machine on ${map}, seed ${seed}: every turn hands over, to a verdict or the exe's standoff`, async () => {
      test.setTimeout(BATTLE_MS + 30_000)
      skipWithoutGame()
      const data = await loadMap(map)
      const battle = runInNewContext('work()', { work: () => soak(data, seed) }, { timeout: BATTLE_MS }) as Soaked
      const survivors = battle.game.players.map((player) => player.pigs.filter((pig) => !isDead(pig)).length)
      console.log(
        `${map} seed ${seed}: ${battle.outcome} after ${battle.turns} turns, ${Math.round(battle.battleSeconds)} s of battle; worst turn ${battle.worstOver.toFixed(1)} s past its clock; standing ${survivors.join(' v ')}`
      )
      expect(battle.outcome, `${map} seed ${seed}: a turn with no handover\n${battle.state}`).not.toBe(Outcome.Stalled)
      // exe: a standoff is the exe's own, docs/facts/computer-standoff.md; any
      // other battle nobody wins is a fault.
      expect(battle.outcome, `${map} seed ${seed}: no side won\n${battle.state}`).not.toBe(Outcome.Stalemate)
    })
  }
}
