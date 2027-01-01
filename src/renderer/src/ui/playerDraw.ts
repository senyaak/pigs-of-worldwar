// What the PLAYER screen's one draw arm puts down (0x41D285), piece by piece:
// the campaign's record 12 (ui/playerScreen.ts) and the MULTI-PLAYER sides'
// record 34 (ui/sideScreen.ts) both compose their frame out of these. Where a
// piece stands is ui/playerLayout.ts; which pigs, words and lamps there are is
// the screen's.

import type { Font } from './font'
import { COLUMN, placeOf } from './playerLayout'
import type { PlayerLayout } from './playerLayout'
import { ICON_RISE, boardCentre, scaleX, scaleY } from './playerBoard'
import type { SpriteSet } from './sprites'
import { printBigTitle } from './titlePrinter'
import type { Pig } from '../../../lib/game/roster'

/** The art the arm itself blits, whichever record is up. */
export const PLAYER_ART = [
  'pigbkpc1',
  'pcHweap', 'snipr', 'sappr', 'pcmedic',
  'bgdark',
  // The PIG MENU's plaque and its medallion's three shades (ui/pigMenu.ts) —
  // kind 6 loads nothing of its own, the family already carries it.
  'swap', 'swap01', 'swap02', 'swap03',
  // The markup ICONS the board writes with, 22 tall like every icon in that
  // set: `battle` how many battles a pig has fought, `kills` how many it has
  // killed (`frontend/notes.md`).
  'battle', 'kills',
  // The option plate behind each action and the lamps that flank it — three
  // shades, dark to bright, the way the rack's `light1..3` are.
  'sqoptsf', 'lit1', 'lit2', 'lit3',
  // The FURNITURE, every piece of it placed by the arm's tail: `sqpic` is the
  // panel a column stands on, cut short for the right one; `sqname01..06` one
  // widget carrying the TEAM's name across the top; `sqdial01..06` the pig
  // selector, one a column; `pigpro` the picture in front at the bottom.
  'sqpic', 'sqname01', 'sqdial01', 'pigpro', 'backgr~1',
  ...Array.from({ length: 9 }, (_, i) => `face${i + 1}a`)
]

/** An action's lamp, dark to bright — the frames `LAMP_BLINK` counts in
 * (ui/frames.ts), the same three shades the rack's `light1..3` are. */
const LAMPS = ['lit1', 'lit2', 'lit3']

/** The frame being painted: where to, in what, and how far the screen's
 * entrance has it from rest. */
export interface PlayerStage {
  context: CanvasRenderingContext2D
  sprites: SpriteSet
  light: Font
  dark: Font
  /** The title's, which is the team's name here. */
  titled: Font
  layout: PlayerLayout
  offset: number
}

/** A piece of one of the board's lines: words, or one of the markup icons.
 * `after` overrides the gap the board leaves before whatever comes next. */
export interface BoardPiece {
  text?: string
  icon?: string
  after?: number
}

export const centred = (font: Font, text: string, x: number, width: number): number =>
  Math.round(x + (width - font.measure(text)) / 2)

const put = ({ context, sprites, offset }: PlayerStage, name: string, x: number, y: number): void =>
  context.drawImage(sprites.get(name).image, x, y + offset)

/**
 * The backdrop, then `pigpro` FIRST, so the column panels stand OVER its edges
 * — and it is the BOARD, its lines written across its black face (`[play]`).
 *
 * **This is NOT the arm's order.** 0x41DB85 blits `pigpro` LAST, in front of
 * everything, and that is what this used to do. Play saw it in the game and
 * ruled the other way: the board belongs BEHIND the two columns. The board is
 * 200 wide at x 232 and the panels close to 266 and 374, so a strip either side
 * of it tucks under them — which is the whole visible difference, the portraits
 * themselves never reaching it.
 */
export function drawBoard(stage: PlayerStage): void {
  stage.context.drawImage(stage.sprites.get('pigbkpc1').image, 0, 0)
  put(stage, 'pigpro', stage.layout.pigpro.x, stage.layout.pigpro.y)
}

/** A piece of `sqpic`, flipped in either axis — which is how the original draws
 * every right-hand copy on this screen, by negating the blit's own width (and,
 * for the cap, its height too). `x`/`y` are the drawn copy's right and bottom
 * edges wherever an axis is flipped. */
