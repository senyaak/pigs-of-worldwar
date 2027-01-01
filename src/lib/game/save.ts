// THE SAVE — what a campaign in progress is, and how it goes to a file.
//
// Pure: no Electron, no filesystem. The main process owns the file
// (`src/main/saves.ts`); this module owns the SHAPE, and the shape is ours —
// only what a player sees has to match the original, and a player never sees
// this. It is JSON on purpose: `savearmy0` is 680 packed bytes of the exe's
// own struct and we neither read nor write it.
//
// **What it holds** is play's list, 2026-08-13: which missions are done, the
// chosen army, the team's name, every pig's name and rank, and the PP tokens.
// The original's record holds the same things and a few more, and where a
// field is the same field its address is named so the two can be compared:
// the team's name at `team+0x270`, its nation at `+0x28E`, the campaign
// position at `+0x53`, the lap byte at `+0x54`, the enemy nations from
// `+0x55` (position 1's; `army/campaign-lap.md` § 4), the draft counter at
// `+0x28F`, and eight 64-byte pig slots from `+0x70` (`army/notes.md`) —
// each pig's voice rotations among them, at the slot's `+0x04..+0x06`.
//
// **Nothing is kept unless the player saves it**, on SAVE ARMY (0x42C399):
// the rules here change a campaign in memory and no file. What the file holds
// beside the campaign, the army's sound and keys, is `armySettings.ts`.

import { isArmySettings, newArmySettings } from './armySettings'
import type { ArmySettings } from './armySettings'
import { fillEnemies } from './enemies'
import { GRUNT, type Pig as BattlePig } from './game'
import { LARD } from './nations'
import { CAMPAIGN_LENGTH, fieldedAt, freeBonus, mapAt, showsDebrief } from './missions'
import { seeded } from './random'
import type { Random } from './random'
import { CAMPAIGN_END, endFallen, FIRST_LAP, LAPS_DONE, missionStep, wrapped, type LapByte } from './missionStep'
import { raise, regroup, SQUAD_SIZE, writeBack, type Pig } from './roster'
import { freshRotations, isRotations } from './voiceRotations'

/**
 * Bumped when the shape changes in a way an older file cannot be read as.
 *
 * **2 dropped `best`** - a COUNT of the medals a position had yielded - for
 * `medals`, which says WHICH ones. A v1 file cannot be read as a v2 one
 * because the count does not carry that: 2 could be finishing plus the
 * survival bonus, or finishing plus a pickup, and guessing would either pay
 * a medal twice or lock one away for ever. The four campaigns in this
 * checkout were converted by hand off what their tokens and rosters
 * actually say (`docs/history/frontend.md`, 2026-08-26).
 *
 * **3 added each pig's voice `rotations`** — the exe's `[slot+4..+6]`, saved
 * with the roster because its save is the roster (lib/game/voiceRotations.ts).
 * A v2 file IS read: `upgrade` brings it up at the door.
 *
 * **4 added `careerChosen`**, the exe's `[team+4]` bit 0. A v3 file IS read.
 *
 * **5 added the army's `settings`**, its sound and its keys
 * (lib/game/armySettings.ts). A v4 file IS read.
 *
 * **6 added each pig's `lossMark`**, the loss page's 1 in the slot's byte
 * `+0x00`, which the exe's save holds because it writes the record whole
 * (`debrief/edit-squad.md` § What the save holds; lib/game/lossMark.ts). A
 * v5 file IS read.
 *
 * **7 added each pig's `face` and `origin`**, the slot's portrait `+0x3C` and
 * the nation its name row comes from, `+0x03`'s, on the roster and on every
 * finished mission's record: a Team Lard pig's differ from its identity and
 * its team's nation (`frontend/mardy-pigs.md` § The pigs; lib/game/mardyPigs.ts).
 * A v6 file IS read.
 *
 * **8 added the team's `lap`**, the lap byte `+0x54`, and each pig's
 * `deathOrder`, the slot's `+0x2C`: the end of the campaign reads both
 * (`army/campaign-lap.md` § 1; lib/game/missionStep.ts). A v7 file IS read.
 *
 * **`medals` and `fought` are gone without a step**: the per-position records
 * of what each mission yielded and who finished it were the remake's own, for
 * a between-mission replay the exe does not have, and the team record keeps
 * neither (`army/notes.md` § Header). A file that still carries them reads as
 * it is, both dropped at the door (`parse`), so the version stays 8.
 */
