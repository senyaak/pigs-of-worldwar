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
//    with the TAIL, so the bench pigs from the bottom step into the holes and
//    the newcomers stand at the bottom (`debrief/edit-squad.md` § Compaction).
//    `0x482720` names one `DRAFT` + a per-team counter (`team+0x28F`,
//    `fetext` 0x113).
//
// A pig keeps its slot while it is down — the original keeps the whole 64-byte
// record and only zeroes the byte at +0x00 — which is why `fell` lives on the
// pig here rather than in a list beside it.

import type { Pig as BattlePig } from './game'
import { rollSlot, rollTeam } from './nameRoll'
import type { HeldIdentities } from './nameRoll'
import type { Random } from './random'
import type { Team } from './teams'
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
  /** 0..8, unique inside the squad — the original's `pig+0x02`, its name row's
   *  identity: the voice is one more (`speech/pigs.md`). */
  identity: number
  /** The portrait, 0..8 — the slot's `+0x3C`, the row's `[row+4]`
   *  (0x4825D4, 0x48263C). A nation's row `k` gives face `k`, its identity;
   *  a Team Lard row a face of its own (`frontend/mardy-pigs.md` § The pigs). */
  face: number
  /** The NATION its name row comes from (lib/game/nations.ts), what its
   *  language `+0x03` is the skin of (0x4825DE..0x48264C): the team's own
   *  nation, but for a Team Lard pig its row's (lib/game/nameRoll.ts). */
  origin: number
  /** The class, an index into `gtext` 63 (Grunt) onward. A draft is a Grunt. */
  rank: number
  /** Missions this pig has played (`pig+0x08`, `++` at 0x450993). */
  missions: number
  /** Its KILLS across them — `pig+0x0A` is a running sum of each mission's
   * kill count (`Team::EndOfMission` adds the battle's tally, 0x450996), and
   * the squad screen's board prints it beside the `kills` icon. */
  score: number
  /** How many had already fallen when this one did, in the battle just
   *  fought, or -1 while it stands: the battle pig's order of death
   *  `[pig+0x1E0]`, and the slot empty while it is down. */
  fell: number
  /**
   * The order of death the SLOT keeps, `+0x2C`: the roster writeback stores
   * `fell` there for every pig that fought, −1 for one that stood
   * (0x497A18..0x497A25, `writeBack`), `Pig::Init` −1 (0x48224C), and a pig
   * that gets up keeps it (0x4509F5 writes only the slot's byte). So a pig
   * that fell, came back and has sat on the bench since still carries it,
   * which the end of the campaign counts (`army/campaign-lap.md` § 1,
   * lib/game/missionStep.ts).
   */
  deathOrder: number
  /** Where it stands in its three lines — the turn's, the attack's, the
   *  death's: the slot's `+0x04..+0x06`, stepped on the roster during a battle
   *  and saved with it (lib/game/voiceRotations.ts). */
  rotations: VoiceRotations
  /**
   * Whether the slot's byte `+0x00` holds the LOSS PAGE's 1 rather than the 2
   * a pig is born, drafted or got up with (`debrief/edit-squad.md` § Byte
   * `+0x00` = 1): the loss page writes 1 into all five front slots
   * (0x4848DB) and only RETRY's rollback undoes it. To everything but the
   * newspaper's count 1 is "here" (lib/game/lossMark.ts).
   */
  lossMark: boolean
}

/** Is this pig on the roster? The original asks the same of one byte. */
export const standing = (pig: Pig): boolean => pig.fell < 0

/**
 * Does this downed pig get up after a WON mission? `Team::EndOfMission`
 * keeps a pig whose order of death is `>= holes - RETURNING` (0x4509F1),
 * where `holes` is how many went down; the rest are gone for good.
 */
export const getsUp = (pig: Pig, holes: number): boolean => !standing(pig) && pig.fell >= holes - RETURNING

/**
 * Whether `Team::EndOfMission` writes a slot's byte 2 by the order of death
 * the SLOT keeps: with a slot empty (0x4509C2) its loop asks only that, −1 or
 * `>= holes - RETURNING`, over all eight slots, and never whether the pig is
 * down (0x4509DE..0x4509F5). So a pig that stands but fell in an earlier
 * battle and has not fought since loses the loss page's mark
 * (`debrief/edit-squad.md` § Byte `+0x00` = 1). The roster is the one the
 * writeback left (`writeBack`).
 */
export const givenTwo = (pig: Pig, holes: number): boolean =>
  holes > 0 && pig.deathOrder !== -1 && pig.deathOrder >= holes - RETURNING

/** How many of the eight are still up (`team+0x01`, recounted at 0x450930). */
export const standingCount = (squad: readonly Pig[]): number => squad.filter(standing).length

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
 * A squad of eight built from a nation's names, each with the identity its name
 * came from, which is what stays unique for the life of the campaign. Who the
 * eight of a new campaign are is the roller's (`rollSquad`).
 *
 * A nation's row `k` is `{k, k, k, nation}` (0x4D3040): the face is the
 * identity and the name comes from `nation`, which every pig takes as its
 * origin. Team Lard's rows are not of this shape (lib/game/mardyPigs.ts).
 */
