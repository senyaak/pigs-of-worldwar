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
import { GRUNT } from './game'
import { LARD } from './nations'
import { CAMPAIGN_LENGTH, fieldedAt, freeBonus, mapAt, showsDebrief } from './missions'
import { seeded } from './random'
import { endFallen, FIRST_LAP, LAPS_DONE, missionStep, wrapped, type LapByte } from './missionStep'
import { regroup, SQUAD_SIZE, writeBack, type Pig } from './roster'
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
 */
export const SAVE_VERSION = 8

/** One fielded pig as a finished mission recorded it — enough to stand the
 * same squad up again for a replay and to draw its debrief row. */
export interface FoughtPig {
  name: Pig['name']
  identity: Pig['identity']
  face: Pig['face']
  origin: Pig['origin']
  rank: Pig['rank']
}

/**
 * The three KINDS of medal a mission can yield, held apart rather than
 * counted: LEVEL COMPLETE, SURVIVAL BONUS, and the level's own SPECIAL
 * BONUS pickups. `specials` names the PROPOINTs by the map object's id, so
 * a replay knows which one is still lying out there, and BAY's free medal by
 * `FREE_MEDAL`.
 */
export interface Medals {
  completed: boolean
  survived: boolean
  specials: number[]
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
  /**
   * WHICH medals each position has yielded, indexed by position - not how
   * many. `[play]`, 2026-08-26: each medal is tied to what it was FOR - the
   * one picked up on the map, the one for finishing, the one for finishing
   * with nobody lost - so a replay can go and fetch the one still missing.
   *
   * A COUNT could not answer that: finishing with the survival bonus and
   * finishing with a pickup instead both read 2, so a replay that took the
   * pickup this time was paid nothing and the medal still out there was
   * unreachable for ever.
   *
   * Sparse holes read as null (`medalsAt`). The remake's own field: the
   * original has no replay and keeps no such record.
   */
  medals: Medals[]
  /**
   * WHO finished each completed position, indexed by position — the fielded
   * pigs as the mission ended, with the ranks they wore then. A REPLAY
   * fields exactly this squad (`[play]`, 2026-08-26: "надо запоминать каким
   * составом миссия завершилась и переигрывать именно тем составом"), not
   * the live roster, which may have marched on. The remake's own field, like
   * `medals`: the original has no replay. Sparse holes read as null
   * (`foughtAt`), and a position with no record cannot be replayed at all.
   */
  fought: FoughtPig[][]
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

/** The medals a position has yielded, or null where nothing is recorded. */
export const medalsAt = (save: SaveGame, position: number): Medals | null =>
  save.medals[position] ?? null

/** How many medals a record holds - what MISSION SELECT prints as `taken`. */
export const medalCount = (medals: Medals | null): number =>
  medals ? (medals.completed ? 1 : 0) + (medals.survived ? 1 : 0) + medals.specials.length : 0

/** The name BAY's free medal has among `Medals.specials`: a map record's id is
 * a signed 16-bit field (lib/formats/pog.ts), so none can hold this one. */
const FREE_MEDAL = 0x8000

/**
 * The SPECIAL BONUS medals a win at `position` is paid, by name: the ones
 * picked up, and on BAY the free one the debrief's sum starts from
 * (`freeBonus`, lib/game/missions.ts, 0x484846).
 */
export const specialsWon = (position: number, points: readonly number[]): number[] =>
  [...new Set(freeBonus(position) ? [...points, FREE_MEDAL] : points)].sort((a, b) => a - b)

/**
 * What one FINISHED run earned. The training ground earns nothing at all:
 * the exe sends it past the debrief, where the one adder lives, straight to
 * `EndOfMission` (0x47E61F, 0x47E69A..0x47E6B1; `showsDebrief` in
 * lib/game/missions.ts), so it has no medal to pay for. `losses` is the
 * debrief's own count of the fallen (`fallenCount`, lib/game/roster.ts) and
 * `points` the PROPOINTs picked up.
 */
export function medalsWon(position: number, losses: number, points: readonly number[]): Medals {
  if (!showsDebrief(position)) return { completed: false, survived: false, specials: [] }
  return {
    completed: true,
    survived: survivalBonus(position, losses),
    specials: specialsWon(position, points)
  }
}

/** Everything held once a run is added to what already stood. */
export function unionMedals(stood: Medals | null, won: Medals): Medals {
  if (!stood) return won
  return {
    completed: stood.completed || won.completed,
    survived: stood.survived || won.survived,
    specials: [...new Set([...stood.specials, ...won.specials])].sort((a, b) => a - b)
  }
}

/** How many medals a run ADDS to what already stood - what a replay is paid,
 * and zero for a run that only re-earned what the record already held. */
export const gainedOver = (stood: Medals | null, won: Medals): number =>
  medalCount(unionMedals(stood, won)) - medalCount(stood)

/** The squad that finished a position, or null where no record stands — a
 * hole and an empty list both mean "no record", never "field nobody". */
export const foughtAt = (save: SaveGame, position: number): FoughtPig[] | null => {
  const fought = save.fought[position]
  return fought && fought.length > 0 ? fought : null
}

/**
 * A REPLAY finished, and `won` is what it earned. Worth banking only where
 * it holds a medal the record does not: each NEW one pays a token, and the
 * rest were paid when they were first earned. Null when the record already
 * held everything this run managed.
 *
 * This is the whole point of holding the medals apart (`[play]`): a run
 * that finishes with nobody lost, having only ever finished before, earns
 * exactly the SURVIVAL medal - and a count could never have said so.
 */
export function bankReplay(
  save: SaveGame,
  position: number,
  won: Medals,
  now: string
): SaveGame | null {
  const stood = medalsAt(save, position)
  const gained = gainedOver(stood, won)
  if (gained <= 0) return null
  const medals = save.medals.slice()
  medals[position] = unionMedals(stood, won)
  return { ...save, medals, tokens: save.tokens + gained, savedAt: now }
}

/** The map the next mission opens, or null for a finished campaign. */
export const nextMap = (save: SaveGame): string | null => mapAt(save.position)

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
    medals: [],
    fought: [],
    savedAt: now
  }
}

