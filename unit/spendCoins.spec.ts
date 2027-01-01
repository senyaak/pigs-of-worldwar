// PHASE 001 (menus) — THE SQUAD'S COINS: what the screen shows of the points a
// promotion cost (#885), and of an award to a NAUGHTY PIGS team (#892).
//
// The real squad screen (ui/playerScreen.ts) with no window: made-up art, a
// canvas that writes down every letter and coin it is handed, and the frames
// run by hand, one front end tick each. The source is `frontend/coins.md` in
// the disasm repo, at the addresses beside each assertion.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { promote } from '../src/lib/game/promotion'
import { promotionsFrom } from '../src/lib/game/ranks'
import { newSquad } from '../src/lib/game/roster'
import { newGame } from '../src/lib/game/save'
import type { SaveGame } from '../src/lib/game/save'
import { enterSquad, SquadEntry } from '../src/lib/game/squadEntry'
import type { PlayerScreen } from '../src/renderer/src/ui/playerScreen'
import { tellingBank } from './listening'
import type { Told } from './listening'

/** A picture as the stand-ins pass it along: only its name counts. */
interface Picture {
  art: string
  width: number
  height: number
}

/** One letter as it was drawn: its box in the font's atlas and its place. */
type Letter = string

/** One frame of the screen. */
interface Shown {
  letters: Letter[]
  /** The middle of every coin on it, screen pixels. */
  coins: { x: number; y: number }[]
  /** How many COINDROPs have been asked for so far. */
  drops: number
}

const SIDE = 32
const FONT = 'letters'
/** A coin is the token's own picture drawn 40 px square
 * (unit/coinQuad.spec.ts); a price's token is drawn at its own size. */
const COIN = { art: 'vp', size: 40 }
const TICK_MS = FRAME_SECONDS * 1000

/** Each picture's name rides in the alpha of its texels. */
const names: string[] = ['']
const picture = (art: string): { name: string; width: number; height: number; rgba: Uint8Array } => {
  if (!names.includes(art)) names.push(art)
  const mark = names.indexOf(art)
  if (mark > 255) throw new Error('more pictures than an alpha byte can name')
  return { name: art, width: SIDE, height: SIDE, rgba: new Uint8Array([255, 255, 255, mark]) }
}

const api = {
  loadFrontendImages: async (wanted: string[]) => ({ ok: true, images: wanted.map(picture) }),
  loadTims: async () => ({ ok: true, images: ['steam', 'sparkle'].map(picture) }),
  loadGameText: async () => ({ ok: true, strings: Array.from({ length: 400 }, () => 'WORDS') }),
  loadSoundBank: async () => ({ ok: true, bank: { entries: [] } }),
  loadFont: async () => ({
    ok: true,
    font: {
      name: FONT,
      atlas: picture(FONT),
      table: {
        origin: { x: 0, y: 0 },
        height: 12,
        space: 8,
        // Glyph 1 is the space, whose box is empty in every `.tab`. Each has a
        // box of its own, so one letter is told from another.
        glyphs: Array.from({ length: 100 }, (_, at) =>
          at === 1 ? { x: 0, y: 0, width: 0, height: 0 } : { x: at, y: 0, width: 8, height: 12 }
        )
      }
    }
  }),
  logTelemetry: (line: string) => {
    throw new Error(line)
  }
}

let letters: Shown['letters'] = []
let coins: Shown['coins'] = []

const nothing = (): void => undefined
const canvas = {
  width: 0,
  height: 0,
  addEventListener: nothing,
  getContext: () => context
}
const context = {
  canvas,
  save: nothing,
  restore: nothing,
  scale: nothing,
  beginPath: nothing,
  rect: nothing,
  clip: nothing,
  fillRect: nothing,
  drawImage: ({ art }: Picture, ...box: number[]) => {
    if (art === FONT) letters.push(`glyph ${box[0]} at ${box[4]},${box[5]}`)
    const [left, top, width, height] = box
    if (art === COIN.art && width === COIN.size && height === COIN.size) {
      coins.push({ x: left + COIN.size / 2, y: top + COIN.size / 2 })
    }
  }
}

let frame: FrameRequestCallback | null = null

const browser = globalThis as unknown as Record<
  'window' | 'document' | 'ImageData' | 'createImageBitmap' | 'requestAnimationFrame' | 'cancelAnimationFrame',
  unknown
>
const had = {
  window: browser.window,
  document: browser.document,
  ImageData: browser.ImageData,
  createImageBitmap: browser.createImageBitmap,
  requestAnimationFrame: browser.requestAnimationFrame,
  cancelAnimationFrame: browser.cancelAnimationFrame
}