export const SAVE_VERSION = 8

/**
 * The three KINDS of medal one run earns, the debrief's award counted apart:
 * LEVEL COMPLETE, SURVIVAL BONUS, and the level's own SPECIAL BONUS.
 * `specials` is the debrief's signed sum (`specialsWon`): it may be nought or
 * below, a medal taken back being one less.
 */
export interface Medals {
  completed: boolean
  survived: boolean
  specials: BattlePig['medals']
}

export interface SaveGame {
  version: number
  /** The team's own name, as the player typed it. */
  name: string
  /** Which nation, 0..5 as SELECT TEAM picked it — the index
   * `lib/game/teams.ts` counts by — or 6, Team Lard, once the team was named
   * MARDY PIGS (lib/game/mardyPigs.ts). */
  nation: number
  /**
   * How far down `CAMPAIGN` the team has got: the position of the mission to
   * play NEXT. The original keeps exactly this in one byte: winning FINAL
   * takes it round to 1, or leaves it at 26, `CAMPAIGN_LENGTH`, where the
   * campaign has stopped (lib/game/missionStep.ts).
   */
  position: number
  /** The lap byte `+0x54`: 0 on the first lap, 1 on the second, 2 after it
   * (lib/game/missionStep.ts). */
  lap: LapByte
  /** The nation faced at each position, indexed by position — rolled ONCE at
   * creation, the original's own way (`lib/game/enemies.ts`), and stamped
   * with the PLAYER's own nation as each paid win ends (`SetOpponent` at
   * 0x484F2E, `army/campaign-lap.md` § 4): a won position is ours on the
   * campaign map, and on the second lap it is the enemy, the former nation. */
  enemies: number[]
  /** Eight slots, always. */
  squad: Pig[]
  /** How many drafts this team has taken — what numbers their names. */
  drafts: number
  /** Unspent PP. */
  tokens: number
  /** Whether this team has EVER chosen a career on CAREER PATH, the exe's
   * `[team+4]` bit 0 (`frontend/help-box.md` § The hint): the choice sets it
   * (0x42C63F..0x42C644) and only a new team clears it, so a pig lost since
   * does not. The promotion hint is for a team without it
   * (lib/game/promotionHint.ts). */
  careerChosen: boolean
  /** Whether the training ground has been PLAYED to its end. Position 0 is
   * CAMP and the player is asked whether to play it at all (the original's
   * record 39, PLAY TRAINING MISSION?); declining steps past it, so this flag
   * is what says the tutorial was finished rather than skipped. */
  tutorial: boolean
  /** ISO 8601: in a file, when SAVE ARMY wrote it (`renderer/src/campaign.ts`,
   * `saveTo`). */
  savedAt: string
}

/** A campaign as a slot's file holds it: with the army's sound and keys. */
export interface SavedArmy extends SaveGame {
  settings: ArmySettings
}

/** A campaign that has stopped at 26: FINAL first won with three or more
 * fallen (lib/game/missionStep.ts). It has no next mission. */
export const isComplete = (save: SaveGame): boolean => save.position >= CAMPAIGN_LENGTH

/** How many medals a run earned - the award's count of them. */
export const medalCount = (medals: Medals): number =>
  (medals.completed ? 1 : 0) + (medals.survived ? 1 : 0) + medals.specials

/**
 * The SPECIAL BONUS medals a win at `position` is paid: the debrief's sum,
 * started at one on BAY and nought elsewhere (`freeBonus`, lib/game/missions.ts,
 * 0x484846), plus `tally`, the five pigs' signed medal tallies
 * (`squadTally`, lib/game/medalTally.ts, 0x48488B) — so a medal taken back
 * is one less, BAY's free one included (`debrief/notes.md` § The award).
 */
