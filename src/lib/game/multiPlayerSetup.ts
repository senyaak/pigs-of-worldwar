// THE SIDES OF A MULTI-PLAYER GAME AS THEY ARE SET UP: each one's nation, team
// name and pigs, which the PLAYER screen (record 34) shows and changes one side
// after another (`frontend/multi-player-setup.md` in the disasm repo).
//
// - DONE makes the sides afresh (`Team::Create`, 0x42C061..0x42C086).
// - The first time a side's screen opens it is dressed: the six ranks of its
//   slots, a nation no earlier side has and new names (0x42D130..0x42D216). The
//   next visits leave it as it was, and so does a battle between them
//   (0x427116..0x42714D).
// - CHANGE TEAM steps the nation, CHANGE RANKS a pig's class, and RENAME TEAM
//   and the pig menu write names and places.
//
// **Which draw decides a side's nation**: `Math.floor(random() * 6)`, the
// exe's `rand() % 6`, drawn again until no EARLIER side has it
// (0x42D1F8..0x42D20B). It is the front end's own roll and not the battle's:
// the caller hands in its source, and the battle is told the answer.
//
// Pure: sides and a roll in, sides out. Nothing handed in is written to.

import type { Game, Player } from './game'
import { rollSlot } from './nameRoll'
import { NATIONS } from './nations'
import type { Random } from './random'
import { SlotState } from './multiPlayerSlots'
import type { SidePlayedBy } from './multiPlayerSlots'
import { FIELDED, SQUAD_SIZE } from './roster'
import type { Pig as RosterPig } from './roster'
import type { Team } from './teams'

/** A side's place in team order. */
export type SideNumber = number
/** A pig's place in its side, 0..4 on the screen. */
export type PigSlot = number

/** One pig as it is set up. */
export interface SetUpPig {
  name: RosterPig['name']
  /** Which of its nation's nine it is: its voice. */
  identity: RosterPig['identity']
  /** Its portrait: the identity, but for a Team Lard pig its row's
   * (lib/game/nameRoll.ts). */
  face: RosterPig['face']
  /** The nation that name and voice came from. A pig renamed by hand keeps it
   * when CHANGE TEAM gives the side another (`speech/pigs.md`). */
  origin: Player['nation']
  rank: RosterPig['rank']
  /** What the board prints of it: the missions it has played and its kills.
   * 0 on a side DONE made: a game of more teams than one always rolls back
   * (0x482BC2..0x482BF0). The campaign's army after its stop has its own
   * (lib/game/campaignStop.ts). */
  missions: RosterPig['missions']
  score: RosterPig['score']
  /** Whether the slot holds it, the slot's byte `+0x00`. Only a pig the
   * campaign lost for good leaves its slot empty (lib/game/campaignStop.ts). */
  here: boolean
}

/** What `Pig::Init` (0x482210) and `Team::Create` (0x4826C5) leave in a slot
 * beside the name and the class: no record, and a pig in it. */
export const NEW_PIG: Pick<SetUpPig, 'missions' | 'score' | 'here'> = { missions: 0, score: 0, here: true }

export interface SetUpSide {
  playedBy: SidePlayedBy
  nation: Player['nation']
  /**
   * The nation the screen keeps for the side, `[0x4C1F58 + 4·side]`: what
   * the first visit picked and CHANGE TEAM steps (0x42D20F, 0x42B951), and
   * what a later side may not take. It is the team's own nation but after a
   * MARDY PIGS, which makes the team Lard and leaves this as it was
   * (`frontend/mardy-pigs.md` § The multi-player PLAYER screen). `NOBODY`
   * until the side's screen first opens (0x42D19C).
   */
  picked: Player['nation']
  name: Player['name']
  /** All eight the record holds. Five are shown and fielded; the other three
   * still take their names out of the nine (0x482559..0x482579). */
  pigs: SetUpPig[]
  /** Which of the five SLOTS was renamed by hand (`0x51A878 + 5·side + slot`).
   * It is the slot's and not the pig's: SWAP POSITION leaves it behind, the
   * exe's own defect (docs/facts/exe-fixes.md). */
  renamed: boolean[]
  /** Whether its screen has opened once, which is when it is dressed. */
  visited: boolean
}