const random = Math.random

test.beforeAll(() => {
  // The middle of `rand % 13 - 6`, the coin's jitter: 0 (exe: 0x4199F9..0x419A08).
  Math.random = () => 0.5
  Object.assign(browser, {
    window: { api, addEventListener: nothing },
    document: { getElementById: () => canvas, addEventListener: nothing },
    ImageData: class {
      constructor(
        readonly data: Uint8ClampedArray,
        readonly width: number,
        readonly height: number
      ) {}
    },
    createImageBitmap: async ({ data, width, height }: ImageData): Promise<Picture> => ({
      art: names[data[3]],
      width,
      height
    }),
    requestAnimationFrame: (run: FrameRequestCallback) => {
      frame = run
      return 1
    },
    cancelAnimationFrame: () => {
      frame = null
    }
  })
})

test.afterAll(() => {
  Object.assign(browser, had)
  Math.random = random
})

const SAPPER = 5

/** The squad standing on a save whose first pig is of class `rank`, with just
 * the tokens its next step costs. */
async function squadWith(rank: number): Promise<{
  screen: PlayerScreen
  save: SaveGame
  press(action: 'menuDown' | 'menuSelect'): void
  tick(): Shown
  until(what: string, reached: () => boolean): void
  told: Told[]
}> {
  const { controller } = await import('../src/renderer/src/input/controller')
  const { initPlayerScreen } = await import('../src/renderer/src/ui/playerScreen')
  const { loadFrontend } = await import('../src/renderer/src/ui/barScreen')
  const { Way } = await import('../src/renderer/src/ui/way')
  // The frontend's one bank, writing down what it is told instead of playing:
  // no channel is taken, whatever else the worker's specs have sounding.
  const { bank, told } = tellingBank()
  Object.assign((await loadFrontend()).bank, bank)

  const pigs = newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [0, 1, 2, 3, 4, 5, 6, 7], 0)
  let save: SaveGame = {
    ...newGame('TEAM', 0, pigs.map((pig, slot) => (slot === 0 ? { ...pig, rank } : pig)), '2000-01-01'),
    tokens: promotionsFrom(rank)[0].cost
  }
  const pay = (slot: number, to: number): boolean => {
    const paid = promote(save, slot, to)
    if (paid === null) return false
    save = paid
    screen.show(save.squad, save.name, save.tokens)
    return true
  }
  const screen: PlayerScreen = initPlayerScreen({
    onStart: nothing,
    onSaveTeam: nothing,
    onBack: nothing,
    onEscape: nothing,
    promote: (slot) => {
      const [way, ...others] = promotionsFrom(save.squad[slot].rank)
      if (others.length > 0) return { kind: 'career' }
      return pay(slot, way.to) ? { kind: 'promoted', cost: way.cost } : { kind: 'refused' }
    },
    careerPick: pay,
    swap: nothing,
    rename: nothing,
    afterRecord: () => false,
    hint: () => false
  })
  await screen.load()
  screen.show(save.squad, save.name, save.tokens)
  screen.enter(Way.Forward)

  let now = performance.now()
  const tick = (): Shown => {
    letters = []
    coins = []
    now += TICK_MS
    if (frame === null) throw new Error('the squad screen asked for no frame')
    frame(now)
    return { letters, coins, drops: told.filter((sound) => sound.name === 'COINDROP').length }
  }
  const until = (what: string, reached: () => boolean): void => {
    for (let ticks = 0; !reached(); ticks++) {
      if (ticks > 500) throw new Error(`not in 500 ticks: ${what}`)
      tick()
    }
  }
  until('the squad stands', () => !screen.flipping())
  return { screen, save, press: (action) => controller.tap(action), tick, until, told }
}

/** The y a coin starts from (exe: 0x4196E0's type 1, 0x41972B). */
const BOARD = 189
/** Where it stands on its way down, tick by tick, with the jitter's middle roll:
 * at rest on the board, and from there each tick the speed is added to y and then takes 5 more and
 * keeps 100 of its 128 parts, whole numbers toward nought
 * (exe: 0x4199D0..0x419A1E). The next tick would be 308, past 300. */
const FALL = [192, 198, 206, 216, 227, 239, 252, 266, 280, 294]

// The two doors a promotion is paid at, and what the step costs.
// exe: 0x42BE12 — PROMOTE on a pig with one way out; 0x42C6A2 — a CAREER PATH
// row, a GRUNT's. The costs are the pair table's, unit/ranks.spec.ts.
const DOORS = [
  { door: 'PROMOTE on a SAPPER', rank: SAPPER, career: false, cost: 2 },
  { door: "a GRUNT's CAREER PATH", rank: 0, career: true, cost: 1 }
] as const