export const specialsWon = (position: number, tally: BattlePig['medals']): BattlePig['medals'] =>
  (freeBonus(position) ? 1 : 0) + tally

/**
 * What one FINISHED run earned. The training ground earns nothing at all:
 * the exe sends it past the debrief, where the one adder lives, straight to
 * `EndOfMission` (0x47E61F, 0x47E69A..0x47E6B1; `showsDebrief` in
 * lib/game/missions.ts), so it has no medal to pay for. `losses` is the
 * debrief's own count of the fallen (`fallenCount`, lib/game/roster.ts) and
 * `tally` the five pigs' signed medal tallies (`squadTally`,
 * lib/game/medalTally.ts).
 */
export function medalsWon(position: number, losses: number, tally: BattlePig['medals']): Medals {
  if (!showsDebrief(position)) return { completed: false, survived: false, specials: 0 }
  return {
    completed: true,
    survived: survivalBonus(position, losses),
    specials: specialsWon(position, tally)
  }
}

/** The map the next mission opens, or null for a finished campaign: the one
 * the position byte points at through the campaign's order (0x4D17F0), BOOT
 * CAMP at position 0 — what START MISSION plays and the squad's board names
 * (0x428AD3..0x428AEF). */
export const nextMap = (save: Pick<SaveGame, 'position'>): string | null => mapAt(save.position)

/** PLAY TRAINING MISSION?'s two answers — record 39's two items. */
export enum TrainingAnswer {
  Yes,
  No
}

/**
 * The campaign as PLAY TRAINING MISSION? leaves it for the launch. Both
 * answers LAUNCH, and the save says what: YES is record 22 with the position
 * untouched, so the training ground; NO writes the position byte to 1 and
 * takes the same navigation to record 22, so the mission after it — never
 * back to the squad (`frontend/confirm-box.md`, 0x42C37E). Only position 0
 * is ever asked (0x42C10E); a save standing anywhere else is left as it is.
 * The tutorial flag stays down on NO: skipped is not finished.
 */
export function answerTraining(save: SaveGame, answer: TrainingAnswer, now: string): SaveGame {
  if (answer === TrainingAnswer.Yes || save.position !== 0) return save
  return { ...save, position: 1, savedAt: now }
}

export function newGame(
  name: string,
  nation: number,
  squad: Pig[],
  now: string,
  enemies: number[] = []
): SaveGame {
  // An unseeded table is the caller's convenience — every campaign still gets
  // a whole one, because half a table is a map nobody can draw.
  const drawn = fillEnemies(nation, enemies, seeded(seedOf(name, nation)))
  return {
    version: SAVE_VERSION,
    name,
    nation,
    position: 0,
    // `Team::Create` zeroes the lap byte (0x4826E6).
    lap: FIRST_LAP,
    enemies: drawn,
    squad,
    drafts: 0,
    tokens: 0,
    careerChosen: false,
    tutorial: false,
    savedAt: now
  }
}

/**
 * What winning a mission is worth in promotion points — `[exe]` now, the
 * debrief's one adder (0x484EFF, `debrief/notes.md`):
 *
 *   1 for finishing, +1 for bringing all five through — and FINAL forgives
 *   two down (0x4848F1) — plus the five's medal tallies, every PROPOINT
 *   picked up on the field less every medal taken back (0x48488B), plus one
 *   on BAY for nothing (0x484846), plus 5 on every fifth
 *   position. The training ground never sees the debrief and pays ZERO.
 *
 * The +5 is the ISLAND bonus in spirit — play: "+5 медалей за закрытие
 * острова вроде" — and the mechanism is literally `% 5`, which is the same
 * thing on the first four islands (5 missions each) and NOT on the tail:
 * the fifth island is four missions and closes UNPAID at position 24, and
 * FINAL (25, an island of its own on the map) pays. `[exe]` for the `% 5`;
 * the naming is play's.
 *
 * The manual's "hidden bonus points" are the PROPOINTs the squad walks over
 * (lib/game/scenery.ts), and the per-position COUNT of them (0x4D3560) is
 * only ever shown, never awarded - what pays is the five pigs' tallies, a
 * medal taken back being one less (`specialsWon`, 0x48488B).
 *
 * It reads the run's MEDALS (`medalsWon`) rather than counting anything
 * itself, and nothing else: the exe's team record keeps no per-mission medal
 * record to add to or bank against (`army/notes.md` § Header), so a win is
 * paid once, at the debrief's SPACE (0x484EC5..0x484F3D,
 * `debrief/close-keys.md`).
 */