const cut = (
  { context, sprites, offset }: PlayerStage,
  at: { x: number; y: number; width: number; height: number },
  flipX: boolean,
  flipY: boolean
): void => {
  context.save()
  context.scale(flipX ? -1 : 1, flipY ? -1 : 1)
  context.drawImage(
    sprites.get('sqpic').image,
    0, 0, at.width, at.height,
    flipX ? -at.x : at.x,
    flipY ? -(at.y + offset) : at.y + offset,
    at.width, at.height
  )
  context.restore()
}

/** One panel a column — and the RIGHT one is the left one cut short and capped,
 * which is how three slots come out of a panel built for five. Record 34 has
 * the left one alone (0x41D8C9). Then the team's plate. */
export function drawPanels(stage: PlayerStage, columns: number): void {
  const { layout } = stage
  for (const { panel } of layout.columns.slice(0, columns)) {
    cut(stage, panel, panel.mirror, false)
    if (panel.mirror) cut(stage, layout.cap, true, true)
  }
  put(stage, 'sqname01', layout.team.x, layout.team.y)
}

/** A pig as the screen shows it. */
export interface ShownPig {
  name: Pig['name']
  /** Its portrait, the slot's `+0x3C` (0x41B1C8): for a Team Lard pig its
   * row's, not its identity (`frontend/mardy-pigs.md`). */
  face: Pig['face']
  /** Its class picture, or null for none. */
  badge: string | null
  /** The stripes of its career's step, or null for none. */
  stripes: string | null
  /** Whether the light is on it: its name is bright. */
  lit: boolean
  /** How wide its portrait is drawn, 1 its own width. */
  swell: number
}

/** How far `bgdark`, 60 wide, reaches past the 52-wide badge on either side. */
const LEG_REACH = 4

/** The pig of slot `slot`: portrait, badge and name. */
export function drawPig(stage: PlayerStage, slot: number, pig: ShownPig): void {
  const { context, sprites, layout, offset } = stage
  const at = placeOf(layout, slot)
  const y = at.y + offset

  // The PORTRAIT, on its own backing — `backgr~1`, which is what the enter
  // arm builds into the two slots the arm blits beside every face.
  const face = sprites.get(`face${(pig.face % 9) + 1}a`)
  const backing = sprites.get('backgr~1')
  const inset = layout.portrait.inset
  context.drawImage(backing.image, at.x - inset, y - inset, face.width + inset * 2, face.height + inset * 2)

  // The breathing is the arm's — WIDTH scaled, the blit re-centred on its
  // source, the height pushed as it is.
  const width = face.width * pig.swell
  context.drawImage(face.image, Math.round(at.x + (face.width - width) / 2), Math.round(y), Math.round(width), face.height)

  // The TRAPEZOID under the name plate, which is what the class badge stands
  // in. **It is `bgdark` for every slot** (`[play]`, against the shipped
  // screen), and the arm agrees: the blit at 0x41D6BC has one sprite,
  // `[0x5119E8]`, and that slot holds `bgdark`. It is centred under the badge,
  // 60 wide against 52 (157 and 423, 0x41D6BC).
  const column = layout.columns[at.column]
  const leg = sprites.get('bgdark')
  const legX = column.badge.x - LEG_REACH
  // The badge line hangs by the ROW's own number, not by one the column holds:
  // the rows are unevenly pitched, so this is a table (`badgeRows`).
  const badgeY = y + layout.badgeRows[at.row]
  context.drawImage(leg.image, legX, badgeY)
  // The class picture, and the stripes of its step. Both sit inboard of the
  // portrait, on the column's own hand.
  if (pig.badge !== null) context.drawImage(sprites.get(pig.badge).image, column.badge.x, badgeY)
  if (pig.stripes !== null) context.drawImage(sprites.get(pig.stripes).image, column.stripes.x, badgeY)

  // Its NAME, in a BOX OF ITS OWN — `[play]`: "имена привязаны к
  // columns[0].badge зачем-то, но имена отдельно". The RANK is still the badge
  // and the stripes beside it; the arm writes no words for a pig at all.
  const font = pig.lit ? stage.light : stage.dark
  font.draw(context, pig.name, centred(font, pig.name, column.name.x, column.name.width), y + column.name.y)
}

/** The headstone, the `kills` icon, an EMPTY slot has in its portrait's frame:
 * the name drawer's own box, raw (130, 169 + 125·slot) on 1024×820 (0x42A640..0x42A66C),
 * the right column 733 further on, the icon 2 above its line (0x431D2A). On the
 * campaign's own screen the fill comes first (0x426FB1), so its slots are empty
 * only with no army at all (lib/game/noArmy.ts). */
