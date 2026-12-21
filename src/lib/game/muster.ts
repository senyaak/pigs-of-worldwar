// Who a map fields: which sides play, whose names they wear, and where each
// pig is standing before the first frame runs.
//
// This was in `ui/battle.ts` — the dashboard deciding how many sides a battle
// has, which nation each one is, how many pigs it fields and what a pig's
// starting height is. None of that is a picture. It is here so that the same
// squads come out whoever is asking: the app that draws them, and a battle
// stepped with nothing drawing at all.
//
// Game space (Y-down) throughout.

import { finalArmy } from './finalArmy'
import type { FinalNames } from './finalArmy'
import { Game } from './game'
import type { PigSpawn } from './game'
import { rollLard } from './lardRoll'
import { LARD } from './nations'
import { DEFAULT_SEED, seeded } from './random'
import type { Random } from './random'
import type { Pig as RosterPig } from './roster'
import { battleSides } from './spawns'
import { careerMarkers } from './careerMarkers'
import { SHIPPED_PATCHES } from './patches'
import type { Patches } from './patches'
import type { OffField, SpawnPoint } from './spawns'
import type { Team } from './teams'
import { battleSetup } from './battleSetup'
import type { BattleSetup } from './battleSetup'
import { FIRST_FIELD_STATES } from './fieldConditions'
import { restingY } from './locomotion'
import { DropLift } from './parachute'
import { drawStarts, pigsPerSide, startList } from './multiPlayerFielding'
import type { PigsRow } from './multiPlayerFielding'
import { NO_FALLBACK } from './fallbackSpot'
import { existsForPlayers } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import type { TerrainQuery } from './terrain'
import type { BodyExtent } from './body'
import type { SetUpSide } from './multiPlayerSetup'
import type { ScoreGame } from './deathMatch'
import type { VoiceRotations } from './voiceRotations'

/**
 * How many sides a game of one player fields: the CAMPAIGN'S OWN and the
 * computer's, which is every marker that is not the player's
 * (lib/game/spawns.ts orders them that way). A MULTI-PLAYER battle fields
 * every side that was set up instead (`mapSquads`).
 */
export const SIDES_FIELDED = 2

export interface Squad {
  name: string
  pigNames: string[]
  /** Which nation this side wears — 0..6, the index `lib/game/nations.ts`
   * turns into a skin. The MAP does not decide it: the player's is the one
   * chosen at SELECT TEAM and the enemy's is the campaign's own schedule. */
  nation: number
  /** Each pig's VOICE, 1..9 — its place in the NATION'S OWN NAME LIST, which
   * is the exe's name-table identity (`[slot+2]`, 0x48263f): a name always
   * sounds the same, whoever is fielding it. A drafted pig, whose name is no
   * row of the table, falls back on its slot. `speech/pigs.md`. */
  pigVoices: number[]
  /** The nation each pig's name comes from: the side's own, but for Team
   * Lard's, off its name rows (lib/game/lardRoll.ts), and FINAL's ACEs. */
  pigOrigins: number[]
  /** The nation each pig WEARS: the side's own, but for FINAL's ACEs
   * (lib/game/finalArmy.ts). */
  pigNations: number[]
  spawns: PigSpawn[]
}

/** Where this name sits in its nation's nine — the identity, 1-based; the
 * slot's own number when the name is nobody's (a DRAFT). */
const voicesFor = (names: readonly string[], team: Team | undefined): number[] =>
  names.map((name, slot) => {
    const row = team ? team.pigNames.findIndex((one) => one === name) : -1
    return ((row >= 0 ? row : slot) % 9) + 1
  })

/**
 * The campaign's own side, fielded from the SAVE rather than from `fetext`:
 * the team's name as the player typed it, and the first `fieldedAt(position)`
 * pigs of the roster — each under its own name and CLASS, because a pig's
 * `rank` IS its class byte (lib/game/roster.ts, lib/game/ranks.ts). The
 * marker still says where a pig stands; the roster says who it is.
 */
export interface OwnSquad {
  name: string
  /** …and `rotations`, where each stands in its voice lines: not the
   * muster's business, but the battle's sound seeds itself off it so a
   * campaign pig picks up its lines where the last mission left them
   * (lib/game/voiceRotations.ts). */
  pigs: {
    name: string
    pigClass: number
    rotations: VoiceRotations
    /** Its name row's identity, the roster's `[slot+2]`: the voice is one
     * more (`speech/pigs.md`), whatever the name now reads. */
    identity: RosterPig['identity']
    /** The nation its name row comes from, the roster's (lib/game/roster.ts). */
    origin: RosterPig['origin']
  }[]
}