export function missionReward(position: number, won: Medals): number {
  const fifth = position > 1 && position % 5 === 0 ? 5 : 0
  return medalCount(won) + fifth
}

/** The "all five through" half of the award, which the debrief also shows as
 * its SURVIVAL BONUS token — FINAL forgives two down (0x4848F1). `losses` is
 * the page's count over the five front slots, an empty one counted fallen
 * (`fallenCount`, lib/game/roster.ts, 0x484879..0x484897). */
export const survivalBonus = (position: number, losses: number): boolean =>
  position === CAMPAIGN_LENGTH - 1 ? losses < 3 : losses === 0

/**
 * A mission is over: the fallen are settled and the campaign steps on.
 *
 * The order is the original's — the roster is regrouped and only then does the
 * position move (0x450970 does both, in that order) — so the campaign it
 * leaves is a squad of eight ready for the mission the position now names.
 *
 * `squad` is the roster as the battle left it, with `fell` set on whoever went
 * down (`lib/game/roster.ts`); the writeback stores each fielded pig's order
 * in its slot first (`writeBack`, 0x497930), which the step's fallen count
 * reads (`endFallen`).
 *
 * `random` rolls whoever is drafted, on the nation the team had in the mission:
 * the fill (0x426FB1) runs before a team gone round becomes Team Lard
 * (0x427048; lib/game/campaignLap.ts).
 *
 * A paid win — every one the debrief shows — stamps the PLAYER's own nation
 * over the enemy at the position played (`SetOpponent(pos − 1, +0x28E)`,
 * 0x484ECD..0x484F2E, `army/campaign-lap.md` § 4).
 *
 * A campaign that stops takes no draft: the fill is the front end's in mode 1,
 * and the stop opens it in mode 2, which fills no team (0x427100..0x42721D), so
 * a pig lost for good leaves its slot empty.
 *
 * Winning FINAL takes the campaign round (lib/game/missionStep.ts): every pig
 * a Grunt again and the promotion points 0 (0x450A40..0x450A56,
 * 0x450A82..0x450A9B); the names, identities, languages, missions and scores
 * stay (`army/campaign-lap.md` § 1). Or, three or more fallen on the first
 * lap, it stops at 26 with the points the debrief paid.
 */
export function finishMission(
  save: SaveGame,
  squad: Pig[],
  tokens: number,
  now: string,
  random: Random
): SaveGame {
  const written = writeBack(squad, fieldedAt(save.position))
  const played = { position: save.position, lap: save.lap }
  const step = missionStep(played, endFallen(written))
  const round = wrapped(played, step)
  const { squad: next, drafts } =
    step.position === CAMPAIGN_END
      ? { squad: raise(written), drafts: save.drafts }
      : regroup(written, save.drafts, save.nation, random)
  const enemies = save.enemies.slice()
  if (showsDebrief(save.position)) enemies[save.position] = save.nation
  return {
    ...save,
    position: step.position,
    lap: step.lap,
    enemies,
    squad: round ? next.map((pig) => ({ ...pig, rank: GRUNT })) : next,
    drafts,
    tokens: round ? 0 : tokens,
    savedAt: now
  }
}

/** The army as one slot's file. */
export function serialise(save: SaveGame, settings: ArmySettings): string {
  const army: SavedArmy = { ...save, settings }
  return JSON.stringify(army, null, 2)
}

/**
 * Read one back, or null for anything that is not one.
 *
 * A save is a file on a disk the app does not own: it can be truncated, hand
 * edited or left behind by an older build. Everything the rest of the game
 * relies on is checked here so nothing downstream has to — a bad save is
 * "there is no save", which is a state LOAD GAME already has to draw.
 */