/** The classes a side starts with, slots 0..7: COMMANDO, GUNNER, SCOUT, SAPPER,
 * GRUNT, and three COMMANDOs nobody sees (0x4D2A30, by 0x450B20). */
export const FIRST_RANKS: readonly SetUpPig['rank'][] = [4, 1, 8, 5, 0, 4, 4, 4]

/** What LEFT and RIGHT step a pig through: COMMANDO, GUNNER, SCOUT, SAPPER,
 * ORDERLY, GRUNT, and round (0x42B7C6..0x42B812). */
export const RANKS_OFFERED: readonly SetUpPig['rank'][] = [4, 1, 8, 5, 11, 0]

/** `rand() % n`. */
export const below = (random: Random, n: number): number => Math.floor(random() * n)

/**
 * The name roller (0x482520): pig `slot` of a side of this nation, with a name
 * none of the other seven has (lib/game/nameRoll.ts).
 */
function rollName(pigs: readonly SetUpPig[], slot: PigSlot, nation: Player['nation'], team: Team, random: Random): SetUpPig {
  const row = rollSlot(nation, pigs.map((pig) => pig.identity), slot, random)
  return { ...pigs[slot], name: team.pigNames[row.name], identity: row.identity, face: row.face, origin: row.nation }
}

/** A side of this nation, the first `count` of its pigs named anew but those in
 * a slot renamed by hand (0x42A080). */
export function dress(side: SetUpSide, nation: Player['nation'], teams: readonly Team[], count: number, random: Random): SetUpSide {
  const team = teams[nation]
  const pigs = [...side.pigs]
  for (let slot = 0; slot < count; slot++) {
    if (!side.renamed[slot]) pigs[slot] = rollName(pigs, slot, nation, team, random)
  }
  return { ...side, nation, name: team.name, pigs }
}

/** No identity at all, which no roll is refused over. */
export const NOBODY = -1

/** DONE: the sides of the game, each the nation of its place, not yet dressed
 * (`Team::Create`, 0x482660). */
export const newSides = (playedBy: readonly SidePlayedBy[], teams: readonly Team[], random: Random): SetUpSide[] =>
  playedBy.map((one, nation) =>
    dress(
      {
        playedBy: one,
        nation,
        picked: NOBODY,
        name: '',
        pigs: Array.from({ length: SQUAD_SIZE }, () => ({ name: '', identity: NOBODY, face: NOBODY, origin: nation, rank: 0, ...NEW_PIG })),
        renamed: Array.from({ length: FIELDED }, () => false),
        visited: false
      },
      nation,
      teams,
      SQUAD_SIZE,
      random
    )
  )

/** The sides with side `at` changed. */
const withSide = (sides: readonly SetUpSide[], at: SideNumber, side: SetUpSide): SetUpSide[] =>
  sides.map((one, index) => (index === at ? side : one))

/** Side `at`'s screen opens: the first time, its ranks, a nation no EARLIER
 * side has and new names (0x42D130..0x42D216); after that, nothing. */
export function openSide(sides: readonly SetUpSide[], at: SideNumber, teams: readonly Team[], random: Random): SetUpSide[] {
  const side = sides[at]
  if (side.visited) return [...sides]
  const taken = new Set(sides.slice(0, at).map((one) => one.picked))
  let nation = below(random, NATIONS)
  while (taken.has(nation)) nation = below(random, NATIONS)
  const ranked = {
    ...side,
    visited: true,
    picked: nation,
    pigs: side.pigs.map((pig, slot) => ({ ...pig, rank: FIRST_RANKS[slot] }))
  }
  return withSide(sides, at, dress(ranked, nation, teams, FIELDED, random))
}