export function newSquad(names: string[], identities: number[], nation: Pig['origin']): Pig[] {
  return names.slice(0, SQUAD_SIZE).map((name, at) => ({
    name,
    identity: identities[at] ?? at,
    face: identities[at] ?? at,
    origin: nation,
    rank: 0,
    missions: 0,
    score: 0,
    fell: -1,
    // `Pig::Init` (0x48224C), which `Team::Create` runs on every slot.
    deathOrder: -1,
    rotations: freshRotations(),
    // `Team::Create` writes 2 into every slot it fills (0x4826C5).
    lossMark: false
  }))
}

/**
 * A new campaign's eight: `Team::Create` rolls them out of the nation's nine
 * (0x42BC42, 0x4826BD; lib/game/nameRoll.ts) into the player's record, whose
 * slots last held `held`. Each has the name, the voice and the face of its row.
 */
export function rollSquad(nation: Pig['origin'], team: Team, held: HeldIdentities, random: Random): Pig[] {
  const rows = rollTeam(nation, held, random)
  return newSquad(rows.map((row) => team.pigNames[row.name]), rows.map((row) => row.identity), nation)
}

/**
 * The battle written back onto the roster (0x497930): every pig that fought
 * — the first `fielded` slots — has its order of death stored in the slot,
 * −1 for one that stood (0x497A18..0x497A25). It runs at every battle's end,
 * won or lost (0x47E508). Copying: the squad handed in is not written to.
 */
export const writeBack = (squad: readonly Pig[], fielded: number): Pig[] =>
  squad.map((pig, slot) => (slot < fielded ? { ...pig, deathOrder: pig.fell } : pig))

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

/**
 * The roster as `Team::EndOfMission` leaves it (0x450970): the last few to fall
 * get up in their own slots with everything they had and the 2 a returning pig
 * is given (0x4509F5); everyone still down leaves the slot EMPTY, which here is
 * a pig that stays down (`standing`). The same 2 takes the mark off a standing
 * pig whose old order of death passes (`givenTwo`). Nothing is written to the
 * squad handed in. One that gets up keeps its `deathOrder`: the write is the
 * slot's byte alone.
 */
export function raise(squad: readonly Pig[]): Pig[] {
  const holes = squad.length - standingCount(squad)
  return squad.map((pig) => {
    if (standing(pig)) return { ...pig, lossMark: pig.lossMark && !givenTwo(pig, holes) }
    return getsUp(pig, holes) ? { ...pig, fell: -1, lossMark: false } : { ...pig }
  })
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
 * frontend's. `nation` is the team's: `Recruit` 0x482720 runs the name roller
 * 0x482520 (0x482765) off `random`, which draws one of the nation's rows, or of
 * Team Lard's twenty: the draft's voice, face and origin (lib/game/nameRoll.ts).
 * The row's name is written over with DRAFT and the number
 * (0x4827C9..0x4827E0). A slot still empty keeps its old pig's identity, and
 * the roll refuses that one too (0x482559..0x482579).
 */
export function regroup(
  squad: Pig[],
  drafts: number,
  nation: Pig['origin'],
  random: Random,
  word = 'DRAFT'
): Regrouped {
  const raised = raise(squad)
  const returned = squad.flatMap((pig, slot) => (!standing(pig) && standing(raised[slot]) ? [slot] : []))
  const slots: (Pig | null)[] = raised.map((pig) => (standing(pig) ? pig : null))
  while (slots.length < SQUAD_SIZE) slots.push(null)

  // 0x482810, slot for slot (`debrief/edit-squad.md` § Compaction): k empty
  // slots point a tail at slot 8 − k (0x482833..0x482843); each empty slot in
  // order takes a DRAFT (0x48284D), swaps it with the tail slot
  // (0x482852..0x48287C) and moves the tail on (0x482879). So the bench pigs
  // from the bottom step into the holes and the drafts stand at the bottom.
  const identities = Array.from({ length: SQUAD_SIZE }, (_, slot) => squad[slot]?.identity ?? 0)
  let tail = SQUAD_SIZE - slots.filter((pig) => pig === null).length
  let count = drafts
  for (let slot = 0; slot < SQUAD_SIZE; slot++) {
    if (slots[slot] !== null) continue
    const row = rollSlot(nation, identities, slot, random)
    const draft: Pig = {
      name: `${word}${++count}`,
      identity: row.identity,
      face: row.face,
      origin: row.nation,
      rank: 0,
      missions: 0,
      score: 0,
      fell: -1,
      // `Recruit` starts it off `Pig::Init`, which zeroes the rotations too
      // (0x48273B, lib/game/voiceRotations.ts), writes −1 into the order of
      // death (0x48224C) and 2 (0x482762).
      deathOrder: -1,
      rotations: freshRotations(),
      lossMark: false
    }
    slots[slot] = slots[tail]
    slots[tail] = draft
    identities[slot] = identities[tail]
    identities[tail] = row.identity
    tail++
  }
  // The swap leaves a slot empty only when it meets an empty tail slot, which
  // needs a hole at or past slot 8 − k; a win's holes all lie among the five
  // fielded, at most three (`army/roster-fill.py` walks all 256 patterns).
  const out = slots.filter((pig): pig is Pig => pig !== null)
  if (out.length !== SQUAD_SIZE) {
    throw new Error(`the fill left ${SQUAD_SIZE - out.length} slot(s) empty: holes no won mission leaves`)
  }
  return { squad: out, drafts: count, returned }
}