/**
 * How many PLAYERS the game has — **which is not how many sides it fields**,
 * and confusing the two dropped a whole campaign map's own squad.
 *
 * The campaign is one player against the computer, so it is 1. The number
 * beside it, `SIDES_FIELDED`, is 2 because two squads stand on the map; the
 * exe's own record filter asks the first question and never the second.
 */
export const PLAYERS = 1

/**
 * The records this many players actually get.
 *
 * A map does not place the same things in every game: the low byte of a
 * record's flags says which player counts it exists in. BOOM is the map that
 * shows it — one-player snipers and multiplayer grunts on the very same spots
 * (lib/formats/pog.ts).
 *
 * **ROAD is the map that proves the count has to be 1.** Measured over its
 * POG: its five scripted markers — the player's own side — carry low byte
 * 0x71, whose only player bit is the first, so asking for two players drops
 * every one of them. What was left was the enemy's two four-player markers,
 * and since no surviving side carried the scripted bit they were promoted to
 * OUR squad: mission 2 opened as a lone pair of pigs with nobody to fight. At
 * one player the same map fields 5 against 3, which is a mission. ROAD and
 * BOOM are the only two of the 59 that read differently either way.
 */
export function fielded(objects: MapObject[], players: number = PLAYERS): MapObject[] {
  return objects.filter((object) => existsForPlayers(object, players))
}

/**
 * How a pig opens the level: under a canopy from one of the exe's two heights,
 * inside something, or standing. Per MARKER, as the exe's loader does it
 * (parachute/drop-heights.md § Who passes the gate):
 *
 * - **The player's marker in a game of two to four players** (field 28 bit 0,
 *   `at.player`): it drops from the constructor's height whatever the marker
 *   says, and is not seated. The loader adds every pig of every player's team
 *   with the drop argument pushed as 1 (0x4A6462) and the start-inside
 *   argument as 0 (0x4A644C; `objects/getting-inside.md`: a multiplayer game
 *   seats nobody on the human sides).
 * - **The player's marker in a one-player game**: the marker's parachute bit,
 *   lifted by the loader's closing pass (0x4a6704, parachute/notes.md). The
 *   pass hands the bit to whichever pig was put on that marker (0x4A6759,
 *   0x4A6768), which is why the campaign's own roster keeps it. The cases
 *   where it does not — a `GEN` map (0x4A6322), DEMO MODE (0x4A5D5A) — the
 *   remake does not have.
 * - **A computer marker, at any number of players**: the same bit, handed to
 *   the pig's constructor (0x4A60C0, the call 0x4A6110), which lifts it 512
 *   lower (0x466FE4). On the shipped maps only MEDIX's records 26 and 27 carry
 *   it (`parachute/ai-drop.py`).
 *
 * Under the last two, a marker that puts its pig INSIDE (lib/game/startInside.ts)
 * keeps it off the canopy: `[exe]` no shipped marker carries both bit 5 of
 * field 28 and the parachute bit (`objects/getting-inside.md`,
 * `start-inside.py`), and a pig that is in a pillbox from the first frame has
 * nothing to fall from.
 *
 * **A computer marker whose pig starts OFF THE FIELD** (field 28 bit 6,
 * lib/game/spawns.ts `arrivalOf`) neither drops nor stands: it waits, and
 * comes in later (lib/game/battle/arrival.ts). Off the field wins over the
 * drop — the constructor's off-field arm ends in a jump past the lift
 * (0x466FE2, `parachute/drop-heights.md`). The bit reaches the constructor
 * through the computer's call 0x4A6110 only; all eighteen shipped markers
 * that carry it are the computer's (`start-inside.py`).
 */
const opening = (
  at: SpawnPoint,
  players: number
): { drop: DropLift | undefined; startsInside: boolean; offField: OffField | undefined } => {
  if (!at.player && at.startsOff !== null) return { drop: undefined, startsInside: at.startsInside, offField: at.startsOff }
  if (at.player && players > 1) return { drop: DropLift.Built, startsInside: false, offField: undefined }
  if (at.startsInside || !at.parachutes) return { drop: undefined, startsInside: at.startsInside, offField: undefined }
  return { drop: at.player ? DropLift.Pass : DropLift.Built, startsInside: false, offField: undefined }
}

