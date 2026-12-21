// A NETWORK game's own army: each machine sets up only its own side on the
// PLAYER screen, record 34 (`frontend/network-lobby.md` § The PLAYER screen in
// a network game, in the disasm repo).
//
// - Hosting or joining makes the sides afresh and sets the first two nations
//   to −1 (0x42E8AD..0x42E8D3), so the screen dresses the side on entry.
// - With a game held the entry marks no nation taken and draws `rand() % 6` at
//   once (0x42D1CC..0x42D216): any of the six.
// - CHANGE TEAM marks the nations the OTHER players' teams hold, as their
//   player data says, and steps to the next one not marked
//   (0x42B8BF..0x42B958).
// - On NETWORK: PLAYERS a nation another player has moves on (0x42EF4D), the
//   team named for it through 0x42A080, the kept nation left as it was.
//
// Pure: a side and the others' nations in, a side out.

import type { Player } from '../game'
import { NATIONS } from '../nations'
import type { Random } from '../random'
import { FIELDED } from '../roster'
import { FIRST_RANKS, below, dress, newSides } from '../multiPlayerSetup'
import type { SetUpSide } from '../multiPlayerSetup'
import { SlotState } from '../multiPlayerSlots'
import type { Team } from '../teams'
import { apartFrom } from './lobby'

/** Hosting or joining: this machine's side made afresh, not yet dressed
 * (`Team::Create`, 0x42E8AD..0x42E8C6). */
export const freshSide = (teams: readonly Team[], random: Random): SetUpSide =>
  newSides([SlotState.Player], teams, random)[0]

/** The PLAYER screen opens on this machine's side: the first time, its ranks,
 * any nation of the six and new names; after that, nothing. */
export function openOwnSide(side: SetUpSide, teams: readonly Team[], random: Random): SetUpSide {
  if (side.visited) return side
  const nation = below(random, NATIONS)
  const ranked = {
    ...side,
    visited: true,
    picked: nation,
    pigs: side.pigs.map((pig, slot) => ({ ...pig, rank: FIRST_RANKS[slot] }))
  }
  return dress(ranked, nation, teams, FIELDED, random)
}

/** CHANGE TEAM in a network game: the next nation after the kept one that no
 * other player's team holds (0x42B935..0x42B958). */
export function changeOwnTeam(
  side: SetUpSide,
  others: readonly Player['nation'][],
  teams: readonly Team[],
  random: Random
): SetUpSide {
  let nation = side.picked
  let tries = 0
  do nation = (nation + 1) % NATIONS
  while (others.includes(nation) && ++tries < NATIONS)
  return dress({ ...side, picked: nation }, nation, teams, FIELDED, random)
}

/** On NETWORK: PLAYERS: this side moved off a nation another player has, its
 * team and its pigs not renamed by hand named for the new one (0x42A080). */
export function keepApart(
  side: SetUpSide,
  others: readonly Player['nation'][],
  teams: readonly Team[],
  random: Random
): SetUpSide {
  const nation = apartFrom(side.nation, others)
  return nation === side.nation ? side : dress(side, nation, teams, FIELDED, random)
}