/**
 * What winning a mission is worth in promotion points — `[exe]` now, the
 * debrief's one adder (0x484EFF, `debrief/notes.md`):
 *
 *   1 for finishing, +1 for bringing all five through — and FINAL forgives
 *   two down (0x4848F1) — plus every PROPOINT the five picked up on the
 *   field, plus one on BAY for nothing (0x484846), plus 5 on every fifth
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
 * only ever shown, never awarded - what pays is what was actually picked
 * up, which is why `Medals.specials` names them one by one.
 *
 * It reads the MEDALS rather than counting anything itself: one object says
 * both what the tokens are and what the record keeps, so the two can no
 * longer disagree. They did: play found a mission paying two tokens while
 * its row on MISSION SELECT read 1/2.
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
 * A paid win — every one the debrief shows — stamps the PLAYER's own nation
 * over the enemy at the position played (`SetOpponent(pos − 1, +0x28E)`,
 * 0x484ECD..0x484F2E, `army/campaign-lap.md` § 4).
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
  /** What the run EARNED, medal by medal - unioned onto whatever the
   * position already held (`unionMedals`). */
  won: Medals = { completed: false, survived: false, specials: [] }
): SaveGame {
  const written = writeBack(squad, fieldedAt(save.position))
  const played = { position: save.position, lap: save.lap }
  const step = missionStep(played, endFallen(written))
  const round = wrapped(played, step)
  const { squad: next, drafts } = regroup(written, save.drafts, save.nation)
  const enemies = save.enemies.slice()
  if (showsDebrief(save.position)) enemies[save.position] = save.nation
  const medals = save.medals.slice()
  medals[save.position] = unionMedals(medalsAt(save, save.position), won)
  // WHO finished it goes on the record too, off the squad as the battle left
  // it — before the regroup, so the fallen are still themselves and the
  // ranks are the ones the mission was fought at. A replay fields this.
  const fought = save.fought.slice()
  fought[save.position] = squad
    .slice(0, fieldedAt(save.position))
    .map(({ name, identity, face, origin, rank }) => ({ name, identity, face, origin, rank }))
  return {
    ...save,
    position: step.position,
    lap: step.lap,
    enemies,
    squad: round ? next.map((pig) => ({ ...pig, rank: GRUNT })) : next,
    drafts,
    tokens: round ? 0 : tokens,
    medals,
    fought,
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
  // `medals` is READ, never invented, and never counted back up from the
  // old `best` number: which medal a token stood for is exactly what that
  // number threw away. Malformed rows drop to a hole, which reads as "no
  // record" and lets a replay earn the lot.
  const rows = Array.isArray(save.medals) ? save.medals : []
  save.medals = rows.map((one) =>
    isMedals(one) ? tidyMedals(one) : (undefined as unknown as Medals)
  )
  // `fought` is READ, never invented. A file from before the field existed
  // carries no record, and no record means that position cannot be replayed
  // — the live roster is NOT the squad that fought it (`[play]`,
  // 2026-08-26: "живой ростер может смениться если свины умерли - так что
  // только из сейва"). Malformed rows are dropped to empty, which reads the
  // same as absent; nothing is filled in.
  const recorded = Array.isArray(save.fought) ? save.fought : []
  save.fought = recorded.map((one) =>
    Array.isArray(one) && one.every(isFoughtPig)
      ? one.map(({ name, identity, face, origin, rank }) => ({ name, identity, face, origin, rank }))
      : []
  )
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
    // has none reads as never having chosen.
    save.careerChosen = [save.squad, ...(Array.isArray(save.fought) ? save.fought : [])].some(wearsRank)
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
    // v6 → v7: every pig gets its face and its origin, on the roster and on
    // each finished mission's record. A v6 build had only the six nations,
    // whose rows are `{k, k, k, nation}` (0x4D3040): the face is the
    // identity and the origin the team's nation. Lists and pigs that are not
    // ones are left for the checks to refuse.
    const nation = save.nation
    const stamp = (pigs: unknown): void => {
      if (!Array.isArray(pigs)) return
      for (const pig of pigs as unknown[]) {
        if (typeof pig !== 'object' || pig === null) continue
        const one = pig as Partial<Pig>
        one.face = one.identity
        one.origin = nation
      }
    }
    stamp(save.squad)
    if (Array.isArray(save.fought)) for (const record of save.fought as unknown[]) stamp(record)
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

function isMedals(value: unknown): value is Medals {
  if (typeof value !== 'object' || value === null) return false
  const medals = value as Partial<Medals>
  return (
    typeof medals.completed === 'boolean' &&
    typeof medals.survived === 'boolean' &&
    Array.isArray(medals.specials) &&
    medals.specials.every(isCount)
  )
}

/** A record off the disk, kept to the fields this shape owns. */
const tidyMedals = (medals: Medals): Medals => ({
  completed: medals.completed,
  survived: medals.survived,
  specials: [...new Set(medals.specials)].sort((a, b) => a - b)
})

function isFoughtPig(value: unknown): value is FoughtPig {
  if (typeof value !== 'object' || value === null) return false
  const pig = value as Partial<FoughtPig>
  return (
    typeof pig.name === 'string' &&
    isCount(pig.identity) &&
    isCount(pig.face) &&
    isCount(pig.origin) &&
    isCount(pig.rank)
  )
}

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