const EMPTY_ICON = { x: 130, column: 733, top: 169, pitch: 125 }

/** An empty slot: no portrait, badge or name (0x41D341, 0x41D55C, 0x42A671). */
export function drawEmptySlot({ context, sprites, layout, offset }: PlayerStage, slot: number): void {
  const { column, row } = placeOf(layout, slot)
  const at = { x: scaleX(EMPTY_ICON.x + EMPTY_ICON.column * column), y: scaleY(EMPTY_ICON.top + EMPTY_ICON.pitch * row) }
  context.drawImage(sprites.get('kills').image, at.x, at.y - ICON_RISE + offset)
}

/** A SELECTOR a column, each on its column's own last-lit row (`rows`): it rides
 * up and down its own column and never crosses to the other. The right one is
 * mirrored to face its own column. */
export function drawDials(stage: PlayerStage, rows: readonly number[]): void {
  const { context, sprites, layout, offset } = stage
  rows.forEach((lastLit, index) => {
    const { selector } = layout.columns[index]
    const row = Math.min(lastLit, COLUMN[index] - 1)
    const dial = sprites.get('sqdial01')
    const y = layout.selectorRows[row] + offset
    if (!selector.mirror) {
      context.drawImage(dial.image, selector.x, y)
      return
    }
    context.save()
    context.scale(-1, 1)
    context.drawImage(dial.image, -selector.x, y)
    context.restore()
  })
}

/** An action as the screen shows it. */
export interface ShownAction {
  label: string
  lit: boolean
  /** The frame its two lamps are on. */
  lamp: number
}

/** The actions on the tail's own option rows, each on its plate with its two
 * lamps, which light when the row is lit. */
export function drawActions(stage: PlayerStage, actions: readonly ShownAction[]): void {
  const { context, sprites, layout, offset } = stage
  const options = layout.options
  const plate = sprites.get('sqoptsf')
  actions.forEach((action, row) => {
    put(stage, 'sqoptsf', options.x, options.rows[row])
    const lamp = LAMPS[Math.min(action.lamp, LAMPS.length - 1)]
    for (const x of options.lamp.x) put(stage, lamp, x, options.rows[row] + options.lamp.drop)
  })
  // Every word over every plate: a plate standing closer under another than the
  // art is tall would cut the word's foot.
  actions.forEach(({ label, lit }, row) => {
    const font = lit ? stage.light : stage.dark
    // Centred in the plate rather than dropped from its top edge, with
    // `options.text` a nudge off that centre (see the layout).
    font.draw(
      context,
      label,
      centred(font, label, options.x, options.width),
      options.rows[row] + Math.round((plate.height - font.height) / 2) + options.text + offset
    )
  })
}

/** The team's own name across the top. */
export function drawTeamName({ context, titled, layout, offset }: PlayerStage, name: string): void {
  const { title } = layout.text
  printBigTitle(context, titled, name, { ...title, y: title.y + offset })
}

/** How many ticks the screen takes to DIM behind an overlay — `[+0x20]`
 * 120 → 80 at 4 a tick — and how much of it goes: 80/120 of lit is a third of
 * the way to black. */
export const DIM_TICKS = 10
const DIM_SHADE = 1 / 3

/** An OVERLAY dims the screen to two thirds under it. */
export function drawDim({ context }: PlayerStage, ticks: number): void {
  if (ticks <= 0) return
  const { width, height } = context.canvas
  context.fillStyle = `rgba(0, 0, 0, ${((ticks / DIM_TICKS) * DIM_SHADE).toFixed(3)})`
  context.fillRect(0, 0, width, height)
}

/** One line of the board: pieces laid out left to right and centred as a group,
 * a piece being either words or one of the markup icons. */
export function drawBoardLine(stage: PlayerStage, y: number, pieces: readonly BoardPiece[]): void {
  const { context, sprites, light: font, layout, offset } = stage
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

/** The two counts, how many battles and how many kills behind their icons, with
 * the board's own wider gap between the pairs (`/S/1 %d   /2 %d`, 0x428A59). */
export const countPieces = (layout: PlayerLayout, battles: number, kills: number): BoardPiece[] => [
  { icon: 'battle' },
  { text: String(battles), after: layout.board.gap + layout.board.spread },
  { icon: 'kills' },
  { text: String(kills) }
]
