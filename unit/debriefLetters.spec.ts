// PHASE 001 (frame) — WHICH LETTERS every page after a battle prints in, and
// where every word and number of it stands (ui/debriefLetters.ts, ui/debrief.ts,
// ui/battleResults.ts, issue #883). `debrief/fonts.md`, `debrief/notes.md`,
// `debrief/skirmish-table.md` and `debrief/death-match-page.md` in the disasm
// repo. The pages are drawn into a canvas that writes down each letter it is
// asked for: no Electron. The letters on the real canvas, in the game's own
// art, are `e2e/001/debrief-lettering.spec.ts`.

import { expect, test } from '@playwright/test'

import { ABORTED } from '../src/lib/game/battleResults'
import type { BattleResults } from '../src/lib/game/battleResults'
import { fall, newSquad } from '../src/lib/game/roster'
import { newGame } from '../src/lib/game/save'
import type { SaveGame } from '../src/lib/game/save'

/** The picture a letter was cut from: an entry of the battle's atlas archive,
 * or a font's own loose bitmap. */
enum Atlas {
  Big = 'fonttims big',
  Small = 'fonttims small',
  Loose = 'loose'
}

interface Line {
  atlas: string
  text: string
  /** The first letter's left. */
  x: number
  /** The letters' top. */
  y: number
  height: number
  /** Whether the canvas smoothed what it stretched. */
  smooth: boolean
}

interface Glyph {
  atlas: string
  char: string
  x: number
  y: number
  width: number
  height: number
  smooth: boolean
}

/** A letter's width in these tables: its own for each, so that a line's width
 * is its letters'. */
const widthOf = (code: number): number => 5 + (code % 7)
const FIRST = 0x1f
const CELL = 16
/** A glyph table whose space is nowhere near 8. */
const tableOf = (height: number): object => ({
  height,
  space: 99,
  origin: { x: 0, y: 0 },
  glyphs: Array.from({ length: 105 }, (_, at) =>
    at < 2 ? { x: 0, y: 0, width: 0, height: 0 } : { x: at * CELL, y: 0, width: widthOf(at + FIRST), height }
  )
})
/** `FEText/BIG.tab` and `SMALL.tab`: 32 and 12 rows to a glyph ([measured],
 * `debrief/fonts.py`). */
const HEIGHT: Record<string, number> = { BIG: 32, SMALL: 12, CHARS2: 15 }

/** exe: debrief/fonts.md, 0x1000DF2D and 0x431A0D — a space is 8. */
const SPACE = 8
const lineWidth = (text: string): number =>
  [...text].reduce((width, char) => width + (char === ' ' ? SPACE : widthOf(char.charCodeAt(0))), 0)

/** The page's words, by gtext id. */
const WORDS: Record<number, string> = {
  96: 'NONE',
  187: 'MISSION RESULTS',
  188: 'MISSION FAILED!',
  190: 'LEVEL COMPLETE',
  191: 'SURVIVAL BONUS',
  192: 'SPECIAL BONUS',
  195: 'BATTLE RESULTS',
  196: 'ENEMY GRILLED',
  197: 'FRIENDS FRIED',
  198: 'VICTORY BONUS',
  199: 'SPECIAL AWARDS',
  200: 'TOTAL',
  201: 'WINS!!',
  202: 'SPECIAL AWARD',
  208: 'PIG OF THE BATTLE'
}
const STRINGS = Array.from({ length: 209 }, (_, id) => WORDS[id] ?? '')

let glyphs: Glyph[] = []
const canvasContext = {
  imageSmoothingEnabled: false,
  // Three arguments past the picture are a sprite, five a scaled one, nine a
  // letter.
  drawImage(image: { name: string }, ...at: number[]) {
    if (at.length !== 8) return
    const [from, , , , x, y, width, height] = at
    glyphs.push({
      atlas: image.name,
      char: String.fromCharCode(from / CELL + FIRST),
      x,
      y,
      width,
      height,
      smooth: canvasContext.imageSmoothingEnabled
    })
  }
}