export function parse(text: string): SavedArmy | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    // not a failure: text that is not JSON is the "no save" this function
    // answers with null.
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const save = raw as Partial<SavedArmy>
  upgrade(save)
  if (save.version !== SAVE_VERSION) return null
  if (typeof save.name !== 'string' || typeof save.savedAt !== 'string') return null
  if (!isCount(save.nation) || save.nation > LARD) return null
  if (!isCount(save.position) || save.position > CAMPAIGN_LENGTH) return null
  if (!isCount(save.lap) || save.lap > LAPS_DONE) return null
  if (!isCount(save.drafts) || !isCount(save.tokens)) return null
  if (typeof save.careerChosen !== 'boolean') return null
  if (!Array.isArray(save.enemies) || !save.enemies.every(isCount)) return null
  if (!Array.isArray(save.squad) || save.squad.length !== SQUAD_SIZE) return null
  if (!save.squad.every(isPig)) return null
  if (!isArmySettings(save.settings)) return null
  // `deaths` was the remake's own count on the pig, and the exe keeps none
  // (`debrief/notes.md` § The battle → roster writeback, 0x497930, names
  // every field and none is one). A file written while it existed still
  // loads; the number is dropped here, at the door, so the next write does
  // not carry it on.
  for (const pig of save.squad) delete (pig as { deaths?: unknown }).deaths
  // `tutorial` arrived after the shape shipped; a file without it is from
  // before the question existed, and the honest answer for it is "not played".
  if (typeof save.tutorial !== 'boolean') save.tutorial = false
  // `medals` and `fought` were the remake's own per-position records, kept
  // for a between-mission replay the exe does not have; its team record holds
  // neither (`army/notes.md` § Header). A file written while they existed
  // still loads; both are dropped here, at the door, so the next write does
  // not carry them on.
  delete (save as { medals?: unknown }).medals
  delete (save as { fought?: unknown }).fought
  /**
   * A SHORT ENEMY TABLE IS FILLED IN HERE, at the door, because nothing
   * downstream can cope with one and everything downstream believes it.
   *
   * Campaigns begun before the enemies were drawn at birth saved `enemies:
   * []`, and the checks above pass it — `every` over nothing is true. The pig
   * map then read nation 7 for all 25 territories, which is the exe's brown
   * "nobody", and play saw the whole map in one colour. The lesson is not
   * that the map needed a guard: it is that a file was allowed past the
   * parser describing a campaign that cannot exist, and every screen after
   * that was working correctly on nonsense.
   *
   * The draw is SEEDED from the save itself, so it is pure, and so a file
   * that is loaded twice gets the same enemies both times.
   */
  save.enemies = fillEnemies(save.nation, save.enemies, seeded(seedOf(save.name, save.nation)))
  return save as SavedArmy
}

/**
 * An older file brought up to `SAVE_VERSION`, one version a step, before
 * anything is checked — the one way an old file is read, so nothing after
 * `parse` ever meets an old shape. A version with no step here (v1, whose
 * medal count cannot be turned back into medals) is left as it is, and the
 * version check refuses it.
 */
