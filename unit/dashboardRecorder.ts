// THE WHOLE DASHBOARD DRAWN WITH NO WINDOW: the real `createHud` on made-up art
// and a canvas that writes down where every picture it is handed lands on the
// screen. What a spec reads is boxes in screen pixels, by the art's own name.

import type { DisplayMode } from '../src/lib/game/launchSettings'
import { DialPlace } from '../src/lib/game/aimDial'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { FULLY_IN } from '../src/lib/game/platesUp'
import { SKILL_ICON } from '../src/lib/game/skills'
import { createHud } from '../src/renderer/src/ui/hud'
import type { Hud, HudState } from '../src/renderer/src/ui/hud'

/** A box on the screen, pixels. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** One picture put on the screen: the box it covers. */
export interface Drawn extends Box {
  art: string
  /** The boxes it was cut to, where a clip of plain boxes stood. */
  within?: readonly Box[]
}

/** A picture as the stand-ins pass it along. */
interface Picture {
  art: string
  width: number
  height: number
}

const numbered = (prefix: string, from: number, to: number, digits = 1): string[] =>
  Array.from({ length: to - from + 1 }, (_, at) => `${prefix}${String(from + at).padStart(digits, '0')}`)

/** What each archive holds that the dashboard asks for; the sizes are made up. */
const ARCHIVES: Record<string, string[]> = {
  'Language/Tims/dashtims.mad': [
    ...numbered('clock', 1, 4, 2),
    ...numbered('timer', 0, 9),
    ...numbered('ang', 1, 5),
    ...numbered('newpow', 1, 7),
    ...numbered('pause', 1, 8),
    'angpoint',
    'divide1',
    'divide2',
    'pcpie4',
    'powg1',
    'target',
    'wedge1',
    'wedge2'
  ],
  'Language/Tims/MAPICONS.MTD': ['iconhart', 'iconpig', 'iconpkup', 'iconprop'],
  'Language/Tims/FACETIMS.MAD': ['arrow000', ...numbered('wepn', 1, 20, 2)],
  'Language/Tims/TBOXTIMS.MAD': numbered('npro', 1, 4),
  'Language/Tims/MENUTIMS.MAD': [...SKILL_ICON.filter((name) => name !== ''), 'select']
}

const SIDE = 32
const GLYPH = { width: 8, height: 12 }

/** Every picture's name, by the alpha byte its one kind of texel carries:
 * painting a sprite keeps the alpha, so the name lives through it. */
const names: string[] = ['']
const picture = (art: string): { name: string; width: number; height: number; rgba: Uint8Array } => {
  if (!names.includes(art)) names.push(art)
  const mark = names.indexOf(art)
  if (mark > 255) throw new Error('more pictures than an alpha byte can name')
  return { name: art, width: SIDE, height: SIDE, rgba: new Uint8Array([255, 255, 255, mark]) }
}

const archive = async (path: string): Promise<unknown> => {
  const held = ARCHIVES[path]
  if (held === undefined) throw new Error(`the recorder has no archive ${path}`)
  return { ok: true, images: held.map(picture) }
}

const api = {
  loadLanguageImages: async (_folder: string, held: string[]): Promise<unknown> => ({ ok: true, images: held.map(picture) }),
  loadTims: archive,
  loadArchiveBmps: archive,
  loadFont: async (name: string) => ({
    ok: true,
    font: {
      name,
      atlas: picture(name),
      table: {
        origin: { x: 0, y: 0 },
        height: GLYPH.height,
        space: GLYPH.width,
        // Glyph 1 is the space, whose box is empty in every `.tab`.
        glyphs: Array.from({ length: 100 }, (_, at) => ({ x: 0, y: 0, ...(at === 1 ? { width: 0, height: 0 } : GLYPH) }))
      }
    }
  }),
  loadModel: async () => ({ ok: true, model: { positions: new Float32Array(9) } }),
  logTelemetry: (line: string) => {
    throw new Error(line)
  }
}

/** Six numbers of a 2D transform, as the canvas keeps them. */
type Matrix = readonly [number, number, number, number, number, number]

const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f
]

