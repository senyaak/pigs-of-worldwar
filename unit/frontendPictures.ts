// A front-end screen with no window: made-up art that keeps its name, a canvas
// that writes down every picture it is handed, and frames run by hand, one
// front end tick each. For a spec of what a real screen shows tick by tick.
//
// The front end loads its art once a process (`loadFrontend`), so a file that
// puts this page on takes `test` from here: it runs in a worker of its own.

import { test as base } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { Told } from './listening'
import { tellingBank } from './listening'

/** One picture as it was drawn: its name, and the numbers after it. */
export interface Drawn {
  art: string
  at: number[]
}

/** Where a picture drawn whole, or stretched in pieces, stands. */
export const placeOf = ({ at }: Drawn): { x: number; y: number } =>
  at.length >= 8 ? { x: at[4], y: at[5] } : { x: at[0], y: at[1] }

const TICK_MS = FRAME_SECONDS * 1000
const SIDE = 32

const names: string[] = []
const picture = (art: string): { name: string; width: number; height: number; rgba: Uint8Array } => {
  if (!names.includes(art)) names.push(art)
  const mark = names.indexOf(art)
  return { name: art, width: SIDE, height: SIDE, rgba: new Uint8Array([mark & 255, mark >> 8, 0, 255]) }
}

const api = {
  loadFrontendImages: async (wanted: string[]) => ({ ok: true, images: wanted.map(picture) }),
  loadTims: async () => ({ ok: true, images: ['steam', 'sparkle'].map(picture) }),
  loadGameText: async () => ({ ok: true, strings: Array.from({ length: 400 }, () => 'WORDS') }),
  loadSoundBank: async () => ({ ok: true, bank: { entries: [] } }),
  listSaves: async () => ({ ok: true, saves: [] }),
  loadFont: async () => ({
    ok: true,
    font: {
      name: 'letters',
      atlas: picture('letters'),
      table: {
        origin: { x: 0, y: 0 },
        height: 12,
        space: 8,
        glyphs: Array.from({ length: 100 }, (_, x) => ({ x, y: 0, width: 8, height: 12 }))
      }
    }
  }),
  logTelemetry: (line: string) => {
    throw new Error(line)
  }
}

const nothing = (): void => undefined
let drawn: Drawn[] = []
export const context = {
  save: nothing,
  restore: nothing,
  scale: nothing,
  translate: nothing,
  beginPath: nothing,
  rect: nothing,
  clip: nothing,
  fillRect: nothing,
  drawImage: ({ art }: { art: string }, ...at: number[]) => void drawn.push({ art, at })
} as unknown as CanvasRenderingContext2D
export const canvas = {
  width: 0,
  height: 0,
  addEventListener: nothing,
  getContext: () => context
} as unknown as HTMLCanvasElement

let frame: FrameRequestCallback | null = null
let now = 0

/** What `draw` hands the canvas. */
export function drawnBy(draw: () => void): Drawn[] {
  drawn = []
  draw()
  return drawn
}

/** The screen on show is come to now: its clock starts from here. */
export const startClock = (): void => void (now = performance.now())

/** One front end tick of the screen on show, and what it drew. */
export const step = (): Drawn[] =>
  drawnBy(() => {
    if (frame === null) throw new Error('no screen asked for a frame')
    now += TICK_MS
    frame(now)
  })

/** What each of the next `count` ticks drew. */
export const steps = (count: number): Drawn[][] => Array.from({ length: count }, step)

/** The ticks up to the one where `reached` holds, and what each drew. */
export function until(what: string, reached: () => boolean, tick: () => Drawn[] = step): Drawn[][] {
  const shown: Drawn[][] = []
  while (!reached()) {
    if (shown.length > 300) throw new Error(`not in 300 ticks: ${what}`)
    shown.push(tick())
  }
  return shown
}

/** The picture of a run of them that each tick shows, null for none of it. */
export const faceOf = (shown: Drawn[][], run: RegExp): (string | null)[] =>
  shown.map((tick) => tick.find(({ art }) => run.test(art))?.art ?? null)

/** The same with what stays put told once. */
export const changes = <T>(faces: readonly T[]): T[] => faces.filter((face, at) => at === 0 || face !== faces[at - 1])

/** The screens' shared bank, writing down what it is told. */
export async function listen(): Promise<Told[]> {
  const { loadFrontend } = await import('../src/renderer/src/ui/barScreen')
  const { bank, told } = tellingBank()
  Object.assign((await loadFrontend()).bank, bank)
  return told
}

const page = globalThis as unknown as Record<
  'window' | 'document' | 'ImageData' | 'createImageBitmap' | 'requestAnimationFrame' | 'cancelAnimationFrame',
  unknown
>

export const test = base.extend<object, { frontendPage: void }>({
  frontendPage: [
    async ({}, use) => {
      Object.assign(page, {
        window: { api, addEventListener: nothing },
        document: { getElementById: () => canvas, addEventListener: nothing },
        ImageData: class {
          constructor(
            readonly data: Uint8ClampedArray,
            readonly width: number,
            readonly height: number
          ) {}
        },
        createImageBitmap: async ({ data, width, height }: ImageData) => ({
          art: names[data[0] + 256 * data[1]],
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
      await use()
    },
    { scope: 'worker', auto: true }
  ]
})
