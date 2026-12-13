// THE SQUAD BETWEEN MISSIONS — who is still standing, who gets up again, and
// who is replaced.
//
// Read out of `warhogs_.exe` 2026-08-13 (`army/notes.md` in the disasm repo).
// Play's question was whether a new pig takes a dead one's place, and the
// answer is **yes**: the roster is a live list of eight and it is eight again
// before every mission. It is not a fixed list with headstones — a name that
// leaves it never comes back.
//
// The original does it in two arms and this module is both:
//
//  - `Team::EndOfMission` (0x450970) puts a couple of the fallen back on their
//    feet, name and stats intact, and records the slots at `team+0x290`;
//  - `0x482810` drafts a fresh Grunt into every slot still empty and swaps it
//    to the TAIL, so the survivors stay packed at the front in the order they
//    already had and the newcomers line up behind them. `0x482720` names one
//    `DRAFT` + a per-team counter (`team+0x28F`, `fetext` 0x113).
//
// A pig keeps its slot while it is down — the original keeps the whole 64-byte
// record and only zeroes the byte at +0x00 — which is why `fell` lives on the
// pig here rather than in a list beside it.

import type { Pig as BattlePig } from './game'
import { freshRotations, type VoiceRotations } from './voiceRotations'

/** Eight slots, and the original never has more or fewer (0x482820). */
export const SQUAD_SIZE = 8

/**
 * How many of the fallen get up again — `[exe]`, and the MANUAL says it in
 * words.
 *
 * Both readers — the roster arm at 0x4509F1 and the end-of-mission screen at
 * 0x4848B5 — keep a pig whose `pig+0x2C` is not -1 and is `>= holes - 2`,
 * where `holes` is how many went down. Nothing found writes that field, so
 * what it MEANS was an inference; `manual.txt` in the install settles it:
 *
 * > Lose three swine on one level and the first to die is gone for good. Lose
 * > four of them and the first two shall never return from hog heaven. Lose
 * > all five and you have to do the level all over again.
 *
 * Which is this arithmetic exactly, for `holes` of 1..4, and `pig+0x2C` is
 * therefore the ORDER a pig fell in. Losing all five is not a case here at
 * all — see `FIELDED`.
 */
export const RETURNING = 2

/**
 * How many of the eight go on a mission — "a squad of eight little piggies
 * (five plus three in reserve)", and the end-of-mission screen walks exactly
 * five slots (0x4848AE). So at most five can fall, and losing all five is
 * losing the MISSION: the manual's "you have to do the level all over again",
 * which is a replay rather than a roster to regroup.
 */
export const FIELDED = 5

export interface Pig {
  /** Encoded `ASCII − 0x1F` in the original; plain text here. */
  name: string
  /** 0..8, unique inside the squad — the original's `pig+0x02`, which is what
   *  picks the face and the voice out of the nation's nine. */
  identity: number
  /** The class, an index into `gtext` 63 (Grunt) onward. A draft is a Grunt. */
  rank: number
  /** Missions this pig has played (`pig+0x08`, `++` at 0x450993). */
  missions: number
  /** Its KILLS across them — `pig+0x0A` is a running sum of each mission's
   * kill count (`Team::EndOfMission` adds the battle's tally, 0x450996), and
   * the squad screen's board prints it beside the `kills` icon. */
  score: number
  /** How many had already fallen when this one did, or -1 while it stands —
   *  the original's `pig+0x2C`. */
  fell: number
  /** How many times it has gone down and COME BACK — the remake's own
   *  (`[deliberate]`): the original keeps no such number, a death there being
   *  only `fell` and the slot emptying. Counted by `regroup`, so only a
   *  settled mission counts one, and a pig gone for good takes its count off
   *  the roster with it. */
  deaths: number
  /** Where it stands in its three lines — the turn's, the attack's, the
   *  death's: the slot's `+0x04..+0x06`, stepped on the roster during a battle
   *  and saved with it (lib/game/voiceRotations.ts). */
  rotations: VoiceRotations
}

/** Is this pig on the roster? The original asks the same of one byte. */
export const standing = (pig: Pig): boolean => pig.fell < 0

/** How many of the eight are still up (`team+0x01`, recounted at 0x450930). */
export const standingCount = (squad: Pig[]): number => squad.filter(standing).length

/**
 * How many of the five front slots the DEBRIEF counts fallen — `[exe]`
 * `debrief/notes.md` § How many are FIELDED, 0x484879..0x484897: the win
 * page walks slots 0..4 and counts every one that holds no pig, with no
 * fielded gate. A pig that went down is such a slot (the writeback empties
 * it, 0x497930), and so is a slot that was EMPTY to begin with, which is
 * why this counts a missing slot as well as a fallen pig. That one count
 * decides the SURVIVAL BONUS (`survivalBonus`, 0x4848F1) and who is gone
 * for good on the page (0x4848A2).
 */
export function fallenCount(squad: readonly Pig[]): number {
  let fallen = 0
  for (let slot = 0; slot < FIELDED; slot++) {
    if (slot >= squad.length || !standing(squad[slot])) fallen++
  }
  return fallen
}

/** Mark a pig down, in the order it happened. */
export function fall(squad: Pig[], slot: number): void {
  const pig = squad[slot]
  if (!pig || !standing(pig)) return
  pig.fell = squad.length - standingCount(squad)
}

