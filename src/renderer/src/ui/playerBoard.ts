// Where the PLAYER screen's BOARD writes its lines, at rest — the `pigpro`
// face under the squad (`frontend/player-screen.md` § The BOARD's words, in
// the disasm repo).
//
// The words are not the draw arm's: the TITLE PRINTER's kind-5 arm writes
// them (0x4287CB), after the team's name, through the CHARS2 text object in a
// box of its own, `0x430E00(344, 572, 375, 300)` (0x4288F4), centred across it
// (mode 2, 0x428911). Setting the box zeroes the pen, and from there every
// line's y is where the PEN has walked to: a line advance is CHARS2's 16 + 1
// (0x431AC0), each `/S` in a string two pixels more (0x431C10), and an icon
// stands two above the letters of its line (0x431D2A). The box's origin is
// the items' and stands at (0, 0) once the screen has landed.
//
// The strings the arm prints are its own formats, and their markup is what
// spaces the lines: the tokens `/S/0 %d/N/S/S`, then `/S/S` before a pig's
// name, a plain line after the name and after the class, `/S%s/0 %u/N/S` for
// what a promotion costs and `/S/1 %d   /2 %d/N` for the two counts — or,
// with an action lit, a line, `NEXT MISSION =`, a line, and the mission's
// name. This module walks the same pen; what each line SAYS is the screen's.

/** The frontend's 1024×820 squeezed to 640×480 (0x41ADB0, 0x41ADD0). */
export const scaleX = (x: number): number => Math.trunc((x * 640) / 1024)
export const scaleY = (y: number): number => Math.trunc((y * 480) / 820)

/** The board's box in the frontend's own units (0x4288F4..0x428903): handed
 * over by the arm itself, so nothing is added to its width. */
export const BOARD_BOX = { x: 344, y: 572, width: 375, height: 300 }

/** A line advance in CHARS2: the font's 16 and its spacing of 1 (0x431AC0,
 * `text/notes.md`). */
export const BOARD_LINE = 17
/** What one `/S` moves the pen down (0x431C10, `[+0x54] += 2·n`). */
export const BOARD_NUDGE = 2
/** How far an icon stands above its line's letters (`add ebx, −2`, 0x431D2A). */
export const ICON_RISE = 2

/** The box on screen: its left edge, its top and its width, in pixels. */
export const boardBox = (): { left: number; top: number; width: number } => ({
  left: scaleX(BOARD_BOX.x),
  top: scaleY(BOARD_BOX.y),
  width: scaleX(BOARD_BOX.width)
})

/** The x every line is centred on — mode 2 centres across the box
 * (0x430ED0). */
export const boardCentre = (): number => {
  const box = boardBox()
  return box.left + box.width / 2
}

/** The tops of a lit PIG's lines, the tokens' first. `promote` is null when
 * the class has no way out: the arm skips that line (0x428A17) and the
 * counts move up into its place. */
export interface PigRows {
  tokens: number
  name: number
  rank: number
  promote: number | null
  counts: number
}

/** The tops of the NEXT MISSION lines, the tokens' first; `name` holds one
 * top per line of the mission's name, which breaks only where its own
 * string carries a `/N`. */
export interface MissionRows {
  tokens: number
  caption: number
  name: number[]
}

/** The pen, walked from the box's top the way the printer walks it. */
function pen(): { at(): number; line(): void; nudge(n?: number): void } {
  let y = boardBox().top
  return {
    at: () => y,
    line: () => {
      y += BOARD_LINE
    },
    nudge: (n = 1) => {
      y += BOARD_NUDGE * n
    }
  }
}

/** The tokens: `/S/0 %d/N/S/S` (0x428924..0x42894D) — written after one
 * `/S`, and the pen left a line and two more under it. */
function tokensLine(walk: ReturnType<typeof pen>): number {
  walk.nudge()
  const top = walk.at()
  walk.line()
  walk.nudge(2)
  return top
}

/** A lit pig's lines (0x428952..0x428A8B). */
export function pigRows(canPromote: boolean): PigRows {
  const walk = pen()
  const tokens = tokensLine(walk)
  // `/S/S` (0x428978), then the name and a line (0x4289A7, 0x4289AE).
  walk.nudge(2)
  const name = walk.at()
  walk.line()
  // The class and a line (0x4289E7, 0x4289EE).
  const rank = walk.at()
  walk.line()
  // `/S%s/0 %u/N/S` — only while the class has a way out (0x428A0F..0x428A54).
  let promote: number | null = null
  if (canPromote) {
    walk.nudge()
    promote = walk.at()
    walk.line()
    walk.nudge()
  }
  // `/S/1 %d   /2 %d/N` (0x428A59..0x428A8B).
  walk.nudge()
  return { tokens, name, rank, promote, counts: walk.at() }
}

/** A lit pig's lines in a game of more teams than one: no tokens above them
 * (0x428916) and no price among them (0x4289F3). */
export interface SidePigRows {
  name: number
  rank: number
  counts: number
}
export function sidePigRows(): SidePigRows {
  const walk = pen()
  // `/S/S` (0x428978), the name and a line, the class and a line, then the
  // counts' own `/S` (0x428A59).
  walk.nudge(2)
  const name = walk.at()
  walk.line()
  const rank = walk.at()
  walk.line()
  walk.nudge()
  return { name, rank, counts: walk.at() }
}

/** The NEXT MISSION lines (0x428AA7..0x428AEF, the name printed at
 * 0x428B6E). */
export function missionRows(nameLines: number): MissionRows {
  const walk = pen()
  const tokens = tokensLine(walk)
  // A line with nothing on it (0x428AB7), the caption, a line (0x428ACE).
  walk.line()
  const caption = walk.at()
  walk.line()
  const name: number[] = []
  for (let i = 0; i < nameLines; i++) {
    if (i > 0) walk.line()
    name.push(walk.at())
  }
  return { tokens, caption, name }
}