/**
 * Where a pig that drops is BUILT: on its marker, at the marker's own height.
 * Every lift of the opening is above the y the body was built at, read back —
 * the constructor's arm (0x466FF7..0x46701B) and the loader's pass (0x4a67a6,
 * `parachute/notes.md`) alike — and the body is built at the marker's x, y and
 * z (0x466F87..0x466F99, `parachute/drop-heights.md`;
 * `objects/multi-player-fielding.md`, 0x4A644C). So a marker on a tower drops
 * its pig from over the tower, not from over the ground under it.
 *
 * Nothing for a pig that stands: `musterGame` stands it on the ground.
 */
const builtAt = (at: SpawnPoint, drop: DropLift | undefined): number | undefined =>
  drop === undefined ? undefined : at.y

/**
 * The squads for a map, and ONLY what the map has: one side per set of spawn
 * markers, each pig standing on the marker that named its class.
 *
 * A skirmish arena carries four sides of five, of which the first two are
 * taken, and a campaign map two. CAMP fields one side of one pig, because the
 * training ground is one pig — there is no filling in, and a map that carries
 * no markers cannot be played, which is the empty list.
 *
 * `own` is the campaign's squad off the SAVE, and it replaces side 0's names
 * AND classes — side 0 is the player's, because `battleSides` orders the side
 * carrying the map's player bit first. In a game of one it also decides which
 * of the side's markers each of its pigs stands on: one of its career
 * (lib/game/careerMarkers.ts). Without it every side is dressed from
 * `fetext`, which is what the console gets, each pig on its own marker.
 *
 * `setUp` is a MULTI-PLAYER game's sides as their PLAYER screens left them
 * (lib/game/multiPlayerSetup.ts), computer sides included, two to four of
 * them: every one takes the field (0x4A634F..0x4A64DA), with its slots 0, 1, …
 * in order under its own nation, names and classes (0x4A6390..0x4A64C3), as
 * many as FIELD CONDITIONS' PIGS row gives a side (`pigsPerSide`), each on a marker
 * of its own side's drawn at random (lib/game/multiPlayerFielding.ts). A map
 * with too few markers for that is the empty list, as a map with none is.
 *
 * `players` is how many the game is for: it decides who drops in as the level
 * opens (`opening`).
 *
 * `random` rolls a Team Lard side's name rows, as the launch does
 * (0x41A423, lib/game/lardRoll.ts), and draws a MULTI-PLAYER game's markers
 * (0x4A63AF..0x4A6407).
 *
 * `final` is the last mission's names, on that map alone: its computer side is
 * written over with them (lib/game/finalArmy.ts).
 *
 * `patches` says whether the career markers' ranks are walked the way the exe
 * walks them or the way it was written to (lib/game/patches.ts, `careerRanks`).
 */
