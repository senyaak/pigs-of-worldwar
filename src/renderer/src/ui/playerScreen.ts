// The PLAYER screen — record 12, kind 5: your eight pigs, and what to do next.
//
// The exe draws the squad TWICE over the same grid (0x41D285): a first pass of
// portraits and a second of badges and stripes, both gated on the screen having
// arrived. Slots are read at `team + 64*slot + 0x70`, with the class in the
// byte after it.
//
// **The grid is TWO COLUMNS of five and three, and it stands UP.** The arm runs
// `ebx` 0..1 and `ebp` 0..4 with the slot `ebx*5 + ebp` and skips
// `ebx == 1 && ebp > 2` — and which counter drives which axis was read wrong
// the first time round, so this screen was built five across. It is the outer
// one that steps x, by **462** a column (0x41D3F3 on, `77·ebx` trebled and
// doubled), and the inner one that steps y by `2·37` a row. Five DOWN the left
// edge, three down the right, and everything else on the screen lives between
// them.
//
// Every number below is the arm's own now, through the frontend's scalers
// (`nameScreen.ts` carries how that was settled): the entrance rests at 0, so
// `scaleX(0) - 10` is the x every piece is measured from and the two little
// per-row nudges the arm carries are folded into `ROW_Y`. The BADGES step a
// different column pitch from the portraits — 417 — and are handed, +82 on the
// left column and −69 on the right, so the two columns face inward.
//
// **The lit portrait is the only thing that moves.** Every other pig is
// blitted at 0x1000, unity; the chosen one's WIDTH comes out of `fcos` on
// `[0x512E54]`, an angle that advances 100 of 4096 a frame, and the blit's x
// re-centres it on its own source — the height is pushed unscaled. So it
// breathes sideways.
//
// What a pig WEARS is one byte. `lib/game/ranks.ts` carries the tables: the
// class picks the career's badge (six of them, 52×24) and the step in that
// career picks the stripes, with step 0 wearing none.
//
// **The FURNITURE is the arm's own too, now that its TAIL is read** (0x41D830
// to the `ret` at 0x41DB9C): a panel a column, a dial a column, the team's
// plate and `pigpro`, every one of them at a number out of the exe rather than
// off the eye. The tail also settles what the art IS. `sqpics00..10` are not
// panels at all — they are widget 0's frames 0..5, `sqpic`'s own ARRIVAL, which
// is why nobody recognised them at rest. `parrow1..3` is dead: nothing outside
// the loader and the unload arm ever reads it. `sqarmy` is seeded and never
// blitted. `backgr~1` is blitted by no draw arm — it stays here on play's word
// alone, as the portrait's backing.
//
// Still NOT built: the medals, and `pcflag`'s 10-px shift on a pig wearing a
// pip (`sub edi,0Ah` leaks out of the pip block — ours stands still).