/** The letters as the lines they make: the next one stands right where the last
 * ended, or a space's 8 on. */
function lines(): Line[] {
  const out: Line[] = []
  let end = 0
  for (const { atlas, char, x, y, width, height, smooth } of glyphs) {
    const last = out.at(-1)
    if (last && last.atlas === atlas && last.y === y && last.height === height && (x === end || x === end + SPACE)) {
      last.text += (x === end ? '' : ' ') + char
    } else {
      out.push({ atlas, text: char, x, y, height, smooth })
    }
    end = x + width
  }
  return out
}

/** What the exe prints of `text`, centred on `centre` with its top at `y`:
 * 0x481C20 takes half the width, cut toward nought, off x (0x481C5D..0x481C64);
 * BIG's 32 rows doubled stop at 45, SMALL's 12 make 24 (0x1000DFE4..0x1000E005);
 * the one filter is linear (`objects/prop-texturing.md`, 0x10006521). */
const printed = (atlas: Atlas.Big | Atlas.Small, text: string, centre: number, y: number): Line => ({
  atlas,
  text,
  x: centre - Math.trunc(lineWidth(text) / 2),
  y,
  height: atlas === Atlas.Big ? 45 : 24,
  smooth: true
})
const big = (text: string, centre: number, y: number): Line => printed(Atlas.Big, text, centre, y)
const small = (text: string, centre: number, y: number): Line => printed(Atlas.Small, text, centre, y)

const browser = globalThis as unknown as Record<
  'window' | 'document' | 'ImageData' | 'createImageBitmap' | 'requestAnimationFrame' | 'cancelAnimationFrame',
  unknown
>
let kept: typeof browser

/** The debrief asked for its token: its letters are in by then, and the answer
 * never comes, there being no WebGL here to draw one with. */
let tokenAsked: Promise<void>

test.beforeEach(() => {
  const { window, document, ImageData, createImageBitmap, requestAnimationFrame, cancelAnimationFrame } = browser
  kept = { window, document, ImageData, createImageBitmap, requestAnimationFrame, cancelAnimationFrame }
  glyphs = []
  canvasContext.imageSmoothingEnabled = false
  const picture = (name: string): object => ({ name, width: 1, height: 1, rgba: new Uint8Array(4) })
  const pictures = (names: string[]): object => ({ ok: true, images: names.map(picture) })
  let ask = (): void => {}
  tokenAsked = new Promise((resolve) => (ask = resolve))
  browser.window = Object.assign(new EventTarget(), {
    api: {
      loadDebriefImages: async (names: string[]) => pictures(names),
      loadTims: async (archive: string) =>
        archive === 'Language/Tims/fonttims.mad'
          ? { ok: true, images: ['small', 'big'].map((name) => ({ ...picture(name), rgba: new Uint8Array([1, 0, 0, 0]) })) }
          : pictures(['dbpill']),
      loadFont: async (name: string) => ({ ok: true, font: { name, atlas: picture(name), table: tableOf(HEIGHT[name]) } }),
      loadGameText: async () => ({ ok: true, strings: STRINGS }),
      loadModel: () => {
        ask()
        return new Promise(() => {})
      }
    }
  })
  browser.document = Object.assign(new EventTarget(), {
    getElementById: () => Object.assign(new EventTarget(), { width: 0, height: 0, getContext: () => canvasContext })
  })
  browser.ImageData = class {
    constructor(readonly data: Uint8ClampedArray) {}
  }
  // The archive's two come in order, SMALL first, and are told from every
  // loose picture by their marked first byte.
  const cut = [Atlas.Small, Atlas.Big]
  browser.createImageBitmap = async ({ data }: { data: Uint8ClampedArray }) => ({
    name: data[0] === 1 ? cut.shift() : Atlas.Loose
  })
  browser.requestAnimationFrame = () => 1
  browser.cancelAnimationFrame = () => {}
})
test.afterEach(() => {
  Object.assign(browser, kept)
})