export function mapSquads(
  objects: MapObject[],
  teams: Team[],
  nations: readonly number[],
  own?: OwnSquad,
  players: number = PLAYERS,
  random: Random = seeded(DEFAULT_SEED),
  final: FinalNames | null = null,
  setUp: MultiPlayerSides | null = null,
  patches: Pick<Patches, 'careerRanks'> = SHIPPED_PATCHES
): Squad[] {
  if (setUp !== null && setUp.sides.length > 0) return setUpSquads(objects, setUp, players, random)
  const sides = battleSides(objects, SIDES_FIELDED)
  /** The marker says where a pig stands; `pigClass` says what stands there.
   * `on` is the marker it stands on when the one-player pass moved it there:
   * its position and its two bits, and nothing else (`careerMarkers` below). */
  const standing = (at: SpawnPoint, pigClass: SpawnPoint['pigClass'], on: SpawnPoint = at): PigSpawn => {
    const opens = opening(on, players)
    return {
      x: on.x,
      z: on.z,
      y: builtAt(on, opens.drop),
      heading: at.heading,
      pigClass,
      listed: at.listed,
      fallback: at.fallback,
      record: at.record,
      ...opens
    }
  }
  return sides.map((side, index) => {
    // Which NATION fields this side is handed in, campaign side first — the
    // map only says where the pigs stand. A nation past the six playable ones
    // (Team Lard, the last mission) has no `fetext` block, so the names fall
    // back on the side's own order.
    const nation = nations[index] ?? index
    if (index === 0 && own && own.pigs.length > 0) {
      // How many go out is the roster's count against the map's markers,
      // whichever is shorter — one on the training ground, three at ESTU,
      // five from then on (lib/game/missions.ts, `fieldedAt`).
      const pigs = side.slice(0, own.pigs.length)
      const roster = own.pigs.slice(0, pigs.length)
      const names = roster.map((pig) => pig.name)
      // …and in a game of one, the loader's pass moves each pig onto a marker
      // of its career (lib/game/careerMarkers.ts, 0x4A64E5..0x4A6802). It
      // writes the pig that marker's position, its inside bit and its
      // parachute bit (0x4A6704..0x4A6802), and nothing else: the facing, the
      // record and its fallback spot stay those of the marker the pig was
      // built on, in file order (0x4A5E2F..0x4A6224). With more players the
      // pass is not run (0x4A633A).
      const onto =
        players === 1
          ? careerMarkers(pigs.map((at) => at.pigClass), roster.map((pig) => pig.pigClass), patches)
          : pigs.map((_, slot) => slot)
      return {
        name: own.name,
        nation,
        pigNames: names,
        // The ROSTER's own row: a pig speaks with its identity's voice in its
        // origin's tongue, as the exe reads `[slot+2]` and `[slot+3]`
        // (`speech/pigs.md`) — the same voice a renamed pig or a draft has
        // always had, and a Team Lard pig its row's
        // (`frontend/mardy-pigs.md` § The pigs).
        pigVoices: own.pigs.slice(0, pigs.length).map((pig) => pig.identity + 1),
        pigOrigins: own.pigs.slice(0, pigs.length).map((pig) => pig.origin),
        pigNations: names.map(() => nation),
        // The CLASS is the pig's own rank, not the marker's; where it stands
        // is the marker the pass moved it onto.
        spawns: pigs.map((at, slot) => standing(at, roster[slot].pigClass, pigs[onto[slot]]))
      }
    }
    const team = teams[nation] ?? teams[index] ?? teams[0]
    const pigs = side.slice(0, team.pigNames.length)
    const names = team.pigNames.slice(0, pigs.length)
    const lard = nation === LARD ? rollLard(random) : null
    const voices = lard ? lard.map((row) => row.identity + 1) : voicesFor(names, team)
    const rolled = names.map((name, slot) => ({ name, voice: voices[slot], origin: lard?.[slot].nation ?? nation, nation }))
    const slots = final && !side.some((at) => at.player) ? finalArmy(rolled, nations[0] ?? 0, final) : rolled
    return {
      name: team.name,
      nation,
      pigNames: slots.map((slot) => slot.name),
      pigVoices: slots.map((slot) => slot.voice),
      pigOrigins: slots.map((slot) => slot.origin),
      pigNations: slots.map((slot) => slot.nation),
      spawns: pigs.map((at) => standing(at, at.pigClass))
    }
  })
}

/** A MULTI-PLAYER game's sides as their PLAYER screens left them, and FIELD
 * CONDITIONS' PIGS row, which says how many pigs each fields
 * (lib/game/multiPlayerFielding.ts, `pigsPerSide`). */
export interface MultiPlayerSides {
  sides: readonly SetUpSide[]
  pigs: PigsRow
}

/**
 * A MULTI-PLAYER game's sides on a listed level, every one of them: side 0's
 * pigs, then side 1's, … (0x4A634F..0x4A64DA), each on the marker the draw
 * gave its slot (lib/game/multiPlayerFielding.ts).
 *
 * Each pig is the pass's own `AddPig` (0x4A649A), not a marker's: it is built
 * into the pig list in that order, after the map's loop, and is handed neither
 * a marker's fallback spot (0x4A61B2..0x4A6224) nor its command (0x4A62A7),
 * which the loop gives the pig it builds. It drops in and starts inside
 * nothing (`opening`, 0x4A644C, 0x4A6462).
 */
function setUpSquads(objects: MapObject[], setUp: MultiPlayerSides, players: Game['playerCount'], random: Random): Squad[] {
  const { sides } = setUp
  const drawn = drawStarts(startList(objects), sides.length, pigsPerSide(sides.length, setUp.pigs), random)
  if (drawn === null) return []
  let built = 0
  return sides.map((mine, side) =>
    setUpSquad(
      mine,
      drawn[side].map((at, slot) => {
        const opens = opening(at, players)
        return {
          x: at.x,
          z: at.z,
          y: builtAt(at, opens.drop),
          heading: at.heading,
          pigClass: mine.pigs[slot].rank,
          listed: built++,
          fallback: NO_FALLBACK,
          ...opens
        }
      })
    )
  )
}