for (const { door, rank, career, cost } of DOORS) {
  test(`${door}: a coin a point falls from the board, and no number is drawn`, { tag: '@nodata' }, async () => {
    const { screen, press, tick, until, told } = await squadWith(rank)
    // START MISSION, SAVE TEAM, the first pig; its menu opens on PROMOTE.
    press('menuDown')
    press('menuDown')
    press('menuSelect')
    until('the pig menu stands', () => !screen.menu.flipping())
    if (career) {
      press('menuSelect')
      until('CAREER PATH is open', () => screen.career.open())
    }
    const before = tick()
    expect(before.coins).toEqual([])

    press('menuSelect')
    // Three seconds: the menu gone, the shade lifted, the last coin long out.
    const after = Array.from({ length: 75 }, tick)
    expect(screen.board()[0], 'the points were not taken').toBe('0')

    // exe: 0x419724..0x41972B — a spend's coin is born at (323, 189) with no
    // speed. Its first tick moves it nowhere, but x is then within 6 of the
    // target's 320 and goes there (0x41986A, 0x419A20..0x419A2E); the quad's
    // middle is (x - 10, 2(y - 10)) (0x419953..0x419972).
    expect(after[0].coins).toEqual([{ x: 310, y: 358 }])

    // exe: 0x4198C3..0x4198D3 — a coin is dead on the tick it is past y 300,
    // and COINDROP is its one sound: every coin is seen all the way down, one
    // a point, and none of them further.
    const seen = after.flatMap((shown) => shown.coins.map((coin) => coin.y / 2 + 10)).filter((y) => y > BOARD)
    expect(seen.sort((a, b) => a - b)).toEqual(FALL.flatMap((y) => Array.from({ length: cost }, () => y)))
    // The sound and the death are one arm, so the coins on the screen and the
    // COINDROPs heard are together the coins started: one, up to one a point.
    const started = after.map((shown) => shown.coins.length + shown.drops - before.drops)
    expect(started).toEqual([...started].sort((a, b) => a - b))
    const last = after[after.length - 1]
    expect(last.coins).toEqual([])
    expect(last.drops - before.drops, 'a COINDROP a point').toBe(cost)
    // exe: 0x4198D1 — at 100, the loudest.
    for (const drop of told.filter((sound) => sound.name === 'COINDROP')) expect(drop.first.gain).toBe(1)

    // exe: 0x42BE12, 0x42C6A2 — the coins are all a spend shows: no arm prints
    // the cost, and the coin's draw 0x419950 is its one quad. So nothing is
    // written that was not there just before the purchase (the menu, on its way
    // out) or is not there once it is all over (the squad's own words).
    const known = new Set([...before.letters, ...last.letters])
    const strays = after.flatMap((shown) => shown.letters).filter((letter) => !known.has(letter))
    expect(strays, 'letters of the spend alone').toEqual([])
    screen.leave()
  })
}

test("NAUGHTY PIGS after a win: the award's coins bring the board to 99, not past it", { tag: '@nodata' }, async () => {
  const { screen, save, tick } = await squadWith(SAPPER)
  const award = 3
  // exe: 0x484EFF, 0x484F12 — the debrief adds the award to the points and keeps
  // its count; 0x426FDE → 0x42B24D — the squad's entry then writes 99 over the
  // sum, the award in it.
  const paid: SaveGame = { ...save, name: 'NAUGHTY PIGS', tokens: 99 + award }
  const words = { naughty: 'NAUGHTY PIGS', mardy: 'MARDY', prying: 'PRYING', team: 'LARD', nameOf: () => 'IZZY' }
  const entered = enterSquad(paid, false, SquadEntry.AfterBattle, words, Math.random, '2000-01-01').save
  screen.show(entered.squad, entered.name, entered.tokens)
  screen.award(award)
  const board: string[] = []
  // Four seconds: the last coin long landed.
  for (let ticks = 0; ticks < 100; ticks++) {
    tick()
    const [points] = screen.board()
    if (points !== board.at(-1)) board.push(points)
  }
  // exe: 0x419751..0x419762 — the first coin takes the whole count off; 0x4197E2
  // — each that lands gives one back.
  expect(board).toEqual(['96', '97', '98', '99'])
  expect(screen.coins()).toBe(0)
  // The save has all 99 from the entry on.
  expect(entered.tokens).toBe(99)
  screen.leave()
})