/** CHANGE TEAM: the next nation after the one the screen keeps for the side
 * that no side whose screen has opened keeps, its own included
 * (0x42B914..0x42B94D), the team's name and the pigs' with it. A side made
 * Team Lard steps from the nation it had before. */
export function changeTeam(sides: readonly SetUpSide[], at: SideNumber, teams: readonly Team[], random: Random): SetUpSide[] {
  const taken = new Set(sides.filter((one) => one.visited).map((one) => one.picked))
  let nation = sides[at].picked
  do nation = (nation + 1) % NATIONS
  while (taken.has(nation))
  return withSide(sides, at, dress({ ...sides[at], picked: nation }, nation, teams, FIELDED, random))
}

/** Back from a skirmish: the frontend's entry mode 2 writes each side's
 * nation into the nation the screen keeps for it (0x427116..0x42714D), so a
 * side made Team Lard keeps 6 there from then on. */
export const afterSkirmish = (sides: readonly SetUpSide[]): SetUpSide[] =>
  sides.map((side) => ({ ...side, picked: side.nation }))

/** Side `at` with the pig in `slot` changed. */
const withPig = (side: SetUpSide, slot: PigSlot, pig: SetUpPig): SetUpPig[] =>
  side.pigs.map((one, index) => (index === slot ? pig : one))

/**
 * RIGHT (+1) or LEFT (−1) on a pig: its next rank of the six, round the ends
 * (0x42B814..0x42B82B). A class that is none of the six, which only the
 * campaign's army after its stop has, is found past the last one
 * (0x42B807..0x42B812): LEFT gives the last, GRUNT. `[gap]` RIGHT reads past
 * the exe's list, and what stands there is not known: here it gives the first.
 */
export function stepRank(sides: readonly SetUpSide[], at: SideNumber, slot: PigSlot, by: 1 | -1): SetUpSide[] {
  const side = sides[at]
  const pig = side.pigs[slot]
  const offered = RANKS_OFFERED.indexOf(pig.rank)
  const from = offered === -1 && by === -1 ? RANKS_OFFERED.length : offered
  const next = (from + by + RANKS_OFFERED.length) % RANKS_OFFERED.length
  return withSide(sides, at, { ...side, pigs: withPig(side, slot, { ...pig, rank: RANKS_OFFERED[next] }) })
}

/** RENAME TEAM. Nothing remembers that it was typed: the next CHANGE TEAM
 * writes the nation's over it (`[0x51AB94 + side]` has no reader). */
export const renameSide = (sides: readonly SetUpSide[], at: SideNumber, name: SetUpSide['name']): SetUpSide[] =>
  withSide(sides, at, { ...sides[at], name })

/** RENAME on the pig menu: the name, and the slot marked (0x42B118..0x42B15D),
 * but only with more than one side `inPlay` (0x42B120..0x42B126): after the
 * campaign's stop there is none, and the next CHANGE TEAM names the pig anew. */
export function renameSetUpPig(
  sides: readonly SetUpSide[],
  at: SideNumber,
  slot: PigSlot,
  name: SetUpPig['name'],
  inPlay: Game['playerCount']
): SetUpSide[] {
  const side = sides[at]
  return withSide(sides, at, {
    ...side,
    pigs: withPig(side, slot, { ...side.pigs[slot], name }),
    renamed: side.renamed.map((one, index) => one || (inPlay > 1 && index === slot))
  })
}

/** SWAP POSITION: the two pigs change places whole, and the slots keep their
 * marks (0x42BCEA..0x42BD59). */
export function swapSetUpPigs(sides: readonly SetUpSide[], at: SideNumber, a: PigSlot, b: PigSlot): SetUpSide[] {
  const side = sides[at]
  return withSide(sides, at, {
    ...side,
    pigs: side.pigs.map((pig, slot) => (slot === a ? side.pigs[b] : slot === b ? side.pigs[a] : pig))
  })
}

/** Whether the machine plays this side. */
export const isComputers = (side: SetUpSide): boolean => side.playedBy === SlotState.Cpu
