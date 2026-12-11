// THE TITLE SCREEN ON THE SCREEN — PRESS ANY KEY over `title.bmp`, once per
// launch between the cold start and the main menu (`frontend/title-screen.md`;
// the rules are `lib/game/titleScreen.ts`).
//
// Each pass draws the picture at (0, 0) and then PRESS, ANY and KEY at their
// places, every blit opaque: the exe blits with no flags, so its colour key
// is never used and a word's white ground lies over the picture's white band
// (0x45D229, 0x44D54C). It is left the ways the cold start's held picture is
// — a bound control or a counted key, through the film screen's exit poll
// (`film/exits.ts`, 0x45D243..0x45D259) — and by a click anywhere: the exe
// has no pointer, and an any-key screen takes a click as the key
// (docs/facts/menu.md).

import { byId } from './dom'
import { SCREEN, loadFrontend } from './barScreen'
import { loadLanguageSprites } from './sprites'
import type { Sprite } from './sprites'
import { filmExits } from './film/exits'
import { trackRows } from './mouseRows'
import type { RowBox } from './mouseRows'
import { reportFailure } from '../failures/report'
import { TITLE_SOUND, TITLE_WORDS, TitleClock, TitlePicture, titleOver, wordPlaces } from '../../../lib/game/titleScreen'
import type { WordPlace, WordRow } from '../../../lib/game/titleScreen'
import type { FilmMs } from '../../../lib/game/filmRun'

/** The folder of `Language/Tims` the four pictures are in
 * (`language\tims\title\`, 0x4D0160). */
const PICTURE_FOLDER = 'Title'

export interface TitleScreen {
  enter(): void
  leave(): void
  /** Put the title up and keep it until it is left; resolves then. */
  play(): Promise<void>
  /** Whether the title is up and waiting for its key. */
  up(): boolean
  /** How many times it has opened this launch. */
  opened(): number
  /** Where the three words were drawn last, PRESS, ANY, KEY; empty before. */
  words(): WordPlace[]
  /** The front end's sounds played so far, by name. */
  heard(): string[]
}

export function initTitleScreen(handlers: {
  /** The title begins: its view goes up. */
  onBegin: () => void
}): TitleScreen {
  const canvas = byId<HTMLCanvasElement>('title-screen')
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let visible = false
  let running = false
  let clicked = false
  let opens = 0
  let drawn: WordPlace[] = []
  let heard: () => string[] = () => []
  const exits = filmExits(() => visible)

  // THE MOUSE: a click anywhere while it waits is the any-key.
  const whole = (): RowBox[] => (running ? [{ x: 0, y: 0, width: SCREEN.width, height: SCREEN.height }] : [])
  trackRows(canvas, whole, (row) => {
    if (row === 0) clicked = true
  })

  const draw = (title: Sprite, words: readonly Sprite[], places: readonly WordPlace[]): void => {
    const context = canvas.getContext('2d')
    if (!context) {
      console.warn('the title screen has no 2d context: nothing is drawn')
      return
    }
    context.imageSmoothingEnabled = false
    context.drawImage(title.image, 0, 0)
    words.forEach((word, at) => context.drawImage(word.image, places[at].x, places[at].y))
    drawn = [...places]
  }

  const load = async (): Promise<{ title: Sprite; words: Sprite[] } | null> => {
    try {
      const [art, frontend] = await Promise.all([
        loadLanguageSprites(PICTURE_FOLDER, [TitlePicture.Title, ...TITLE_WORDS]),
        loadFrontend()
      ])
      const { bank } = frontend
      heard = () => bank.played()
      // Played once, before the first pass (0x45D1C8).
      const sound = bank.names()[TITLE_SOUND.index]
      if (sound) bank.play(sound, { gain: TITLE_SOUND.gain })
      else console.warn(`the front end's bank has no entry ${TITLE_SOUND.index}: the title opens silent`)
      return { title: art.get(TitlePicture.Title), words: TITLE_WORDS.map((name) => art.get(name)) }
    } catch (error) {
      // The menus are still there to open: the title is not worth a stuck
      // launch.
      reportFailure('loading the title screen', error)
      return null
    }
  }

  return {
    enter() {
      visible = true
    },
    leave() {
      visible = false
    },
    async play() {
      opens++
      drawn = []
      handlers.onBegin()
      const art = await load()
      if (!art) return
      const widths: WordRow = [art.words[0].width, art.words[1].width, art.words[2].width]
      await new Promise<void>((done) => {
        exits.arm()
        clicked = false
        running = true
        const clock = new TitleClock(performance.now())
        const pass = (now: FilmMs): void => {
          draw(art.title, art.words, wordPlaces(widths, clock.at()))
          if (titleOver(exits.read()) || clicked) {
            running = false
            clicked = false
            exits.disarm()
            done()
            return
          }
          clock.pass(now)
          requestAnimationFrame(pass)
        }
        requestAnimationFrame(pass)
      })
    },
    up: () => running,
    opened: () => opens,
    words: () => [...drawn],
    heard: () => heard()
  }
}