const PIGS = ['ANN', 'BOB', 'CID', 'DOT', 'EVE', 'FAY', 'GUS', 'HAL']
const campaign = (position: number): SaveGame => ({
  ...newGame('RED ARMY', 0, newSquad(PIGS, [], 0), '2026-01-01T00:00:00.000Z'),
  position
})

/** The campaign's page over `save`, as it paints once its letters are in. */
async function debriefLines(won: boolean, save: SaveGame): Promise<Line[]> {
  const { initDebrief } = await import('../src/renderer/src/ui/debrief')
  const screen = initDebrief({ onContinue: () => {}, onRetry: () => {}, onEditSquad: () => {} })
  screen.show(won, save, 0)
  void screen.load()
  await tokenAsked
  glyphs = []
  screen.paintAt(0, false, true)
  return lines()
}

/** exe: 0x484978 the team's name; 0x484B5A a pig's name at 90 + 73·i;
 * 0x484BAE MISSION RESULTS: on the page won or lost. */
const everyPage = (): Line[] => [
  big('RED ARMY', 320, 5),
  ...PIGS.slice(0, 5).map((name, row) => small(name, 215, 90 + 73 * row)),
  small('MISSION RESULTS', 456, 84)
]

test('R1..R3: a won mission’s page, the team in BIG and every other word in SMALL, each on its spot', { tag: '@nodata' }, async () => {
  // Position 9 holds one special bonus (0x4D3560), and nobody is down.
  expect(await debriefLines(true, campaign(9))).toEqual([
    ...everyPage(),
    small('LEVEL COMPLETE', 456, 140), // exe: 0x484BE6
    small('SURVIVAL BONUS', 456, 225), // exe: 0x484C2E
    small('SPECIAL BONUS', 456, 305) // exe: 0x484CAF
  ])
})

test('R2, R3: a win with no survival bonus and no special one says NONE, in SMALL', { tag: '@nodata' }, async () => {
  const save = campaign(2)
  fall(save.squad, 0)
  expect(await debriefLines(true, save)).toEqual([
    ...everyPage(),
    small('LEVEL COMPLETE', 456, 140),
    small('SURVIVAL BONUS', 456, 225),
    small('NONE', 456, 260) // exe: 0x484C7A
  ])
})

test('R2, R3: a lost mission’s one line is in SMALL, as its heading is not', { tag: '@nodata' }, async () => {
  expect(await debriefLines(false, campaign(2))).toEqual([
    ...everyPage(),
    small('MISSION FAILED!', 456, 226) // exe: 0x484D38
  ])
})

const RESULTS: BattleResults = {
  sides: [
    { name: 'RED ARMY', nation: 0, score: 4, pigs: [{ name: 'ANN', kills: 2, friends: 0, bestTurn: 1, dealt: 20 }] },
    { name: 'BLUES', nation: 3, score: 11, pigs: [{ name: 'HANS', kills: 0, friends: 1, bestTurn: 0, dealt: 0 }] }
  ],
  outcome: 0
}

async function resultsLines(kind: 'Skirmish' | 'DeathMatch', results: BattleResults): Promise<Line[]> {
  const { ResultsPage, initBattleResults } = await import('../src/renderer/src/ui/battleResults')
  const screen = initBattleResults({ onExit: () => {} })
  screen.show(ResultsPage[kind], results, false)
  await screen.load()
  glyphs = []
  screen.paint()
  return lines()
}

