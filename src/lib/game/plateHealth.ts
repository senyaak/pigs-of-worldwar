// THE HEALTH ON A PIG'S NAME PLATE: whose it is, who shows it, and the one
// battle that shows nobody's (`scanner/name-plate.md` in the disasm repo).
//
// Pure, like the rest of lib/game.

import type { Game, Pig } from './game'
import { campaignPosition } from './missions'
import type { PigShot } from './snapshot'

/**
 * Whether the plates of this battle carry a heart, a number or RIP: not in a
 * game of one player at campaign position 0, BOOT CAMP, where a plate is the name
 * alone (0x45A805..0x45A815). The test is the campaign's position and not the
 * map's ground: the remake's own PROVING GROUND is outside the campaign and keeps
 * them.
 */
export const platesShowHealth = (players: Game['playerCount'], map: string): boolean =>
  players !== 1 || campaignPosition(map) !== 0

/**
 * The whole points a pig's plate reads: its own, or the mount's it is in
 * (0x45A761, 0x45A7AC..0x45A7BF, 0x45A7CC..0x45A7DF). Both are `[+0x4C] >> 7`, so
 * the 128ths are dropped downward.
 */
export const plateHealth = (pig: Pick<Pig, 'health'>, housing: PigShot['housing']): number =>
  Math.floor(housing === null || housing.health === null ? pig.health : housing.health / 128)

/** Whether a pig has a plate as far as its mount goes: of those inside one, only
 * the first (0x459BC9..0x459C0F). */
export const platedInside = (housing: PigShot['housing']): boolean => housing === null || housing.first
