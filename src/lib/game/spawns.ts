// Where a map puts its pigs — read from its own .POG rather than searched
// for. Pure, like the rest of lib/game: it takes parsed records.
//
// The `*_ME` records are the spawn markers (lib/formats/pog.ts). Three
// fields of each one matter here:
//
// - `type` is the pig CLASS, and the marker's NAME is the class group it
//   belongs to: GR_ME is always 0, HV_ME is 1/2/3, ME_ME is 11/12/13,
//   SB_ME 10, SN_ME 8, SP_ME 9, CO_ME 4, SA_ME 5, LE_ME 14, AC_ME 16 —
//   the class list `gtext` holds from index 63.
// - `flags`' HIGH byte is the side, one bit each: 0x100, 0x200, 0x400,
//   0x800, 0x1000, 0x2000. Six of them. It says which PLAYER a marker is for:
//   the skirmish arenas carry four sides of five. A computer marker's bit is
//   read by nothing (`spawnTeams`), which is how FINAL spreads one enemy over
//   five of them. It is the same byte the disassembly calls the marker's `+0x3B`
//   team bitmask (`army/skins.md`) — field 13 is the u16 at record offset 0x3A,
//   so its high byte IS 0x3B, and the two readings are one.
//   **It is a SLOT and not a nation**, which this file used to say it
//   was: DEVI carries sides 2 and 4 and OASIS 1 and 5, with no side 0 on
//   either, and both are campaign maps a British player plays. Who wears what
//   is decided by the save, not by the map (lib/game/nations.ts).
// - field 28's bit 0 says the marker belongs to the CAMPAIGN'S OWN side —
//   the player's. `Map::Load` (0x4A5D2A) branches on it before anything else
//   and hands those markers to team 0; everything else goes to the AI. Exactly
//   one side per campaign map carries it (an arena's every side does), and on
//   DEVI that side is 4 and on OASIS 5, which is what makes it the answer
//   rather than "the lowest bit".
// - `yaw` is a real facing: 62 markers of 772 sit at zero and the rest are
//   spread right round.

import { parachutesIn } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import { fallbackOf } from './fallbackSpot'
import type { Fallback } from './fallbackSpot'
import type { Game } from './game'
import { PIG_HALF } from './pigBox'
import { HEIGHT_SCALE } from './terrain'

export interface SpawnPoint {
  x: number
  z: number
  /**
   * Where the soles of a pig standing on the marker are, game space (Y-down).
   * The marker stores the body's CENTRE (record +0x22, kept at 0x4A5F53 and
   * built into the body at 0x466F92, `objects/multi-player-fielding.md`,
   * `parachute/drop-heights.md`), and a standing pig's centre is 160 over
   * what it stands on (`movement/collision-box.md` § Where the box stands),
   * so the soles are 160 under it. Most markers sit on the ground; BOOM's
   * side 0 and 1 markers sit on its watchtowers.
   */
  y: number
  /** Facing, radians in the game's own space. */
  heading: number
  /** Side, 0..5, from the one flag bit that is set. A SLOT, not a nation. */
  team: number
  /** Whether this marker is the campaign's own side — the player's squad. */
  player: boolean
  /** Class index — Grunt 0, Gunner 1, … (gtext 63 up). */
  pigClass: number
  /** The marker's own name, e.g. `GR_ME`: the class GROUP. */
  marker: string
  /** Whether this pig DROPS IN under a canopy rather than starting on the
   * ground — flags bit 6, and on a campaign map it is the player's side
   * that carries it (lib/formats/pog.ts, lib/game/parachute.ts). */
  parachutes: boolean
  /** Whether this marker's pig opens the level INSIDE the nearest building or
   * vehicle — field 28's bit 5 (lib/game/startInside.ts). */
  startsInside: boolean
  /** Whether this marker's pig starts OFF THE FIELD — field 28's bit 6 — and
   * the handover it comes in on (`arrivalOf`); null for a pig that stands. */
  startsOff: OffField | null
  /** Its place among the map's markers, file order: where its pig stands in
   * the pig list (lib/game/game.ts, `Game.pigList`). */
  listed: number
  /** The map script's fallback spot `Map::Load` gives its pig
   * (lib/game/fallbackSpot.ts, `fallbackOf`). */
  fallback: Fallback
  /** The marker's own record id: its pig carries the marker's command
   * (lib/game/game.ts, `PigSpawn.record`). */
  record: MapObject['id']
}

/** A record is a spawn marker exactly when its name ends this way — and
 * those are precisely the names with no model in the map's archive. */
export const isSpawnMarker = (object: MapObject): boolean => object.name.endsWith('_ME')

/** How many sides the flags word can name. */
export const MAX_TEAMS = 6

const TEAM_SHIFT = 8

/** The field whose bit 0 marks the campaign's own side (record byte 0x58). */
const SCRIPTED_FIELD = 28

/**
 * Whether a marker belongs to the side the campaign plays — the exe's
 * `pog->w[0x58] & 1`, tested at 0x4A5D2A before the side bits are looked at.
 */
export const isPlayerSpawn = (object: MapObject): boolean => (object.fields[SCRIPTED_FIELD] & 1) !== 0

/** Field 28's bit that says the marker's pig starts inside something. */
const STARTS_INSIDE = 0x20

/**
 * Whether a marker's pig starts the level inside the nearest building or
 * vehicle — `[exe]` `objects/getting-inside.md`: `Map::Load` saves bit 5 of
 * the same field 28 (0x4A5D0F) and it becomes the pig's `[+0x3C0]`, for the
 * machine's markers through the pig's constructor (0x466B14) and for the
 * player's through the pass at 0x4A6768. Twenty markers on eight shipped maps
 * carry it (`start-inside.py`).
 */