function upgrade(save: Partial<SavedArmy>): void {
  if (save.version === 2) {
    // v2 → v3: every pig gets its voice rotations. A v2 build kept none — it
    // opened every mission on each pig's first lines — so nought is what the
    // file's pigs have actually said, as far as it ever knew: `Pig::Init`'s
    // own start (lib/game/voiceRotations.ts). A squad that is not a list is
    // left for the checks to refuse.
    if (Array.isArray(save.squad)) {
      for (const pig of save.squad as unknown[]) {
        if (typeof pig === 'object' && pig !== null) (pig as Partial<Pig>).rotations = freshRotations()
      }
    }
    save.version = 3
  }
  if (save.version === 3) {
    // v3 → v4: whether a career was ever chosen, off what the file says. Every
    // pig is born a grunt and only a career's choice takes one out of it, so a
    // rank anywhere, on the roster or on a finished mission's record, is the
    // choice made. A team that lost every such pig in a mission whose record
    // has none reads as never having chosen. The record, `fought`, is read
    // here off the old file and dropped with the rest of it by `parse`.
    const { fought } = save as { fought?: unknown }
    save.careerChosen = [save.squad, ...(Array.isArray(fought) ? fought : [])].some(wearsRank)
    save.version = 4
  }
  if (save.version === 4) {
    // v4 → v5: the army gets its settings. A v4 build wrote none, so the file
    // says nothing of them and the army gets a new team's own.
    save.settings = newArmySettings()
    save.version = 5
  }
  if (save.version === 5) {
    // v5 → v6: every pig gets its loss mark. A v5 build marked nobody — its
    // EDIT SQUAD wrote nothing on the roster — so every pig holds the 2 it was
    // born, drafted or got up with, as far as the file ever knew.
    if (Array.isArray(save.squad)) {
      for (const pig of save.squad as unknown[]) {
        if (typeof pig === 'object' && pig !== null) (pig as Partial<Pig>).lossMark = false
      }
    }
    save.version = 6
  }
  if (save.version === 6) {
    // v6 → v7: every pig gets its face and its origin. A v6 build had only
    // the six nations, whose rows are `{k, k, k, nation}` (0x4D3040): the
    // face is the identity and the origin the team's nation. A squad and pigs
    // that are not ones are left for the checks to refuse.
    if (Array.isArray(save.squad)) {
      for (const pig of save.squad as unknown[]) {
        if (typeof pig !== 'object' || pig === null) continue
        const one = pig as Partial<Pig>
        one.face = one.identity
        one.origin = save.nation
      }
    }
    save.version = 7
  }
  if (save.version === 7) {
    // v7 → v8: the lap byte and each pig's order of death. A v7 build had no
    // lap, so 0, and cleared a pig's order when it got up, so every pig of its
    // file, all standing, holds `Pig::Init`'s −1 as far as it knew. It kept
    // the ROLL at each position won where the debrief stamps the player's own
    // nation (0x484F2E): every position behind the file's gets the stamp now,
    // a paid win's — the training ground's is no paid win. Lists and fields
    // that are not ones are left for the checks to refuse.
    save.lap = FIRST_LAP
    if (Array.isArray(save.squad)) {
      for (const pig of save.squad as unknown[]) {
        if (typeof pig === 'object' && pig !== null) (pig as Partial<Pig>).deathOrder = -1
      }
    }
    const { enemies, position, nation } = save
    if (Array.isArray(enemies) && isCount(position) && isCount(nation)) {
      for (let won = 0; won < position; won++) if (showsDebrief(won)) enemies[won] = nation
    }
    save.version = 8
  }
}

/** Whether a list off the disk holds a pig past GRUNT, class 0. A list or a
 * pig that is not one answers no: the checks after `upgrade` judge those. */
const wearsRank = (pigs: unknown): boolean =>
  Array.isArray(pigs) &&
  pigs.some((pig: unknown) => {
    if (typeof pig !== 'object' || pig === null) return false
    const { rank } = pig as Partial<Pig>
    return isCount(rank) && rank > 0
  })

/** A stable seed for a save: its team name and army, nothing that moves. */
function seedOf(name: string, nation: number): number {
  let hash = 0x50_49_47_53 ^ nation
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193)
  return hash >>> 0
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

function isPig(value: unknown): value is Pig {
  if (typeof value !== 'object' || value === null) return false
  const pig = value as Partial<Pig>
  return (
    typeof pig.name === 'string' &&
    isCount(pig.identity) &&
    isCount(pig.face) &&
    isCount(pig.origin) &&
    isCount(pig.rank) &&
    isCount(pig.missions) &&
    isCount(pig.score) &&
    typeof pig.fell === 'number' &&
    Number.isInteger(pig.fell) &&
    typeof pig.deathOrder === 'number' &&
    Number.isInteger(pig.deathOrder) &&
    isRotations(pig.rotations) &&
    typeof pig.lossMark === 'boolean'
  )
}
