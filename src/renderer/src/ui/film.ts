// THE FILM PLAYER — the exe's 0x43EE10, through which every film goes
// (`pigmap/films.md` § The player; docs/facts/films.md).
//
// A film is `language\streams\<name>.bik`, decoded here by the reader
// (`lib/formats/bink.ts`) on the film's own clock, 25 frames a second; its
// 320×240 picture drawn at twice its size over the 640×480 screen (the rects
// 0x43EE25..0x43EE4D, the blit 0x43EFB1..0x43EFD1); its own soundtrack
// playing (`audio/filmSound.ts`); and it ends by itself when its last frame
// comes due (`lib/game/filmRun.ts`). A film that does not open — the
// one-byte `FMV 02.bik` and `FMV 09.bik` — shows nothing and costs no time
// (0x43EF22): the screen before it stays up and the next one follows.
//
// How it is left (§ How a film is left): one of the player's bound controls
// held, polled every pass with no latch (0x480870 → 0x45D700,
// `lib/game/boundControls.ts`) — the keys through the controller as
// `boundControl`, the pad's buttons read off the pad; or a key press the
// window's key-up latch counts (`input/keyboard.ts`). A mouse button ends no
// film: the window procedure passes the buttons to the default handler
// (0x47EE14..0x47EE29) and 0x45D700 reads only the keyboard and the pad. A
// film is not a menu, so the mouse-drives-every-menu rule does not reach it.
//
// A list of films plays to its end: leaving one film starts the next. ESC is
// one of the bound keys (word 14), and nothing here reads the
// skip-the-rest flag it also raises (0x47E7C9..0x47E7D4).

import { byId } from './dom'
import { SCREEN } from './barScreen'
import { pictureToRgba } from './film/picture'
import { controller } from '../input/controller'
import { bindings, boundControlKeys } from '../input/bindings'
import { keysDown, onCountedKey } from '../input/keyboard'
import { readButtons } from '../input/pad'
import type { Action } from '../input/actions'
import { FilmSound } from '../audio/filmSound'
import type { Seconds } from '../audio/filmSound'
import { binkTables, openFilm } from '../../../lib/formats/bink'
import type { BinkFilm, BinkPicture, BinkTables } from '../../../lib/formats/bink'
import { FilmRun } from '../../../lib/game/filmRun'
import type { FrameIndex } from '../../../lib/game/filmRun'
import { boundButtonHeld, boundKeyHeld } from '../../../lib/game/boundControls'
import type { Film } from '../../../lib/game/filmNames'
import { reportFailure } from '../failures/report'

/** The off-screen surface every film decodes into: 320×240
 * (`0x44D900(0x140, 0xF0, 0)`, 0x43EEC6). */
const SURFACE = { width: 320, height: 240 }

export interface FilmPlayer {
  enter(): void
  leave(): void
  /** Play `films` one after the other, then `then`. */
  play(films: readonly Film[], then: () => void): void
  /** The film on the screen, or null. */
  playing(): Film | null
  /** The films the last list actually showed, in order. */
  shown(): Film[]
  /** The frame drawn last, or −1 before the first. */
  frame(): FrameIndex
  /** Seconds of the film's soundtrack queued so far. */
  sound(): Seconds
}

