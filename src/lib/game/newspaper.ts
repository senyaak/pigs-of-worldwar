// THE NEWSPAPER — which page a campaign win prints.
//
// The exe's 0x45C700 (`pigmap/notes.md`, second pass): the paper shows only
// on a CAMPAIGN WIN, after the debrief and before the victory films — never
// for the training ground, a loss, an abort or a retry. Three bitmaps out
// of `Language/Tims/Papers/`: the OWN nation's full front page (everything
// baked in), a STORY block keyed in at (23, 144), and a PHOTO at (309, 111).
//
// Which story and photo is the jump table at 0x45CB68 on how many of the FIVE
// front slots count as lost after the win (`paperCount`, lib/game/lossMark.ts),
// none lost split on the points the mission paid; the story turns on the NEW
// position, and six maps have a story of their own.

import { paperCount } from './lossMark'
import { CAMPAIGN, fieldedAt } from './missions'
import { wrapped } from './missionStep'
import { FIELDED, writeBack } from './roster'
import type { SaveGame } from './save'

/** The front pages, in the exe's ART order (0x4CFA78) — index with
 * `nationArt` (lib/game/pigmap.ts). */
export const FRONT_PAGES = [
  'british',
  'american',
  'french',
  'german',
  'russian',
  'japan',
  'teamlard'
] as const

/** The six SPECIAL story pages: completed map id → text page (0x45CB94).
 * Printed on every win but one that counts all five front slots (0x45C808). */
const SPECIAL: Record<number, number> = { 2: 21, 7: 22, 16: 23, 19: 24, 23: 25, 24: 26 }

export interface PaperPage {
  /** The photo, 1..5 — `picNN.bmp`. */
  photo: number
  /** The story, 1..26 — `text<N>.bmp`. */
  story: number
}

/** The page when any pig is lost, where the points are not asked: the photo,
 * and the story its four are counted from (0x45C780, 0x45C7AB,
 * 0x45C7D5). Four or more start at 16, the last of the three-lost stories, so
 * `text20` is never printed: the exe's own slip (docs/facts/exe-fixes.md). */
const lossPage = (lost: number): readonly [photo: number, base: number] =>
  lost <= 2 ? [3, 9] : lost === 3 ? [4, 13] : [5, 16]

/**
 * The page a win prints. `lost` is the paper's count of the five front slots
 * (`paperCount`), `points` what THIS mission just paid, `newPosition` the
 * campaign position AFTER the step (the exe reads it stepped),
 * `completedMapId` the map id of the mission just won.
 *
 * The points are read as the one byte the award is kept in, with no sign
 * (0x484F12, 0x45C724..0x45C72B): an award below nought, medals taken back,
 * reads as more than one.
 */
export function paperFor(
  lost: number,
  points: SaveGame['tokens'],
  newPosition: SaveGame['position'],
  completedMapId: number
): PaperPage {
  const [photo, base] = lost === 0 ? ((points & 0xff) > 1 ? [1, 1] : [2, 5]) : lossPage(lost)
  const special = lost < FIELDED ? SPECIAL[completedMapId] : undefined
  return { photo, story: special ?? base + (newPosition % 4) }
}

/**
 * The page for a campaign win: `before` is the campaign as the battle left
 * it, its dead marked with `fell`, and `after` what the win made of it
 * (`finishMission`, lib/game/save.ts). The paper comes after
 * `Team::EndOfMission` (0x484F38, then 0x47E690), so it reads the position
 * stepped and, when the campaign went round, the points already cleared
 * (0x450A56, 0x450A9B).
 */
export function paperAfterWin(before: SaveGame, after: SaveGame): PaperPage {
  const lost = paperCount(writeBack(before.squad, fieldedAt(before.position)))
  const points = wrapped(before, after) ? 0 : after.tokens - before.tokens
  return paperFor(lost, points, after.position, CAMPAIGN[before.position])
}

/** How long the page stands before it turns itself — 10 000 ms, or any
 * key (0x45CB0E). */
export const PAPER_MS = 10000