export const startsInsideAt = (object: MapObject): boolean =>
  (object.fields[SCRIPTED_FIELD] & STARTS_INSIDE) !== 0

/** Field 28's bit that says the marker's pig starts off the field. */
const STARTS_OFF_FIELD = 0x40
/** The field that holds the handover an off-field pig comes in on. */
const ARRIVAL_FIELD = 29

/**
 * A pig that starts off the field: when it is let in. `arrives` is the
 * handover count `[game+0x40C]` it waits for — the exe's `[pig+0x3A2]` — or
 * null for one that never comes in, the constructor's 0xFFFF (0x466DFC) left
 * standing by a field 29 of nought (0x4A6154..0x4A6157).
 */
export interface OffField {
  arrives: Game['handovers'] | null
}

/**
 * Whether a marker's pig starts OFF THE FIELD, and when it comes in —
 * `[exe]` `objects/getting-inside.md`: bit 6 of field 28 is the constructor's
 * fifth argument for a computer marker (0x4A5CF9..0x4A5D04, the call
 * 0x4A6110; `parachute/drop-heights.md` § Who passes the gate), and field 29
 * is written into `[pig+0x3A2]` when it is not nought (0x4A6150..0x4A6159,
 * `objects/pog-format.md`). Eighteen computer markers on seven maps carry it
 * (`start-inside.py`).
 */
export const arrivalOf = (object: MapObject): OffField | null => {
  if ((object.fields[SCRIPTED_FIELD] & STARTS_OFF_FIELD) === 0) return null
  const arrives = object.fields[ARRIVAL_FIELD]
  return { arrives: arrives === 0 ? null : arrives }
}

/** Which side a marker belongs to, or -1 if it names none. */
export function spawnTeam(object: MapObject): number {
  const bits = (object.flags >> TEAM_SHIFT) & ((1 << MAX_TEAMS) - 1)
  if (bits === 0) return -1
  // One bit per side, and no shipped marker sets two; the lowest wins if
  // one ever does.
  for (let team = 0; team < MAX_TEAMS; team++) if (bits & (1 << team)) return team
  return -1
}

/** Every spawn marker on a map, in file order. */
export function mapSpawns(objects: MapObject[]): SpawnPoint[] {
  const spawns: SpawnPoint[] = []
  for (const object of objects) {
    if (!isSpawnMarker(object)) continue
    const team = spawnTeam(object)
    if (team < 0) continue
    spawns.push({
      x: object.x,
      z: object.z,
      // Y-down, as every record's height is read (lib/game/obstacles.ts).
      y: -object.y * HEIGHT_SCALE + PIG_HALF[1],
      // Half a turn on from the marker's yaw, and the half turn belongs to
      // the MARKER — that is settled, not open.
      //
      // The derivation says it should be `yaw` outright: a marker is a POG
      // record, the engine turns every record by one yaw about the vertical
      // (exe 0x4a5bd5 pushes field 5 and no other angle), so a marker asks
      // for `yaw - π/2` like any prop — the turn CAMP's iron gate settled —
      // and a pig's mesh is turned `heading + PIG_HEADING_OFFSET`, which is
      // `heading - π/2`. Same rule, so heading = yaw. Tried; the pig spawns
      // facing backwards.
      //
      // So one of the two is half a turn out, and PLAY separates them: a
      // driven pig walks the way it is facing, which is exactly what
      // `PIG_HEADING_OFFSET` aims. The offset is right. Nothing but the
      // pig's starting position and facing was ever in question, and a
      // marker's stored yaw simply does not mean what a prop's does.
      heading: object.yaw + Math.PI,
      team,
      player: isPlayerSpawn(object),
      pigClass: object.type,
      marker: object.name,
      parachutes: parachutesIn(object),
      startsInside: startsInsideAt(object),
      startsOff: arrivalOf(object),
      listed: spawns.length,
      fallback: fallbackOf(object),
      record: object.id
    })
  }
  return spawns
}

/**
 * The sides to field, at most `most` of them: whatever the map has, in
 * `spawnTeams`' order, and nothing else. A map with no markers comes back empty
 * and is not a map anything can be played on.
 *
 * There is no filling in. CAMP fields ONE side of ONE pig because that is
 * what the training ground is, and a fabricated opponent would be a lie
 * about the map.
 */
export function battleSides(objects: MapObject[], most: number): SpawnPoint[][] {
  return spawnTeams(objects).slice(0, most)
}

/**
 * The sides: **the players' own first**, one per side bit in bit order, then
 * **the computer's, every other marker on the map in ONE side**, file order.
 *
 * `[exe]` A computer marker's pig goes to the first side of the team list that
 * is the computer's and takes that side's next roster slot
 * (0x4A6052..0x4A6110); the side bits are not read on that path
 * (`army/final-army.md` § 2). FINAL is the one shipped map it shows on: its
 * gunner and five ACEs lie across five bits and are one army. Everywhere else
 * the computer's markers carry a single bit.
 *
 * The order decides who wears what: the player's squad is whichever side
 * carries the scripted bit, and on two shipped maps that is not the lowest.
 */
export function spawnTeams(objects: MapObject[]): SpawnPoint[][] {
  const players = new Map<number, SpawnPoint[]>()
  const computer: SpawnPoint[] = []
  for (const spawn of mapSpawns(objects)) {
    if (spawn.player) players.set(spawn.team, [...(players.get(spawn.team) ?? []), spawn])
    else computer.push(spawn)
  }
  const own = [...players.entries()].sort((a, b) => a[0] - b[0]).map(([, list]) => list)
  return computer.length > 0 ? [...own, computer] : own
}