/**
 * One MULTI-PLAYER side on the field: its first pigs, one for each of `spawns`,
 * under its own nation, names and classes (0x4A6390..0x4A64C3) — a listed
 * level's markers or a generated level's drop (lib/game/generated/fielding.ts).
 */
export function setUpSquad(mine: SetUpSide, spawns: PigSpawn[]): Squad {
  const pigs = mine.pigs.slice(0, spawns.length)
  return {
    name: mine.name,
    nation: mine.nation,
    pigNames: pigs.map((pig) => pig.name),
    // The voice is the name's row + 1 (`speech/pigs.md`, 0x482520).
    pigVoices: pigs.map((pig) => pig.identity + 1),
    pigOrigins: pigs.map((pig) => pig.origin),
    pigNations: pigs.map(() => mine.nation),
    spawns
  }
}

/**
 * What a map fields for a game of this many players: the records that exist
 * in it (`fielded`) and the squads off those records (`mapSquads`), asked with
 * ONE count. The battle hands in its own — 1 for the campaign, what the
 * MULTI-PLAYER screen fields for a skirmish (lib/game/multiPlayerSlots.ts,
 * `fielded`) — and the loader asks that same `[0x5206F0]` both for which
 * records it builds (0x4a58cb) and for who drops in (`opening`).
 */
export function fieldMap(
  objects: MapObject[],
  teams: Team[],
  nations: readonly number[],
  own: OwnSquad | undefined,
  players: number,
  random?: Random,
  final: FinalNames | null = null,
  setUp: MultiPlayerSides | null = null,
  patches: Pick<Patches, 'careerRanks'> = SHIPPED_PATCHES
): { objects: MapObject[]; squads: Squad[] } {
  const placed = fielded(objects, players)
  return { objects: placed, squads: mapSquads(placed, teams, nations, own, players, random, final, setUp, patches) }
}

export interface MusterParts {
  squads: Squad[]
  /** Which map this is: a turn's length is the LEVEL's, not a constant — 99
   * seconds on the training ground (lib/game/turns.ts). */
  map: string
  ground: TerrainQuery
  /**
   * How big a pig of this class is, measured off its own art
   * (lib/game/body.ts).
   *
   * Passed in because the measurement comes from the MODEL, and which models an
   * install has is not the rules' business — but the number is: every blow asks
   * how tall a pig is, and it used to ask the mesh.
   */
  bodyOf: (pigClass: number) => BodyExtent
}

/**
 * The battle's own state, ready to be stepped.
 *
 * A pig arrives KNOWING where it stands and how big it is: its soles on the
 * ground its marker sits on — or, for one that drops, on its marker
 * (`builtAt`) — and its body off its art. `players` is how many
 * the game is for — one for the campaign, what the MULTI-PLAYER screen fields
 * for a skirmish — and picks the record each pig is built from
 * (lib/game/classRecords.ts). `secondLap` is the campaign's, which the battle
 * setup hands the computer (`Game.secondLap`), and
 * `scoreGame` a DEATH MATCH's (`Game.scoreGame`). `setup` is what the battle's
 * setup takes from FIELD CONDITIONS — the turn's length, HEALTH, SUDDEN DEATH
 * and SELECT PIG (lib/game/battleSetup.ts); left out, the rows' first-time
 * states.
 */
export function musterGame(
  parts: MusterParts,
  players: number = PLAYERS,
  secondLap = false,
  scoreGame: ScoreGame | null = null,
  setup: BattleSetup = battleSetup(FIRST_FIELD_STATES, players, parts.map)
): Game {
  const { squads, ground, bodyOf } = parts
  return new Game({
    players: squads.map((squad) => ({
      name: squad.name,
      nation: squad.nation,
      pigNames: squad.pigNames,
      pigVoices: squad.pigVoices,
      pigOrigins: squad.pigOrigins,
      pigNations: squad.pigNations
    })),
    spawns: squads.flatMap((squad) =>
      squad.spawns.map((at) => ({
        ...at,
        y: at.y ?? restingY(ground, at.x, at.z),
        body: bodyOf(at.pigClass ?? 0)
      }))
    ),
    turnSeconds: setup.turnSeconds,
    selectPig: setup.selectPig,
    health: setup.health,
    suddenDeath: setup.suddenDeath
  }, players, secondLap, scoreGame)
}