/** A context that writes down each picture and each filled box. */
function recorder(drawn: Drawn[]): CanvasRenderingContext2D {
  let at: Matrix = [1, 0, 0, 1, 0, 0]
  /** The boxes of the path being made, and the ones a clip has cut to. */
  let path: Box[] = []
  let within: readonly Box[] | undefined
  const kept: { at: Matrix; within: readonly Box[] | undefined }[] = []
  const boxOf = (x: number, y: number, width: number, height: number): Box => {
    const corners = [
      [x, y],
      [x + width, y],
      [x, y + height],
      [x + width, y + height]
    ].map(([px, py]) => [at[0] * px + at[2] * py + at[4], at[1] * px + at[3] * py + at[5]])
    const across = corners.map(([px]) => px)
    const down = corners.map(([, py]) => py)
    const left = Math.min(...across)
    const top = Math.min(...down)
    return { x: left, y: top, width: Math.max(...across) - left, height: Math.max(...down) - top }
  }
  const put = (art: string, x: number, y: number, width: number, height: number): void =>
    void drawn.push({ art, ...boxOf(x, y, width, height), ...(within && { within }) })
  const nothing = (): void => undefined
  const context = {
    globalAlpha: 1,
    save: () => void kept.push({ at, within }),
    restore: () => {
      const back = kept.pop()
      if (back === undefined) throw new Error('a restore with nothing saved')
      ;({ at, within } = back)
    },
    scale: (x: number, y: number) => void (at = times(at, [x, 0, 0, y, 0, 0])),
    translate: (x: number, y: number) => void (at = times(at, [1, 0, 0, 1, x, y])),
    rotate: (turn: number) =>
      void (at = times(at, [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0])),
    transform: (...by: [number, number, number, number, number, number]) => void (at = times(at, by)),
    drawImage: ({ art, width, height }: Picture, ...box: number[]) => {
      const [x, y, wide = width, tall = height] = box.length === 8 ? box.slice(4) : box
      put(art, x, y, wide, tall)
    },
    fillRect: (x: number, y: number, width: number, height: number) => put('fill', x, y, width, height),
    createLinearGradient: () => ({ addColorStop: nothing }),
    clearRect: nothing,
    beginPath: () => void (path = []),
    closePath: nothing,
    moveTo: nothing,
    lineTo: nothing,
    rect: (x: number, y: number, width: number, height: number) => void path.push(boxOf(x, y, width, height)),
    clip: () => {
      if (path.length > 0) within = path
    }
  }
  return context as unknown as CanvasRenderingContext2D
}

/** The browser names the dashboard is made with, stood in for until the
 * returned function puts them back. */
export function standInForTheBrowser(): () => void {
  const browser = globalThis as unknown as Record<
    'ImageData' | 'OffscreenCanvas' | 'createImageBitmap' | 'window',
    unknown
  >
  const { ImageData, OffscreenCanvas, createImageBitmap, window } = browser
  browser.window = { api }
  browser.ImageData = class implements Picture {
    readonly art: string
    constructor(
      data: Uint8ClampedArray,
      readonly width: number,
      readonly height: number
    ) {
      this.art = names[data[3]]
    }
  }
  browser.createImageBitmap = async ({ art, width, height }: Picture): Promise<Picture> => ({ art, width, height })
  browser.OffscreenCanvas = class implements Picture {
    art = ''
    constructor(
      readonly width: number,
      readonly height: number
    ) {}
    getContext(): unknown {
      return {
        drawImage: ({ art }: Picture) => {
          this.art = art
        },
        fillRect: () => undefined
      }
    }
  }
  return () => void Object.assign(browser, { ImageData, OffscreenCanvas, createImageBitmap, window })
}

/** The dashboard with nothing up but the brass that is always there. */
const quiet = (): HudState => ({
  delta: FRAME_SECONDS,
  pause: null,
  paused: false,
  chatLine: null,
  pregame: null,
  seconds: 42,
  pigs: [],
  plates: { level: FULLY_IN, spread: true },
  sights: null,
  strings: Array.from({ length: 400 }, (_, at) => `S${at}`),
  dial: { skill: null, place: DialPlace.Foot, aim: 0, local: true },
  holding: null,
  lens: null,
  charge: null,
  title: null,
  eye: null,
  blips: []
})

/** The pictures drawn before the one that is read: past the map's entrance (20),
 * the menu's slide (5) and the dial's fade. */
const SETTLED = 60

/** What the dashboard puts on the screen at `mode`, once everything that slides
 * or fades in has. `open` is done to it once, before the first picture. */
export async function dashboardAt(
  mode: DisplayMode,
  show: Partial<HudState>,
  open: (hud: Hud) => void = () => undefined
): Promise<Drawn[]> {
  const drawn: Drawn[] = []
  const context = recorder(drawn)
  const canvas = { width: 0, height: 0, clientWidth: 1, clientHeight: 1, getContext: () => context }
  const hud = createHud(canvas as unknown as HTMLCanvasElement, mode)
  await hud.load()
  open(hud)
  for (let at = 0; at < SETTLED; at++) {
    drawn.length = 0
    hud.draw({ ...quiet(), ...show })
    // A team's letters are painted when they are first asked for, over the
    // microtasks of the pictures that follow.
    await null
  }
  return drawn
}
