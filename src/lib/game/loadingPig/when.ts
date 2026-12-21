// WHEN THE LOAD SCREEN RUNS, and which nation's grunt crosses it
// (`[exe]` pigmap/load-screen.md § Where it is called, § Which nation).
//
// Pure: numbers in, answers out. The chance is the caller's — `rand()` rolls,
// handed in.

import { CrossingBranch } from './crossing'
import { LARD } from '../nations'

/** The map id of the training ground: every gate on the load screen asks
 * `[0x520700] == 10` (pigmap/notes.md § The pre-mission chain). */
export const TRAINING_GROUND_ID = 10

/** What runs before a mission: the picture branch over the world map, the dim
 * and then the zero branch, or nothing. */
export enum BeforeMission {
  WorldMap = 'worldMap',
  Dimmed = 'dimmed',
  None = 'none'
}

/**
 * Before a mission (0x47E05C..0x47E06B, 0x47E8AC..0x47E8CA): a game of more
 * than one player shows none; the training ground gets the dim (0x4820E0)
 * and the zero branch; any other one-player mission the world map.
 */
export function beforeMission(players: number, mapId: number): BeforeMission {
  if (players !== 1) return BeforeMission.None
  return mapId === TRAINING_GROUND_ID ? BeforeMission.Dimmed : BeforeMission.WorldMap
}

/**
 * After a battle, before the debrief (0x47E588): the zero branch over its last
 * frame — unless the game is being quit (`[g+1]`). DEMO MODE (`[g+0x488]`) is
 * not a mode the remake has.
 */
export function afterBattle(quitting: boolean): CrossingBranch | null {
  return quitting ? null : CrossingBranch.Over
}

/**
 * After a battle, first of all, the dim (0x4820E0, called at 0x47E481): the
 * battle's last picture darkens over twenty frames — unless the game is being
 * quit (`[g+1]`, 0x47E47C). The crossing then runs over the dimmed screen.
 */
export function dimAfterBattle(quitting: boolean): boolean {
  return !quitting
}

/** On the way back to the front end after the debrief, the films or none
 * played (0x47E7DC..0x47E809): the picture branch over `pigbkpc1`. */
export const BACK_TO_FRONTEND_PICTURE = 'pigbkpc1'

/** How many nations `rand() % 6` picks among: Lard is never rolled. */
const ROLLED = 6
/** How many skins there are to step through, Lard the last (0x47FD2F..
 * 0x47FD5D wraps 6 → 0). */
const SKINS = LARD + 1

/**
 * Which SKIN the grunt wears (0x47FCDD..0x47FD5D): `rand() % 6`, or the
 * player's own in a one-player game not being quit; then stepped up, Lard
 * included and wrapping to British, past every skin whose word in `[g+0x45C]`
 * is 0. `own` is the player's skin or null; `present[s]` whether skin s is
 * loaded.
 */
export function pickSkin(roll: number, own: number | null, present: readonly boolean[]): number {
  let skin = own ?? roll % ROLLED
  for (let tries = 0; tries < SKINS && !present[skin]; tries++) skin = (skin + 1) % SKINS
  return skin
}

/**
 * Which skins are loaded (`[g+0x45C]`, display-overlay.md § Which skin): after
 * a battle, its teams' — and Lard's, whose word the clear never reaches
 * (three dwords, skins 0..5, 0x486047..0x486058), so the front end's load of
 * all seven left it set. On the front end, all seven.
 */
export function presentAfterBattle(teamSkins: readonly number[]): boolean[] {
  return Array.from({ length: SKINS }, (_, skin) => skin === LARD || teamSkins.includes(skin))
}
export const ALL_PRESENT: readonly boolean[] = Array.from({ length: SKINS }, () => true)

/** The side a crossing takes: `rand() % 2` odd (0x48015D..0x480172,
 * 0x48038C..0x48039D). */
export const oddSide = (roll: number): boolean => roll % 2 === 1