/**
 * A squad of eight built from a nation's names.
 *
 * The original draws eight of the nation's NINE, at random and without
 * replacement — `0x482520` rolls `rand() % 9` against the identity table at
 * 0x4D3040 and re-rolls while the identity is taken. Which eight is the
 * caller's business (and its random stream's, `lib/game/random.ts`); what this
 * module insists on is that the identities are the ones the names came from,
 * because that is what stays unique for the life of the campaign.
 */
export function newSquad(names: string[], identities: number[]): Pig[] {
  return names.slice(0, SQUAD_SIZE).map((name, at) => ({
    name,
    identity: identities[at] ?? at,
    rank: 0,
    missions: 0,
    score: 0,
    fell: -1,
    deaths: 0,
    rotations: freshRotations()
  }))
}

/**
 * A mission PLAYED, on the record: every fielded pig gets the mission counted
 * and its kills added to the lifetime score — the original's
 * `Team::EndOfMission`, which walks exactly the fielded slots (0x4509B2),
 * `pig+0x08`++ (0x450993) and `pig+0x0A += pig+0x18` (0x450996). Copying,
 * like `regroup`: the squad handed in is not written to.
 *
 * `kills` is the battle's tally by SLOT (`killsBySlot` below), and a slot it
 * names nothing for scored nothing. Runs before `regroup`, the original's own
 * order, so a pig that fell and comes back keeps the kills it took with it.
 */
export function credit(squad: Pig[], fielded: number, kills: readonly number[]): Pig[] {
  return squad.map((pig, slot) =>
    slot < fielded
      ? { ...pig, missions: pig.missions + 1, score: pig.score + (kills[slot] ?? 0) }
      : pig
  )
}

/**
 * Side 0's KILLS by roster SLOT, for `credit`: each battle pig's own tally,
 * `kills`, put at its squad index. The roster writeback copies the battle
 * pig's `+0x1D0` into the slot's `+0x18` (`debrief/notes.md` § The battle →
 * roster writeback, 0x497930), and `+0x1D0` is the kill handler's alone: one
 * for every pig of another side that dies on this pig's TURN, whoever's
 * weapon it was (`damage/kill-handler.md`, 0x467DB9..0x467DC5, 0x467E11;
 * lib/game/scoreboard.ts).
 */
export const killsBySlot = (
  pigs: readonly BattlePig[],
  kills: (pig: BattlePig['id']) => number
): number[] => {
  const bySlot: number[] = []
  for (const pig of pigs) bySlot[pig.index] = kills(pig.id)
  return bySlot
}

/**
 * Where the battle left each fielded pig in its lines, put on the record by
 * SLOT — `rotations[slot]` for the first `rotations.length` pigs, the rest
 * untouched. The exe needs no such step: its battle pigs step the counters
 * on the roster slot itself (`[pig+0x3CC]`, lib/game/voiceRotations.ts), so
 * they are already there when `Team::EndOfMission` runs. Copying, like
 * `credit`; runs before `regroup`, whose swap moves a pig's whole slot and so
 * its rotations with it (0x482852).
 */
export const voiced = (squad: Pig[], rotations: readonly VoiceRotations[]): Pig[] =>
  squad.map((pig, slot) =>
    slot < rotations.length ? { ...pig, rotations: { ...rotations[slot] } } : pig
  )

/** The lowest identity nobody in the squad is using. */
function freeIdentity(squad: Pig[]): number {
  const taken = new Set(squad.map((pig) => pig.identity))
  for (let id = 0; ; id++) if (!taken.has(id)) return id
}

export interface Regrouped {
  squad: Pig[]
  /** The running draft count, which is what numbers the names. */
  drafts: number
  /** The slots whose pig got up again — the original's `team+0x290`, and what
   *  the end-of-mission screen draws. */
  returned: number[]
}

/**
 * The squad the next mission is fielded from.
 *
 * `word` is what a draft is called before its number — `fetext` 0x113, DRAFT.
 * It is a parameter because this module is pure and the strings are the
 * frontend's.
 */
export function regroup(squad: Pig[], drafts: number, word = 'DRAFT'): Regrouped {
  const holes = squad.length - standingCount(squad)
  const returned: number[] = []
  const out: Pig[] = []

  // 0x450970 then 0x482810, in one walk because the second only compacts what
  // the first left: the last few to fall get up in their own slots with
  // everything they had, everyone still down is gone, and what is left closes
  // up at the FRONT in the order it already had. Nothing here writes to the
  // squad it was handed — the pigs that carry on are copies.
  for (let slot = 0; slot < squad.length; slot++) {
    const pig = squad[slot]
    if (standing(pig)) {
      out.push({ ...pig })
      continue
    }
    if (pig.fell < holes - RETURNING) continue
    returned.push(slot)
    // …and getting up is when the death is COUNTED (`deaths` on the pig):
    // only a settled mission reaches here, so a replay counts nothing, and
    // the ones that stay down are off the roster before anyone could ask.
    out.push({ ...pig, fell: -1, deaths: pig.deaths + 1 })
  }

  // …and a draft fills every place that left, at the BACK.
  let count = drafts
  while (out.length < SQUAD_SIZE) {
    out.push({
      name: `${word}${++count}`,
      identity: freeIdentity(out),
      rank: 0,
      missions: 0,
      score: 0,
      fell: -1,
      deaths: 0,
      // `Recruit` starts it off `Pig::Init`, which zeroes the rotations too
      // (0x48273B, lib/game/voiceRotations.ts).
      rotations: freshRotations()
    })
  }
  return { squad: out, drafts: count, returned }
}