export function initFilm(handlers: {
  /** A film opened: the player's view goes up. */
  onShow: () => void
}): FilmPlayer {
  const canvas = byId<HTMLCanvasElement>('film-screen')
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height
  const surface = document.createElement('canvas')
  surface.width = SURFACE.width
  surface.height = SURFACE.height
  const pixels = new ImageData(SURFACE.width, SURFACE.height)

  let visible = false
  let tables: BinkTables | null = null
  let current: Film | null = null
  let showed: Film[] = []
  let drawn: FrameIndex = -1
  let sound: FilmSound | null = null
  /** A key press the latch counted since the last pass. */
  let counted = false

  // The bound keys, rebuilt as each film starts: CONTROLLER SETUP rebinds
  // them, and the controller reads this object on every key.
  const keys: Record<string, Action> = {}
  controller.bindKeyboard(() => visible, keys)
  onCountedKey(() => {
    if (current !== null) counted = true
  })

  const blank = (): void => {
    const context = canvas.getContext('2d')
    if (!context) return
    context.fillStyle = '#000'
    context.fillRect(0, 0, canvas.width, canvas.height)
  }

  const draw = (picture: BinkPicture): void => {
    const context = canvas.getContext('2d')
    const under = surface.getContext('2d')
    if (!context || !under) return
    pictureToRgba(picture, pixels.data)
    under.putImageData(pixels, 0, 0)
    // The 320×240 surface onto (0,0)-(640,480): each texel twice its size.
    context.imageSmoothingEnabled = false
    context.drawImage(surface, 0, 0, SURFACE.width, SURFACE.height, 0, 0, SCREEN.width, SCREEN.height)
  }

  const player = async (): Promise<BinkTables> => {
    if (tables) return tables
    const dll = await window.api.loadFilmPlayer()
    if (!dll.ok) throw new Error(dll.error)
    tables = binkTables(dll.data)
    return tables
  }

  /** One film, from its first pass to its last. */
  const run = (name: Film, film: BinkFilm): Promise<void> =>
    new Promise((done) => {
      const { header } = film
      const filmRun = new FilmRun({ frames: film.frameCount, num: header.rate.num, den: header.rate.den })
      // A press left over from before the film is not this film's; a bound
      // key already held is, as DirectInput's key state would have it.
      controller.tookPress('boundControl')
      Object.keys(keys).forEach((code) => delete keys[code])
      Object.assign(keys, boundControlKeys())
      if (boundKeyHeld(bindings, keysDown())) controller.press('boundControl')
      counted = false
      current = name
      showed.push(name)
      drawn = -1
      blank()
      sound = header.tracks.length > 0 ? new FilmSound(header.tracks[0].sampleRate, header.tracks[0].channels) : null
      const began = performance.now()
      const close = (): void => {
        if (sound) sound.stop()
        sound = null
        current = null
        done()
      }
      const pass = (now: number): void => {
        const step = filmRun.pass(now - began, {
          controlHeld:
            controller.isDown('boundControl') ||
            controller.tookPress('boundControl') ||
            boundButtonHeld(bindings, readButtons()),
          keyCounted: counted
        })
        counted = false
        let picture: BinkPicture | null = null
        for (let decoded = 0; decoded < step.decode.length; decoded++) {
          const frame = film.nextFrame()
          if (!frame) {
            console.warn(`the film ${name} ran out of frames at ${step.decode[decoded]}`)
            break
          }
          picture = frame.picture
          if (sound && frame.audio.length > 0) sound.queue(frame.audio[0])
        }
        if (step.draw !== null && picture) {
          draw(picture)
          drawn = step.draw
        }
        if (step.over) close()
        else requestAnimationFrame(guarded)
      }
      // A frame that will not decode ends the film, said, rather than leave
      // the screen standing on it for ever.
      const guarded = (now: number): void => {
        try {
          pass(now)
        } catch (error) {
          reportFailure(`playing the film ${name}`, error)
          close()
        }
      }
      requestAnimationFrame(guarded)
    })

  const playAll = async (films: readonly Film[]): Promise<void> => {
    showed = []
    for (const name of films) {
      try {
        const bytes = await window.api.loadFilm(name)
        if (!bytes.ok) throw new Error(bytes.error)
        const film = openFilm(bytes.data, await player())
        // No film in the file: nothing is shown and no time passes (0x43EF22).
        if (!film) continue
        if (!visible) handlers.onShow()
        await run(name, film)
      } catch (error) {
        reportFailure(`playing the film ${name}`, error)
      }
    }
  }

  return {
    enter() {
      visible = true
    },
    leave() {
      visible = false
    },
    play(films, then) {
      void playAll(films).then(then)
    },
    playing: () => current,
    shown: () => [...showed],
    frame: () => drawn,
    sound: () => (sound ? sound.seconds : 0)
  }
}