import { loadFrontend, SCREEN, feText } from './barScreen'
import { byId } from './dom'
import type { Font } from './font'
import { drive } from './drive'
import { LAMP_BLINK, widget } from './frames'
import { controller } from '../input/controller'
import { MENU_BINDINGS } from '../input/actions'
import { loadSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { SILENT } from '../audio/bank'
import type { Bank } from '../audio/bank'
import { trackRows } from './mouseRows'
import { mapId } from '../../../lib/game/missions'
import { initPigMenu } from './pigMenu'
import type { PromoteResult } from './pigMenu'
import { initCareerPath } from './careerPath'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { SQUAD_SIZE } from '../../../lib/game/roster'
import type { Pig } from '../../../lib/game/roster'
import type { SaveGame } from '../../../lib/game/save'
import {
  PROMOTE_TEXT,
  careerOf,
  promotionsFrom,
  rankText,
  stepOf
} from '../../../lib/game/ranks'
import { reportFailure } from '../failures/report'
import { drawParticles, loadParticles, spawnCoinTrail, spawnSteam, tickParticles } from './particles/list'
import { FrontendKind } from './particles/kinds'
import { coinQuad } from './particles/coin'
import { SQUAD_STEAM } from './particles/steam'
import { TitledKind, titleBox } from './titleBox'
import { ICON_RISE, boardCentre, missionRows, pigRows } from './playerBoard'

/** A piece of one of the board's lines: words, or one of the markup icons.
 * `after` overrides the gap the board leaves before whatever comes next. */
interface BoardPiece {
  text?: string
  icon?: string
  after?: number
}

/** The six career badges, in the order the exe's own table counts them —
 * `careerOf` returns that order (0x4D29C0's first byte). */
const BADGE: Record<string, string> = {
  heavy: 'pcHweap',
  espionage: 'snipr',
  engineer: 'sappr',
  medic: 'pcmedic',
  commando: 'cmndo',
  hero: 'pcmedal'
}

/** Class 0, which every pig starts as and which wears no class picture at all
 * (`[play]`) — the promotion tree's own root, `lib/game/ranks.ts`. */
const GRUNT = 0

/** Step 1 and step 2 of a career. Step 0 draws none, which is the exe's own
 * `jbe` on the table's second byte (0x41D5A6). **They are `strp1` and
 * `strp2`, not `pip1/2`**: the pass blits `[0x5119CC + 4·step]` (0x41D5EB),
 * and kind 5's loader puts FEBMP 197 and 198 there — decompressed at
 * 0x4234F4 and 0x423509, moved on at 0x423C46 and 0x423C64
 * (`frontend/player-screen.md`). The pips sit at index 0 and below, which
 * the step never reaches. */
const STRIPES = ['strp1', 'strp2']

const ART = [
  'pigbkpc1',
  'pcHweap', 'snipr', 'sappr', 'pcmedic', 'cmndo', 'pcmedal',
  'strp1', 'strp2',
  'bgdark',
  // The PIG MENU's plaque and its medallion's three shades (ui/pigMenu.ts) —
  // kind 6 loads nothing of its own, the family already carries it.
  'swap', 'swap01', 'swap02', 'swap03',
  // The PROMOTION FLAG — on every pig the team can afford to promote.
  'pcflag',
  // The three markup ICONS the board writes with, 22 tall like every icon in
  // that set: `vp` is the TOKEN, `battle` how many battles a pig has fought,
  // `kills` how many it has killed (`frontend/notes.md` — the archive's name
  // is honest, whatever an earlier note said).
  'vp', 'battle', 'kills',
  // The option plate behind START MISSION and the lamps that flank it — three
  // shades, dark to bright, the way the rack's `light1..3` are.
  'sqoptsf', 'lit1', 'lit2', 'lit3',
  // The FURNITURE, every piece of it placed by the arm's tail: `sqpic` is the
  // panel a column stands on, cut short for the right one; `sqname01..06` one
  // widget carrying the TEAM's name across the top; `sqdial01..06` the pig
  // selector, one a column; `pigpro` the picture in front at the bottom.
  'sqpic', 'sqname01', 'sqdial01', 'pigpro', 'backgr~1',
  ...Array.from({ length: 9 }, (_, i) => `face${i + 1}a`)
]

/** `Fesounds.srl` entry 4 — the same click every other frontend screen makes. */
const CLICK = { name: 'CLICK1', gain: 0.6 }
/** ...and what the promotion hint's own move of the light sounds: the kind-5
 * selection arm's click, entry 10 at 20 (0x427E95..0x427E9D). */
const HINT_CLICK = { name: 'CLICK2', gain: 0.2 }

/** START MISSION's lamp, dark to bright — the frames `LAMP_BLINK` counts in
 * (ui/frames.ts), the same three shades the rack's `light1..3` are. */
const LAMPS = ['lit1', 'lit2', 'lit3']

/** Record 12's first item, START MISSION — the one action this screen keeps.
 * The original's second, SAVE TEAM (fetext 51), went with the SAVE ARMY screen:
 * the campaign autosaves, so there is nothing to save by hand (`[play]`,
 * docs/todo.md). The items after them are the pigs, named at runtime, which is
 * why their fetext ids run into the next screen's words (`frontend/notes.md`). */
const START_TEXT = 50

/**
 * The board's own two strings while an OPTION row is lit — **`fetext`, not
 * `gtext`**, which is the surprise in this arm and the reason nothing found it
 * for so long. The card the LEVEL opens with takes its words from `gtext`
 * (ui/titleCard.ts, `gtext 11 + mapId` under "MISSION >2N : >S"); this screen
 * has a table of its own with no format around it — **`fetext 247` "NEXT
 * MISSION =" over `fetext 249 + mapId`** (0x428AC5 and 0x428AEF, which reads
 * the campaign order at 0x4D17F0 with `team+0x53`).
 *
 * The names in the two tables are the same words in a different order, and
 * `fetext 253` carries a literal `/N` — COMMUNICATION/NBREAKDOWN, the one
 * name too wide for the board, wrapped by the DATA rather than by any code.
 */
const NEXT_MISSION_TEXT = 247
const MISSION_NAME_TEXT = 249
/** The line break the frontend's own strings carry (`0x431AC0` on `/N`). Only
 * one mission name uses it, and it is the only one that would not fit. */
const MARKUP_BREAK = '/N'

const ENTERS_FROM = -700

/** How many pigs each column carries: five down the left, three down the
 * right. The arm's own guard is `ebx == 1 && ebp > 2`. */
const COLUMN = [5, 3]

/**
 * Where each piece lands, in FOUR groups, because that is how the screen is
 * actually moved: `rows` is the y every slot shares, `columns` is the x each
 * column decides, `drop` is how far below its row a piece hangs, and the rest
 * belongs to the screen rather than to any column. So a y is set once —
 * `pow.screen.layout.player.drop.badge = 40` moves both columns' badges,
 * `…rows[2] += 3` moves the third row of both — and an x is set on the column
 * it belongs to: `…columns[1].panel.x -= 4`. Then `pow.screen.print()`.
 *
 * **Only the name's drop is guessed now.** Everything else here is read —
 * the pigs off the two loops, the furniture off the tail at 0x41D830, which
 * had never been disassembled and is where every piece below came from.
 */
const LAYOUT = {
  /**
   * The five rows, read off the arm rather than stepped: the y is
   * `flag + 2·(37·row + nudge) + 72` and the two flags are per-row, which is
   * why the pitch is 74, 74, 73, 72 rather than a flat number (0x41D2FF,
   * 0x41D349). Both columns step the same five; the right one stops at three.
   */
  rows: [75, 149, 223, 296, 368],
  /**
   * The SELECTOR's own five rows, which are NOT the portraits' plus a
   * constant: its counter steps `37n/5 + 18` in fifths of a row and rests at
   * `74n + 64` (0x41ED4D), a flat pitch against the portraits' 74, 74, 73, 72.
   * So the dial sits 11 px above the first row and 8 above the last.
   */
  selectorRows: [64, 138, 212, 286, 360],
  /**
   * The BADGE line's own five rows — how far under its row the class picture,
   * its trapezoid and its stripes hang, and **a different number per row**.
   *
   * `[play]`, measured live in the console: 43, 43, 41, 42, 44. It has to be a
   * table and not the one number it used to be because the portraits' rows are
   * not evenly spaced either — their pitch is 74, 74, 73, 72, the exe's two
   * per-row nudges (see `rows`) — so a badge sitting a flat distance under
   * them drifts. It lives beside `rows` for the same reason those do: it is
   * the SLOT's number, not the column's, and both columns read it.
   *
   * **The right column's three were not measured.** Play tuned the left one
   * and did not try the other; it takes the same numbers here until it is
   * measured in play, which is the honest default — the two columns hold the
   * same art on the same rows.
   */
  badgeRows: [43, 43, 41, 42, 44],
  /**
   * One entry a column, carrying every x that column decides.
   *
   * `face` is the portrait: `scaleX(0) − 10 + 462·column + 67`, and a face is
   * 70×60. The badge and the pips step **417** a column and are handed
   * (+82 / −69), so both columns' badges face the middle of the screen — which
   * is why the two are not mirror images of each other.
   *
   * `panel` and `selector` are `mirror`ed on the right column — a negated
   * width, the frontend's own way of drawing a right-hand copy — so their `x`
   * is that copy's RIGHT edge. Both are the tail's own numbers: the panels at
   * 0x41D8BB and 0x41D930, the dials at 0x41ED3D and 0x41EDB4, and the two
   * panels come out exactly symmetric about x 320.
   *
   * **The badge and its stripes carry only an x here.** Their y is `badgeRows`
   * above — a table, because it is a different number on every row — and the
   * trapezoid follows the badge, being that plate's own leg. The arm's own
   * number was 44 (0x74 against the portrait's 0x48), which is what play's
   * five sit either side of.
   *
   * **The NAME is its own box** (`x`, `width`, `y`), not a line hung off the
   * badge — `[play]`, twice over: nothing about the class picture moves it.
   * The exe writes no words for a pig at all (record 12 has just the two
   * actions), so all three numbers are the remake's own and play's to set.
   * The LEFT column's (157, 21) are play's, measured live; the right column's
   * were not tried, and take the left's own relationship to the badge —
   * `badge.x − 4` — until they are (`[CHECK — remake]`).
   */
  columns: [
    {
      face: 57,
      badge: { x: 161 },
      stripes: { x: 181 },
      name: { x: 157, y: 21, width: 70 },
      selector: { x: -32, mirror: false },
      panel: { x: -32, y: -12, width: 298, height: 480, mirror: false }
    },
    {
      face: 519,
      badge: { x: 427 },
      stripes: { x: 447 },
      name: { x: 423, y: 21, width: 70 },
      selector: { x: 672, mirror: true },
      panel: { x: 672, y: -12, width: 298, height: 301, mirror: true }
    }
  ],
  /**
   * **The right panel is the left one CUT SHORT and CAPPED**, which is how the
   * original gets three slots out of a panel built for five. The blit's source
   * rect loses 179 rows (`480 − C[6]`, 0x41D8D8) — exactly the two rows the
   * right column does not have — and then the panel's own top-left corner is
   * pasted on as the bottom end, flipped in BOTH axes (0x41D9EC, both `neg`).
   * `x`/`y` are that flipped copy's right and bottom edges.
   */
  cap: { x: 672, y: 369, width: 120, height: 100 },
  /** The portrait: `width` is what its name is centred across, `inset` how far
   * its backing — the three `backgr~1` entries (`[play]`) — reaches past the
   * face on every side. */
  portrait: { width: 70, inset: 0 },
  /** The TEAM's own plate, `sqname01` 400×96, hung off the top edge:
   * `2·(scaleY(0) − 7)` (0x41DA12). */
  team: { x: 120, y: -14 },
  /**
   * The PROMOTION FLAG, `pcflag` 24×34, on every pig the team can afford to
   * promote (0x41D70E): a rookie's rests at x 203 left and 406 right —
   * `[0x512C70]` walks 0→23 so it flies 23 px toward the centre as it
   * arrives — and its y is `drop` under the pig's row. The exe shifts a
   * pip-wearer's 10 px inboard; ours stands still (`[CHECK — remake]`).
   */
  flag: { x: [203, 406], drop: 49, fly: 23 },
  /**
   * `pigpro` 200×191 at the bottom centre — the arm's LAST blit (0x41DB85),
   * which would stand it in front of everything, and **play ruled it BEHIND
   * the two columns** instead, so `draw` puts it down first. It is **the
   * BOARD**: a black face the title printer writes the team's and the lit
   * pig's numbers across (0x4287CB): the team's tokens, the pig's name, its
   * class, what its next promotion costs, and its two counts side by side.
   * Where each line stands is the printer's own pen, `ui/playerBoard.ts`.
   */
  pigpro: { x: 232, y: 304 },
  board: {
    /** Between a piece of a line and the next. */
    gap: 6,
    /** …and between the two counts on the last line. */
    spread: 24
  },
  /**
   * START MISSION is the tail's OPTION ROW, not the item box this file used
   * to place it by: the boxes fold to (350, 385) side by side with SAVE
   * TEAM's, and both the tail and the original's own screen stack plates at a
   * fixed x 428 — those two boxes are kind 12's, read by the record's number,
   * the mistake the title boxes had too (`ui/titleBox.ts`). `rows[0]` is the
   * plate's top, `2·(H[n] − 6 + 33) − 91` at rest (0x41DA4D), and the lamps
   * sit 16 lower (0x41DABB). SAVE TEAM itself is
   * gone with the SAVE ARMY screen (`[play]`, autosave).
   */
  options: {
    x: 428,
    width: 200,
    /** **Forty-eight lower than the tail's own 337** — `[play]`, twice: first
     * sixteen ("слишком высоко поднято, надо ниже сам элемент"), then the rest
     * of the way, measured live in the console. The number the arm folds to is
     * kept in this comment rather than in the field, since the fold itself is
     * the suspect part (see the note above). The SECOND row is MISSION
     * SELECT's plate, a plate's own pitch under the first — the remake's
     * row, so the 36 is `[CHECK — remake]`. */
    rows: [385, 421],
    /**
     * How far the words sit off the plate's own MIDDLE — zero is centred, and
     * that is what this is now.
     *
     * It used to be a drop from the plate's top edge (38, then 30), which is a
     * number nobody can pick without the art in front of them: play reported
     * the letters low twice running. Centring is the thing that was actually
     * wanted, so the row asks the plate how tall it is and the knob is left
     * here for a nudge either way — and play used it, live, to put the words
     * FOURTEEN above that centre. The plate's window is not its middle.
     */
    text: -14,
    lamp: { x: [429, 601], drop: 16 }
  },
  /** Where the TEAM'S NAME is printed: the title printer's kind-5 arm puts
   * it in kind 5's own title box, (323, 52) 320 + 80, at an origin with no
   * −25 — (201, 30) 250 wide at rest (0x4287CB, `ui/titleBox.ts`). The
   * (299, 77) 400 this used to fold was kind 12's row, read by the record's
   * number. */
  text: { title: titleBox(TitledKind.Player) }
}

/** The lit portrait's swell: `fcos` on an angle that steps 100 of 4096 a frame
 * (0x41D365). The two constants beside it are not decoded, so the DEPTH of the
 * swell is `[CHECK — remake]`; the rate is the exe's. */
const PULSE_STEP = (100 / 4096) * Math.PI * 2
const PULSE_DEPTH = 0.12

const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

export type PlayerLayout = typeof LAYOUT

const cloneLayout = (): PlayerLayout => ({
  rows: [...LAYOUT.rows],
  selectorRows: [...LAYOUT.selectorRows],
  badgeRows: [...LAYOUT.badgeRows],
  columns: LAYOUT.columns.map((column) => ({
    ...column,
    badge: { ...column.badge },
    stripes: { ...column.stripes },
    name: { ...column.name },
    selector: { ...column.selector },
    panel: { ...column.panel }
  })),
  cap: { ...LAYOUT.cap },
  portrait: { ...LAYOUT.portrait },
  team: { ...LAYOUT.team },
  flag: { ...LAYOUT.flag, x: [...LAYOUT.flag.x] },
  pigpro: { ...LAYOUT.pigpro },
  board: { ...LAYOUT.board },
  options: {
    ...LAYOUT.options,
    rows: [...LAYOUT.options.rows],
    lamp: { ...LAYOUT.options.lamp, x: [...LAYOUT.options.lamp.x] }
  },
  text: { title: { ...LAYOUT.text.title } }
})

/** An overlay's e2e window — the pig menu's or the career path's. */
export interface OverlayView {
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  open(): boolean
}

export interface PlayerScreen {
  load(): Promise<void>
  leave(): void
  enter(): void
  /**
   * The squad to show, the team's name and its unspent tokens — the board
   * writes the last of those. Called before the screen is entered, and again
   * whenever an edit moved the save under the screen.
   *
   * `mission` is the MAP the campaign is standing on — what START MISSION
   * would open. The board names it while that row is lit. Null for a campaign
   * that has run out of missions, and for a skirmish, which is the exe's own
   * rule: the board draws nothing at all off a multiplayer record (0x428AA7).
   */
  show(squad: Pig[], teamName: string, tokens: number, mission?: string | null): void
  /**
   * Newly EARNED points: the coins fly in from above onto the board's pile,
   * one every five frames, the counter climbing a point per landing — the
   * exe's own award animation (the read is at the coin block below). Call
   * AFTER `show` (which carries the new total): the chain first takes the
   * award back off the number, then pays it in coin by coin.
   */
  award(points: number): void
  /** How many coins are in the air — what a spec waits on. */
  coins(): number
  /** Which of the ten places is lit: 0..7 a pig, 8 START MISSION,
   * 9 MISSION SELECT. */
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  /** What the BOARD is saying, line by line — the team's tokens first, then
   * either the lit pig's lines or the next mission's. A spec's only way to
   * ask WHICH words are up; that they were PAINTED is a separate question and
   * a canvas read (CLAUDE.md). */
  board(): string[]
  /** The PIG MENU riding over the squad (ui/pigMenu.ts). */
  menu: OverlayView
  /** …and CAREER PATH, the same way (ui/careerPath.ts). */
  career: OverlayView
  layout: PlayerLayout
}

/** The actions live past the eight pigs, the way the name entry's keys
 * live past its letters. */
export const START = SQUAD_SIZE
/** MISSION SELECT — the replay screen's door (`[deliberate]`, the remake's
 * own; play asked for it beside START MISSION, 2026-08-24). */
export const MISSIONS = SQUAD_SIZE + 1
const PLACES = SQUAD_SIZE + 2

/**
 * The replay row's label — a literal: no fetext names a replay (151 is
 * "CHEAT LEVEL SELECT", and this is not the cheat). `[deliberate]`.
 *
 * It says REPLAY and not SELECT because "SELECT MISSION" read as the door to
 * the NEXT one — `[play]`, 2026-08-25: "пусть стоит что-то типа (replay prev
 * missions)". Keep any rewording inside the plate: `LAYOUT.options.width` is
 * 200 pixels of `sqoptsf` and the line is centred across it, so this is about
 * as long as CHARS2 fits there.
 */
const MISSIONS_LABEL = 'REPLAY MISSIONS'

export function initPlayerScreen(handlers: {
  onStart: () => void
  /** The MISSION SELECT row — the replay list opens. */
  onSelectMission: () => void
  /** BACKSPACE with no swap armed, the back routine. */
  onBack: () => void
  /** ESC — the caller opens REALLY QUIT? (0x47ECE1 → 0x47ED73). */
  onEscape: () => void
  /** PROMOTE on the pig menu — the composition root holds the save and
   * answers what happened; the menu picks the sound and whether to stay. */
  promote: (slot: number) => PromoteResult
  /** The armed swap's second pick — both slots, in the order they were
   * chosen. The root writes and calls `show` again. */
  swap: (a: number, b: number) => void
  /** RENAME chose a pig: the name entry opens on it. */
  rename: (slot: number) => void
  /** A CAREER PATH row — true is written and paid. */
  careerPick: (slot: number, to: number) => boolean
  /** Whether the squad is arriving because another frontend record LEFT for
   * it — the one arrival the exe puffs steam on (`steamPair`). The root
   * knows which view came before. */
  afterRecord: () => boolean
  /** The promotion hint, asked every tick the squad itself is on show with the
   * `points` the board stands on: true when it is given on this one
   * (lib/game/promotionHint.ts). */
  hint: (points: SaveGame['tokens']) => boolean
}): PlayerScreen {
  const canvas = byId<HTMLCanvasElement>('player-screen')
  const layout = cloneLayout()
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let bank: Bank = SILENT
  let art: SpriteSet | null = null
  let lit: Font | null = null
  let plain: Font | null = null
  let loaded = false
  let visible = false
  let offset = 0
  let squad: Pig[] = []
  let teamName = ''
  let tokens = 0
  /** What START MISSION would open, or null — see `show`. */
  let mission: string | null = null
  let selection = 0
  /** Which pig the BOARD is about while a PIG is lit. The board never goes
   * blank, so choosing an action leaves it on the pig that was last lit — and
   * START MISSION has a subject of its own, the next mission (`writeBoard`). */
  let boardPig = 0
  let pulse = 0
  /** **Each column's selector is its own and only travels UP and DOWN**
   * (`[play]`), so a column remembers which of its rows was last lit and keeps
   * its dial there while the other column, or an action, is chosen. */
  const columnRow = [0, 0]

  const driveOn = drive(ENTERS_FROM)
  /** The action lamps — one per plate row — blinking while their row is lit
   * and resting on the dark frame while it is not: the rack's script, one
   * screen over. */
  const actionLamps = LAYOUT.options.rows.map(() => widget(0))
  let leaving: (() => void) | null = null

  /** SWAP POSITION's armed pig, or −1 — the exe's `[0x4C0C58]`, and the one
   * portrait that BREATHES in the original (the selection swell below is the
   * remake's own, kept `[deliberate]`). */
  let armed = -1
  /** The squad DIMS behind an overlay — `[+0x20]` 120 → 80 at 4 a tick — so
   * this counts 0..DIM_TICKS and the shade is drawn from it. */
  let dim = 0
  const DIM_TICKS = 10
  /** …and 80/120 of lit is a third of the way to black. */
  const DIM_SHADE = 1 / 3
  /** The floating spend — the exe's 0x4196E0 popup, pinned at (323, 189).
   * How long it stands is `[CHECK — remake]`. */
  let spent: { cost: number; ticks: number } | null = null
  const SPENT = { x: 323, y: 189, ticks: 24 }
  /** The promotion flag's arrival — `[0x512C70]`, walked 0 → 23. */
  let flagFly = 0

  /**
   * THE FLYING TOKENS — the exe's own coin system, read 2026-08-24
   * (0x4196E0/0x419800/0x4197D0/0x419950, notes in the disasm repo). Newly
   * AWARDED points fly IN from above the screen onto the `pigpro` board's
   * pile; a promotion's SPEND flies OFF the bottom from the same pile. One
   * coin every five frames; each axis is a jittered damped spring — +/-5 a
   * frame² toward the target, velocity ×100/128 with ±6 of jitter, snapped
   * inside 6. The COUNTER is part of the show: the whole award is taken off
   * the displayed number when the chain starts and every landing coin puts
   * ONE back, so the board climbs coin by coin — the exe's `team+0x50`
   * arithmetic exactly. `y` runs in the exe's HALF-VERTICAL space and is
   * doubled at the draw, as its blitter does. The landing is COINFLIP, the
   * spend's exit COINDROP (FESounds ids 23/22, both at 0x419xxx call
   * sites). The exe's quad is TEXTURED and additive, centred at
   * (x−10, (y−10)·2), and its art is entry 1 of the frontend's particle
   * archive, `promopnt` (docs/facts/frontend-particles.md); ours still
   * wears the `vp` coin on the exe's 40 px square (ui/particles/coin.ts),
   * `[CHECK — remake]`, until the coin moves
   * onto the frontend's particle list (ui/particles/list.ts), where the
   * steam clouds already are. Every tick, after its motion and its
   * landing test, a coin leaves a SPARKLE behind it on that list
   * (`spawnCoinTrail`, 0x4198E1..0x419928).
   */
  interface Coin {
    x: number
    y: number
    vx: number
    vy: number
    /** 0 an award arriving, 1 a spend leaving — the exe's `+0x18`. */
    kind: 0 | 1
    age: number
  }
  /** The pile on the board — the exe's landing spot (323, 189 half-res). */
  const COIN_REST = { x: 323, y: 189 }
  /** A spend coin dies past this (half-res) — off the bottom. */
  const COIN_GONE = 300
  const COIN_STAGGER = 5
  let coins: Coin[] = []
  /** Coins still owed to each chain — the exe's `[0x511784]`, split by kind. */
  let owedIn = 0
  let owedOut = 0
  /** An award announced before the screen ARRIVED — the exe consumes its
   * flag only once the slide-in is done (`[0x512E48]`), and so does this. */
  let awardPending = 0

  const spawnCoin = (kind: 0 | 1): void => {
    coins.push(
      kind === 0
        ? { x: 320 + Math.floor(Math.random() * 200), y: -20, vx: 0, vy: 0, kind, age: 0 }
        : { x: COIN_REST.x, y: COIN_REST.y, vx: 0, vy: 0, kind, age: 0 }
    )
  }

  /** One axis of the exe's glide (0x4199D0): accelerate at 5 toward the
   * target, damp ×100/128 with ±6 of jitter, snap inside 6. */
  const glide = (pos: number, vel: number, target: number): [number, number] => {
    let at = pos + vel
    let speed = vel + (at < target ? 5 : -5)
    speed = Math.trunc(((speed + Math.floor(Math.random() * 13) - 6) * 100) / 128)
    if (Math.abs(at - target) < 6) at = target
    return [at, speed]
  }

  const tickCoins = (): void => {
    if (awardPending > 0 && driveOn.phase() === 'here') {
      // The chain starts: the whole award leaves the number at once and
      // comes back a coin at a time (the exe's ctor does `-= count` here).
      tokens -= awardPending
      owedIn += awardPending - 1
      awardPending = 0
      spawnCoin(0)
    }
    for (let i = coins.length - 1; i >= 0; i--) {
      const coin = coins[i]
      coin.age++
      // Each coin spawns its successor at age five — the exe's stagger.
      if (coin.age === COIN_STAGGER) {
        if (coin.kind === 0 && owedIn > 0) {
          owedIn--
          spawnCoin(0)
        } else if (coin.kind === 1 && owedOut > 0) {
          owedOut--
          spawnCoin(1)
        }
      }
      const target = coin.kind === 0 ? COIN_REST : { x: 320, y: 320 }
      ;[coin.x, coin.vx] = glide(coin.x, coin.vx, target.x)
      ;[coin.y, coin.vy] = glide(coin.y, coin.vy, target.y)
      // The trail: one sparkle round the coin's new point, the tick it lands
      // or leaves included — the exe spawns it after the test either way.
      spawnCoinTrail(coin.x, coin.y)
      if (coin.kind === 0 && coin.x === COIN_REST.x && coin.y === COIN_REST.y) {
        tokens++
        bank.play('COINFLIP', { gain: 1 })
        coins.splice(i, 1)
      } else if (coin.kind === 1 && coin.y > COIN_GONE) {
        bank.play('COINDROP', { gain: 1 })
        coins.splice(i, 1)
      }
    }
  }

  /** A promotion PAID: the cost flies off the pile and out the bottom —
   * the exe's promote arms spawn exactly this (0x42BE12/0x42C6A2). */
  const spendCoins = (cost: number): void => {
    if (cost <= 0) return
    owedOut += cost - 1
    spawnCoin(1)
  }

  /**
   * THE SQUAD'S STEAM — two clouds, from the top right drifting down and from
   * under the bottom left rising (ui/particles/steam.ts, `SQUAD_STEAM`). The
   * exe spawns the pair at two moments of record 12's life:
   *
   * - when it ARRIVES because the record before it has finished leaving
   *   (0x42A399, the arrival path of 0x42A190) — so not when it is the
   *   frontend's first record after a battle, and not when an overlay over it
   *   closes (0x42A32F unlinks those and returns);
   * - when it is LEFT — the record-leave hook 0x42D680, whose kind-5 arm is
   *   0x42D6DE, run on the record being left by every record change (0x42DD5B,
   *   back 0x42DB95) and by action 3 (0x42C6D4), which is how RENAME and
   *   CAREER PATH open over it. The pig menu's own link (action 2) does not.
   *
   * The clouds live on the frontend's one list, so a pair spawned on the way
   * out is seen over the screen that comes next.
   */
  const steamPair = (): void => {
    for (const spawn of SQUAD_STEAM) spawnSteam(spawn)
  }

  const menu = initPigMenu({
    promote: (slot) => handlers.promote(slot),
    onSwap: (slot) => {
      armed = slot
    },
    onRename: (slot) => {
      steamPair()
      handlers.rename(slot)
    },
    onSpent: (cost) => {
      spent = { cost, ticks: SPENT.ticks }
      spendCoins(cost)
    },
    onCareer: (slot) => {
      steamPair()
      career.open(slot)
    }
  })
  const career = initCareerPath({
    pick: (slot, to) => handlers.careerPick(slot, to),
    onSpent: (cost) => {
      spent = { cost, ticks: SPENT.ticks }
      spendCoins(cost)
    },
    onClosed: () => {}
  })
  /** Whether either overlay holds the screen — input goes to it and the
   * squad dims under it. */
  const overlaid = (): boolean => menu.state() !== 'closed' || career.state() === 'open'

  const step = (by: number): void => {
    const next = (selection + by + PLACES) % PLACES
    if (next === selection) return
    selection = next
    if (selection < SQUAD_SIZE) {
      const column = selection < COLUMN[0] ? 0 : 1
      columnRow[column] = column === 0 ? selection : selection - COLUMN[0]
      boardPig = selection
    }
    bank.play(CLICK.name, { gain: CLICK.gain })
  }

  /** THE PROMOTION HINT's part of this screen: the light goes to the first pig
   * and clicks (0x42CD19..0x42CD31). The exe asks while the squad is the record
   * on show (0x42CCE0), so not under an overlay and not on the way out, and it
   * takes an award off the team before it asks (0x419762 inside the walker
   * 0x427756, the hint after it at 0x42775B): `tokens` still holds one that
   * waits for the screen to stand, so it comes off here. */
  const giveHint = (): void => {
    if (overlaid() || leaving !== null) return
    if (!handlers.hint(tokens - awardPending)) return
    selection = 0
    columnRow[0] = 0
    boardPig = 0
    bank.play(HINT_CLICK.name, { gain: HINT_CLICK.gain })
  }

  /** Up and down walk the list in order — which, the grid standing up, is down
   * one column and on into the other. Left and right cross between the two
   * columns at the same row, and between the two actions. */
  const vertical = (by: number): void => step(by)
  const sideways = (by: number): void => {
    if (selection >= SQUAD_SIZE) {
      step(by)
      return
    }
    const column = selection < COLUMN[0] ? 0 : 1
    const row = column === 0 ? selection : selection - COLUMN[0]
    const other = column === 0 ? 1 : 0
    const landing = Math.min(row, COLUMN[other] - 1)
    step((other === 0 ? landing : COLUMN[0] + landing) - selection)
  }

  /** `Fesounds.srl` 12, `Indu037` at 100 — every pig click (0x42BC83), the
   * one that opens the menu and the one that completes a swap alike. */
  const PIG_CLICK = { name: 'INDU037', gain: 1.0 }

  const choose = (): void => {
    if (driveOn.phase() !== 'here') return
    if (selection < SQUAD_SIZE) {
      if (!squad[selection]) return
      bank.play(PIG_CLICK.name, { gain: PIG_CLICK.gain })
      if (armed >= 0) {
        // The second pick of a SWAP: the whole pigs change places and the
        // squad disarms — the root writes and shows the moved roster.
        handlers.swap(armed, selection)
        armed = -1
        return
      }
      menu.open(selection, squad[selection].rank)
      return
    }
    if (selection === START) {
      leaving = handlers.onStart
      driveOn.leave()
      steamPair()
      return
    }
    if (selection === MISSIONS) {
      leaving = handlers.onSelectMission
      driveOn.leave()
      steamPair()
    }
  }

  const navigate = (go: () => void): void => queueMicrotask(go)

  controller.onAction((action) => {
    if (!visible) return
    // An overlay holds the screen while it is up.
    if (menu.state() !== 'closed') {
      menu.handle(action)
      return
    }
    if (career.state() === 'open') {
      career.handle(action)
      return
    }
    if (action === 'menuUp') vertical(-1)
    else if (action === 'menuDown') vertical(1)
    else if (action === 'menuLeft') sideways(-1)
    else if (action === 'menuRight') sideways(1)
    else if (action === 'menuSelect') choose()
    else if (action === 'menuBack') {
      // Refused until the screen stands (`[0x512E48]`), and with a swap armed
      // it only disarms (0x42D7ED) — no leaving, no sound.
      if (driveOn.phase() !== 'here') return
      if (armed >= 0) {
        armed = -1
        return
      }
      steamPair()
      navigate(handlers.onBack)
    } else if (action === 'menuEscape') {
      steamPair()
      navigate(handlers.onEscape)
    }
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)

  /**
   * THE MOUSE (ui/mouseRows.ts), which play asked for by name: the light walks
   * to whatever the pointer rests on, a place a tick, and a click on the lit
   * place chooses it — a pig opens its menu, START MISSION leaves.
   *
   * The rows are the nine places in `selection`'s own order: eight portraits
   * off `place(slot)` at the portrait's own size, then the option plate.
   * While an OVERLAY is up, the OVERLAY's own boxes take the list instead —
   * the pig menu's three rows, the career path's four icons (play: "все
   * добавляемые элементы мышкой тоже кликались") — so the pointer never
   * lights a pig underneath one.
   */
  const mouse = trackRows(
    canvas,
    () => {
      if (!art) return []
      if (overlaid()) {
        if (menu.state() === 'here') return menu.rows()
        if (career.state() === 'open') return career.rows(art)
        return []
      }
      const face = art.get('face1a')
      const plate = art.get('sqoptsf')
      const places = Array.from({ length: SQUAD_SIZE }, (_, slot) => {
        const at = place(slot)
        return { x: at.x, y: at.y + offset, width: face.width, height: face.height }
      })
      return [
        ...places,
        // The plate ART is far taller than the rows' 36 px pitch and its
        // CONTENT sits centred — the letters land around `rowY + pitch`, a
        // full pitch below the layout row. Two mouse bugs came off that, in
        // turn: boxes at the art's height had START swallowing the whole
        // REPLAY band ("хавер тоже не выделяет" — every y in 370..470 read
        // as row 8), and boxes cut at the NEXT row put the boundary through
        // the middle of START's own word ("replay mission залезает на
        // верхнюю кнопку"). Both measured off the real canvas: the labels'
        // pixels change at 414..429 and 443..468, centres 36 apart. So a
        // row's hit band is one pitch tall, CENTRED on `rowY + pitch`.
        ...layout.options.rows.map((rowY, _i, rows) => {
          const pitch = rows[1] - rows[0]
          return {
            x: layout.options.x,
            y: rowY + pitch / 2 + offset,
            width: plate.width,
            height: pitch
          }
        })
      ]
    },
    // Choosing rides the light: the click queues in `mouseRows` and lands in
    // `advance` when the walk arrives — overlays and list alike — so a click
    // on an unlit place is walked to and taken, not swallowed.
    () => {}
  )

  /** Which column and row slot `n` stands in — five down, then three. The
   * ROW comes back with it because the badge line is placed by its own
   * per-row table (`badgeRows`) rather than by a drop off `y`. */
  const place = (slot: number): { column: number; row: number; x: number; y: number } => {
    const column = slot < COLUMN[0] ? 0 : 1
    const row = column === 0 ? slot : slot - COLUMN[0]
    return { column, row, x: layout.columns[column].face, y: layout.rows[row] }
  }

  const centred = (font: Font, text: string, x: number, width: number): number =>
    Math.round(x + (width - font.measure(text)) / 2)

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !lit || !plain) return
    const sprites = art
    const light = lit
    const dark = plain
    offset = driveOn.offset()
    context.drawImage(sprites.get('pigbkpc1').image, 0, 0)

    // The FURNITURE goes down first, everything else stands on it. Positions
    // are `[CHECK — remake]` and meant to be nudged; what each piece is, is not.
    const put = (name: string, x: number, y: number): void =>
      context.drawImage(sprites.get(name).image, x, y + offset)
    /** A piece of `sqpic`, flipped in either axis — which is how the original
     * draws every right-hand copy on this screen, by negating the blit's own
     * width (and, for the cap, its height too). `x`/`y` are the drawn copy's
     * right and bottom edges wherever an axis is flipped. */
    const cut = (
      x: number, y: number, width: number, height: number,
      flipX: boolean, flipY: boolean
    ): void => {
      const image = sprites.get('sqpic').image
      context.save()
      context.scale(flipX ? -1 : 1, flipY ? -1 : 1)
      context.drawImage(
        image,
        0, 0, width, height,
        flipX ? -x : x,
        (flipY ? -(y + offset) : y + offset),
        width, height
      )
      context.restore()
    }

    // `pigpro` FIRST, so the two column panels stand OVER its edges — and it
    // is the BOARD: five lines about the team and the lit pig, written across
    // its black face (`[play]`).
    //
    // **This is NOT the arm's order.** 0x41DB85 blits `pigpro` LAST, in front
    // of everything, and that is what this file used to do. Play saw it in
    // the game and ruled the other way: the board belongs BEHIND the two
    // columns. The board is 200 wide at x 232 and the panels close to 266 and
    // 374, so a strip either side of it tucks under them — which is the whole
    // visible difference, the portraits themselves never reaching it.
    put('pigpro', layout.pigpro.x, layout.pigpro.y)
    writeBoard(context, sprites, light)

    // One panel a column — and the RIGHT one is the left one cut short and
    // capped, which is how three slots come out of a panel built for five.
    for (const column of layout.columns) {
      const panel = column.panel
      cut(panel.x, panel.y, panel.width, panel.height, panel.mirror, false)
      if (!panel.mirror) continue
      cut(layout.cap.x, layout.cap.y, layout.cap.width, layout.cap.height, true, true)
    }
    put('sqname01', layout.team.x, layout.team.y)

    for (let slot = 0; slot < SQUAD_SIZE; slot++) {
      const pig = squad[slot]
      if (!pig) continue
      const at = place(slot)
      const y = at.y + offset

      // The PORTRAIT, on its own backing — `backgr~1`, which is what the enter
      // arm builds into the two slots the arm blits beside every face.
      const face = sprites.get(`face${(pig.identity % 9) + 1}a`)
      const backing = sprites.get('backgr~1')
      const inset = layout.portrait.inset
      context.drawImage(
        backing.image,
        at.x - inset, y - inset,
        face.width + inset * 2, face.height + inset * 2
      )

      // The breathing is the arm's — WIDTH scaled, the blit re-centred on its
      // source, the height pushed as it is. In the exe the ONLY pig that
      // breathes is the SWAP-ARMED one (`[0x4C0C58]`, frontend/notes.md);
      // breathing the lit one too is the remake's own cursor, `[deliberate]`.
      const swell =
        slot === selection || slot === armed ? 1 + PULSE_DEPTH * Math.cos(pulse) : 1
      const width = face.width * swell
      context.drawImage(
        face.image,
        Math.round(at.x + (face.width - width) / 2),
        Math.round(y),
        Math.round(width),
        face.height
      )

      // The TRAPEZOID under the name plate, which is what the class badge
      // stands in. **It is `bgdark` for every slot** (`[play]`, against the
      // shipped screen — the right-hand three wear the dark one too), and the
      // arm agrees: the blit at 0x41D6BC has one sprite, `[0x5119E8]`, and
      // that slot holds `bgdark`. The fielded-five/reserve-three reading this
      // file used to draw `bglight` on was wrong.
      const column = layout.columns[at.column]
      const leg = sprites.get('bgdark')
      const badge = sprites.get(BADGE[careerOf(pig.rank)] ?? 'pcHweap')
      const legX = column.badge.x - Math.round((leg.width - badge.width) / 2)
      // The badge line hangs by the ROW's own number, not by one the column
      // holds: the rows are unevenly pitched, so this is a table (`badgeRows`).
      const badgeY = y + layout.badgeRows[at.row]
      context.drawImage(leg.image, legX, badgeY)

      // The CAREER's badge, and the stripes of its step — 0 wears none. Both
      // sit inboard of the portrait, on the column's own hand.
      //
      // **A GRUNT wears NO badge** (`[play]`): class 0 shares group 0 with the
      // heavy career, so the table alone would give it that career's picture,
      // and the original shows a pig with no class at all until it is promoted.
      // The trapezoid stays — it is the plate's own leg, not the badge's.
      if (pig.rank !== GRUNT) {
        context.drawImage(badge.image, column.badge.x, badgeY)
      }
      const step_ = stepOf(pig.rank)
      if (step_ > 0) {
        const stripes = sprites.get(STRIPES[step_ - 1] ?? STRIPES[0])
        context.drawImage(stripes.image, column.stripes.x, badgeY)
      }

      // The PROMOTION FLAG — this pig can be promoted RIGHT NOW (0x41D70E).
      // The exe's four gates fold to two here: the screen has arrived, and a
      // way out of the class is within the team's tokens. It flies its last
      // 23 px toward the centre as it lands.
      if (
        driveOn.phase() === 'here' &&
        promotionsFrom(pig.rank).some((way) => way.cost <= tokens)
      ) {
        const flag = sprites.get('pcflag')
        const short = layout.flag.fly - flagFly
        const x = at.column === 0 ? layout.flag.x[0] - short : layout.flag.x[1] + short
        context.drawImage(flag.image, x, at.y + layout.flag.drop + offset)
      }

      // Its NAME, in a BOX OF ITS OWN — `[play]`: "имена привязаны к
      // columns[0].badge зачем-то, но имена отдельно". It used to be centred
      // on the trapezoid and dropped by the badge's own number, so every nudge
      // of the class picture dragged the letters with it and the name could
      // not be placed at all without moving the badge. It has an x, a width
      // and a y like every other piece now, and the default puts it across
      // the portrait's own top edge. The RANK is still the badge and the pips
      // beside it; the arm writes no words for a pig at all.
      const font = slot === selection ? light : dark
      font.draw(
        context,
        pig.name,
        centred(font, pig.name, column.name.x, column.name.width),
        y + column.name.y
      )
    }

    // A SELECTOR a column, each on its column's own last-lit row: it rides up
    // and down its own column and never crosses to the other. Both are always
    // drawn, and the right one is mirrored to face its own column.
    layout.columns.forEach((column, index) => {
      const row = Math.min(columnRow[index], COLUMN[index] - 1)
      const dial = sprites.get('sqdial01')
      const y = layout.selectorRows[row] + offset
      if (!column.selector.mirror) {
        context.drawImage(dial.image, column.selector.x, y)
        return
      }
      context.save()
      context.scale(-1, 1)
      context.drawImage(dial.image, -column.selector.x, y)
      context.restore()
    })

    // START MISSION on the tail's own option row, on its plate with its two
    // lamps. It is the screen's only action now — SAVE TEAM went with the
    // autosave (`[play]`).
    //
    // **THE LAMPS LIGHT WHEN THE ROW IS LIT**, which is the rack's own
    // behaviour one screen over (ui/barScreen.ts): the lit row's lamp runs
    // script 1002 and every other rests on the dark frame. This screen drew
    // `lit1` — the dark one — flat, whatever was selected, and play saw an
    // action that never answers ("Старт меню не загорается когда выбрано —
    // должны лампочки загораться зелёным").
    const options = layout.options
    const plate = sprites.get('sqoptsf')
    const rowLabels = [feText(START_TEXT), MISSIONS_LABEL]
    options.rows.forEach((rowY, row) => {
      put('sqoptsf', options.x, rowY)
      const lampWidget = actionLamps[row]
      const lamp = LAMPS[Math.min(lampWidget?.frame() ?? 0, LAMPS.length - 1)] ?? LAMPS[0]
      options.lamp.x.forEach((x) => put(lamp, x, rowY + options.lamp.drop))
      const label = rowLabels[row] ?? ''
      const font = selection === SQUAD_SIZE + row ? light : dark
      // Centred in the plate rather than dropped from its top edge, with
      // `options.text` a nudge off that centre (see the layout).
      font.draw(
        context,
        label,
        centred(font, label, options.x, options.width),
        rowY + Math.round((plate.height - font.height) / 2) + options.text + offset
      )
    })

    // The team's own name across the top, which is what the player just typed.
    if (teamName) {
      light.draw(
        context,
        teamName,
        centred(light, teamName, layout.text.title.x, layout.text.title.width),
        layout.text.title.y + offset
      )
    }

    // An OVERLAY dims the squad to two thirds under it — the exe ramps the
    // record's own brightness 120 → 80 — and stands on top, bright.
    if (dim > 0) {
      context.fillStyle = `rgba(0, 0, 0, ${((dim / DIM_TICKS) * DIM_SHADE).toFixed(3)})`
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
    menu.draw(context, sprites, dark)
    career.draw(context, sprites, light)

    // The floating spend — the number of points a promotion just took,
    // pinned where the exe pins its popup.
    if (spent) light.draw(context, String(spent.cost), SPENT.x, SPENT.y)

    // The FLYING TOKENS, over everything — the exe draws its coins after the
    // whole frontend (0x418892). The exe's 40 px square, centred at
    // (x − 10, 2(y − 10)) (ui/particles/coin.ts, 0x419950), the `vp` coin
    // standing in for `promopnt` (see the read above).
    for (const coin of coins) {
      const face = sprites.get('vp')
      const quad = coinQuad(coin.x, coin.y)
      context.drawImage(face.image, quad.left, quad.top, quad.size, quad.size)
    }
    // And the frontend's particle list over all of it (ui/particles/list.ts).
    drawParticles(context)
  }

  /** One line of the board: pieces laid out left to right and centred as a
   * group, a piece being either words or one of the markup icons. */
  const boardLine = (
    context: CanvasRenderingContext2D,
    sprites: SpriteSet,
    font: Font,
    y: number,
    pieces: BoardPiece[]
  ): void => {
    const board = layout.board
    const widthOf = (piece: BoardPiece): number =>
      piece.text !== undefined ? font.measure(piece.text) : sprites.get(piece.icon ?? '').width
    const after = (piece: BoardPiece): number => piece.after ?? board.gap
    const total = pieces.reduce(
      (width, piece, i) => width + widthOf(piece) + (i < pieces.length - 1 ? after(piece) : 0),
      0
    )
    let x = Math.round(boardCentre() - total / 2)
    for (const piece of pieces) {
      if (piece.text !== undefined) font.draw(context, piece.text, x, y + offset)
      else context.drawImage(sprites.get(piece.icon ?? '').image, x, y - ICON_RISE + offset)
      x += widthOf(piece) + after(piece)
    }
  }

  /**
   * WHAT the board is about — the one decision `writeBoard` and the debug
   * report both make, so the words a spec reads cannot drift from the words
   * that are drawn.
   *
   * **START MISSION lit means the MISSION**, `[play]`: "когда наводится на
   * старт мишн на экране отряда, там показывается что следующая миссия
   * называется такто". A PIG lit means that pig — and the board holds it while
   * the light sits on START MISSION, because that row's own subject is the
   * mission and the pig underneath is what a player was just reading.
   *
   * **REPLAY MISSIONS lit means NOTHING**, and that is play's own report:
   * "селект мишн кнопка показывает в инфе первого свина". The row has no
   * subject — it opens a list — and falling through to `boardPig` printed
   * whichever pig happened to be lit last, which on a freshly entered screen
   * is slot 0. So the board goes to its tokens line alone.
   */
  type BoardSubject = { kind: 'mission'; name: string } | { kind: 'pig'; pig: Pig }
  const boardSubject = (): BoardSubject | null => {
    if (selection === MISSIONS) return null
    if (selection === START) {
      const id = mission ? mapId(mission) : -1
      if (id < 0) return null
      return { kind: 'mission', name: feText(MISSION_NAME_TEXT + id) }
    }
    const pig = squad[boardPig]
    return pig ? { kind: 'pig', pig } : null
  }

  /** …the same board as WORDS, for a spec. The tokens line first, whatever is
   * lit, because they are the TEAM's rather than any pig's. Empty while
   * CAREER PATH stands on the board, exactly as `writeBoard` leaves it. */
  const boardText = (): string[] => {
    if (career.state() === 'open') return []
    const subject = boardSubject()
    const rows = [String(tokens)]
    if (!subject) return rows
    if (subject.kind === 'mission') {
      return [...rows, feText(NEXT_MISSION_TEXT), ...subject.name.split(MARKUP_BREAK)]
    }
    const ways = promotionsFrom(subject.pig.rank)
    return [
      ...rows,
      subject.pig.name,
      feText(rankText(subject.pig.rank)),
      ...(ways.length > 0
        ? [`${feText(PROMOTE_TEXT)} ${Math.min(...ways.map((way) => way.cost))}`]
        : []),
      `${subject.pig.missions} ${subject.pig.score}`
    ]
  }

  const writeBoard = (
    context: CanvasRenderingContext2D,
    sprites: SpriteSet,
    font: Font
  ): void => {
    // CAREER PATH writes ON this board — its title, the career name and the
    // four icons land on the board's face — so the board's own lines make way
    // while it is up. Leaving them was the bug play reported: the lit pig's
    // stale lines standing under the career words. `[play]`, 2026-08-26.
    if (career.state() === 'open') return
    const gap = layout.board.gap
    // The TOKENS are the TEAM's line, not a pig's, so they stand whatever is
    // lit — the mission below included. Every line's y is the printer's pen
    // (ui/playerBoard.ts), and the tokens' is the same whichever follows.
    const subject = boardSubject()
    const tokensTop = missionRows(0).tokens
    boardLine(context, sprites, font, tokensTop, [{ icon: 'vp' }, { text: String(tokens) }])
    if (!subject) return

    // The MISSION, in the arm's own shape (0x428A95): a BLANK line under the
    // points, then "NEXT MISSION =", then the name. The blank is why the
    // caption starts on the board's THIRD row while a pig's name starts on its
    // second — the exe writes a newline before it and nothing on that line.
    //
    // The name wraps only where its own string says to: `fetext 253` carries a
    // literal `/N` and no other name does, so the DATA does the one break that
    // is needed and this file does not measure anything.
    if (subject.kind === 'mission') {
      const parts = subject.name.split(MARKUP_BREAK)
      const rows = missionRows(parts.length)
      boardLine(context, sprites, font, rows.caption, [{ text: feText(NEXT_MISSION_TEXT) }])
      parts.forEach((line, i) => boardLine(context, sprites, font, rows.name[i], [{ text: line }]))
      return
    }

    const pig = subject.pig
    // What the cheapest way out of this class costs. A HERO has none, and its
    // line is left off rather than written with a dash.
    const ways = promotionsFrom(pig.rank)
    const rows = pigRows(ways.length > 0)
    boardLine(context, sprites, font, rows.name, [{ text: pig.name }])
    boardLine(context, sprites, font, rows.rank, [{ text: feText(rankText(pig.rank)) }])
    if (rows.promote !== null) {
      boardLine(context, sprites, font, rows.promote, [
        { text: feText(PROMOTE_TEXT) },
        { icon: 'vp' },
        { text: String(Math.min(...ways.map((way) => way.cost))) }
      ])
    }
    // The counts: how many battles, how many kills, with the board's own wider
    // gap between the pairs — the TWO counts the original prints, the slot's
    // missions and score behind the `battle` and `kills` icons
    // (`frontend/player-screen.md` § The BOARD's words, 0x428A59..0x428A8B).
    boardLine(context, sprites, font, rows.counts, [
      { icon: 'battle' },
      { text: String(pig.missions), after: gap + layout.board.spread },
      { icon: 'kills' },
      { text: String(pig.score) }
    ])
  }

  const advance = (): void => {
    driveOn.tick()
    // The pointer moves the light one place a tick, the way every other screen
    // that has the mouse does it (ui/mouseRows.ts) — so the click, the board
    // and each column's remembered row all go through `step` as usual.
    const hovered = mouse.hovered()
    if (hovered >= 0) {
      // The overlays' light first: the medallion slides a row a tick, the
      // career carousel steps an icon a tick — the same walk the keys make.
      if (menu.state() === 'here') {
        if (hovered === menu.selected()) {
          const clicked = mouse.clicked()
          mouse.clear()
          if (clicked) menu.handle('menuSelect')
        } else menu.handle(hovered > menu.selected() ? 'menuDown' : 'menuUp')
      } else if (career.state() === 'open') {
        if (hovered === career.selected()) {
          const clicked = mouse.clicked()
          mouse.clear()
          if (clicked) career.handle('menuSelect')
        } else career.handle(hovered > career.selected() ? 'menuRight' : 'menuLeft')
      } else if (hovered === selection) {
        const clicked = mouse.clicked()
        mouse.clear()
        if (clicked) choose()
      } else step(hovered > selection ? 1 : -1)
    }
    pulse += PULSE_STEP
    // Each action's lamp: blinking while its row is lit, dark otherwise.
    actionLamps.forEach((lamp, row) => {
      if (selection === SQUAD_SIZE + row) {
        if (!lamp.walking()) lamp.play(LAMP_BLINK)
      } else if (lamp.frame() !== 0) lamp.goTo(0)
      lamp.tick()
    })
    if (driveOn.phase() === 'here' && flagFly < layout.flag.fly) flagFly++
    tickCoins()
    menu.tick()
    if (career.state() === 'open') career.tick()
    // The particle pump, after the screen's own update (0x42766F). An overlay
    // leaving leaves the flag clear as well (0x42A27A on the overlay's walk).
    // The kind is the deepest overlay's (0x419520): the pig menu's 6 and
    // CAREER PATH's 13 glint nowhere, the squad's own 5 at its points.
    tickParticles({
      settled:
        driveOn.phase() !== 'leaving' && driveOn.phase() !== 'gone' && menu.state() !== 'leaving',
      kind:
        career.state() === 'open'
          ? FrontendKind.CareerPath
          : menu.state() !== 'closed'
            ? FrontendKind.PigMenu
            : FrontendKind.Player
    })
    giveHint()
    dim = Math.max(0, Math.min(DIM_TICKS, dim + (overlaid() ? 1 : -1)))
    if (spent && --spent.ticks <= 0) spent = null
    if (driveOn.phase() === 'gone' && leaving) {
      const go = leaving
      leaving = null
      navigate(go)
    }
  }

  let frame = 0
  let ticked = 0
  const paint = (now: number): void => {
    frame = requestAnimationFrame(paint)
    let due = Math.floor((now - ticked) / TICK_MS)
    if (due <= 0) return
    ticked += due * TICK_MS
    if (due > MOST_TICKS) due = MOST_TICKS
    for (let i = 0; i < due; i++) advance()
    draw()
  }
  const run = (on: boolean): void => {
    if (on && loaded && frame === 0) {
      ticked = performance.now()
      frame = requestAnimationFrame(paint)
    }
    if (!on && frame !== 0) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }

  return {
    async load() {
      if (loaded) return
      try {
        const [shared, sprites] = await Promise.all([loadFrontend(), loadSprites(ART)])
        bank = shared.bank
        lit = shared.lit
        plain = shared.plain
        art = sprites
      } catch (error) {
        reportFailure('loading the player screen', error)
        return
      }
      loaded = true
      void loadParticles(bank)
      menu.use(bank)
      career.use(bank)
      run(visible)
    },
    leave() {
      visible = false
      run(false)
    },
    enter() {
      visible = true
      driveOn.restart()
      selection = START
      columnRow[0] = 0
      columnRow[1] = 0
      boardPig = 0
      pulse = 0
      leaving = null
      armed = -1
      dim = 0
      spent = null
      flagFly = 0
      coins = []
      owedIn = 0
      owedOut = 0
      awardPending = 0
      menu.reset()
      career.reset()
      if (handlers.afterRecord()) steamPair()
      draw()
      run(true)
    },
    show(pigs, name, unspent, next = null) {
      squad = pigs
      teamName = name
      tokens = unspent
      mission = next
    },
    award(points) {
      if (points > 0) awardPending += points
    },
    coins: () => coins.length,
    selected: () => selection,
    labels: () => squad.map((pig) => pig.name).concat([feText(START_TEXT), MISSIONS_LABEL]),
    values: (): (string | null)[] => [
      ...squad.map((pig) => feText(rankText(pig.rank))),
      null,
      null
    ],
    flipping: () => driveOn.phase() !== 'here',
    board: () => boardText(),
    menu: {
      selected: () => menu.selected(),
      labels: () => menu.labels(),
      values: () => menu.values(),
      flipping: () => menu.flipping(),
      open: () => menu.state() !== 'closed'
    },
    career: {
      selected: () => career.selected(),
      labels: () => career.labels(),
      values: () => career.values(),
      flipping: () => career.flipping(),
      open: () => career.state() === 'open'
    },
    layout
  }
}