test('R1..R3: the skirmish table, BATTLE RESULTS in BIG and every other piece in SMALL, each on its spot', { tag: '@nodata' }, async () => {
  // ANN dealt the most, so side 0 has the bonus's 3 and PIG OF THE BATTLE's 1.
  expect(await resultsLines('Skirmish', RESULTS)).toEqual([
    big('BATTLE RESULTS', 320, 5), // exe: 0x484049
    small('RED ARMY', 186, 297), // exe: 0x48407E
    small('WINS!!', 186, 322), // exe: 0x4840A7
    small('+3', 313, 181), // exe: 0x4840F4
    small('SPECIAL AWARD', 186, 347), // exe: 0x484126
    small('ANN', 186, 372), // exe: 0x484159
    small('PIG OF THE BATTLE', 186, 397), // exe: 0x484179
    small('+1', 313, 211), // exe: 0x4841BE
    small('ENEMY GRILLED', 171, 121), // exe: 0x4841E4
    small('FRIENDS FRIED', 171, 151), // exe: 0x48420D
    small('VICTORY BONUS', 171, 181), // exe: 0x484235
    small('SPECIAL AWARDS', 171, 211), // exe: 0x48425E
    small('TOTAL', 171, 241), // exe: 0x484287
    // exe: 0x484383, 0x4843BC, 0x4843F7 — a side's column on 313 + 76·i.
    small('+2', 313, 121),
    small('-0', 313, 151),
    small('6', 313, 241),
    small('+0', 389, 121),
    small('-1', 389, 151),
    small('-1', 389, 241)
  ])
})

test('R1..R3: the death match page, BATTLE RESULTS in BIG and every other piece in SMALL, each on its spot', { tag: '@nodata' }, async () => {
  const rows = [
    big('BATTLE RESULTS', 320, 5), // exe: 0x4850A2
    // exe: 0x4850D3, 0x485104 — a team's row at 137 + 30·i.
    small('RED ARMY', 193, 137),
    small('4', 450, 137),
    small('BLUES', 193, 167),
    small('11', 450, 167)
  ]
  expect(await resultsLines('DeathMatch', RESULTS)).toEqual([
    ...rows,
    small('BLUES', 316, 322), // exe: 0x48515C
    small('WINS!!', 316, 352) // exe: 0x485184
  ])
})

test('R1: an aborted death match’s heading is in BIG too', { tag: '@nodata' }, async () => {
  const [heading] = await resultsLines('DeathMatch', { ...RESULTS, outcome: ABORTED })
  expect(heading).toEqual(big('BATTLE RESULTS', 320, 5))
})

test('UNCHANGED: every other screen’s letters are cut from the font’s own picture, spaced as they were', { tag: '@nodata' }, async () => {
  const { BATTLE_STRETCH, FRONTEND_METRICS, loadFont } = await import('../src/renderer/src/ui/font')
  const context = canvasContext as unknown as CanvasRenderingContext2D
  const drawn = async (font: Promise<Awaited<ReturnType<typeof loadFont>>>): Promise<Omit<Glyph, 'width' | 'smooth'>[]> => {
    glyphs = []
    ;(await font).draw(context, 'A B', 10, 20)
    return glyphs.map(({ atlas, char, x, y, height }) => ({ atlas, char, x, y, height }))
  }
  const a = widthOf('A'.charCodeAt(0))
  // The menus: 3 after every glyph and an 8 px space (0x430C28, 0x4316B2), the
  // art's own height.
  expect(await drawn(loadFont('CHARS2', { metrics: FRONTEND_METRICS }))).toEqual([
    { atlas: Atlas.Loose, char: 'A', x: 10, y: 20, height: 15 },
    { atlas: Atlas.Loose, char: 'B', x: 10 + a + 3 + 8 + 3, y: 20, height: 15 }
  ])
  // The battle's: no spacing, the table's own space, twice the height.
  expect(await drawn(loadFont('SMALL', { stretch: BATTLE_STRETCH }))).toEqual([
    { atlas: Atlas.Loose, char: 'A', x: 10, y: 20, height: 24 },
    { atlas: Atlas.Loose, char: 'B', x: 10 + a + 99, y: 20, height: 24 }
  ])
})
