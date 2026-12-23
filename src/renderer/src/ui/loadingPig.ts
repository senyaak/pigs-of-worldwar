// THE LOAD SCREEN — a grunt pig in a nation's colours crossing the screen
// between a battle and what follows it, and before a one-player mission
// (`[exe]` pigmap/load-screen.md, 0x47FCD0).
//
// It is not a frontend screen and has no keys of its own: it lies over a COPY
// of the screen as it stood, or over the picture its branch brings in, and
// hands on when its last phase ends. What the pig does frame by frame is
// `lib/game/loadingPig/crossing.ts`; how a change of clip eases in is
// `overlayObject.ts`; the pose those give is `overlayPose.ts`; the drawing is
// `three/overlayPig.ts`. This file runs the frames, lays the layers — under,
// pig, veil — and keeps the one pig object, which lives until a battle frees
// it (0x4864C0; frontend/display-overlay.md § The object).
//
// The key latch `[0x520840]` that cuts the look-around short is any key at all
// and, since the mouse works every screen here, a click.

import { byId } from './dom'
import { SCREEN } from './barScreen'
import { controller } from '../input/controller'
import { anyKey } from '../input/bindings'
import { reportFailure } from '../failures/report'
import type { PaletteChange } from '../../../lib/formats/repaint'
import { FRONT_END_COLOURS } from '../../../lib/game/missionColours'
import type { DetailInForce } from '../../../lib/game/detailLevel'
import {
  CrossingBranch,
  DIM_FRAMES,
  Under,
  dimAlpha,
  startCrossing
} from '../../../lib/game/loadingPig/crossing'
import type { Crossing, CrossingDraw } from '../../../lib/game/loadingPig/crossing'
import { EASE_DRAWS, callOverlay, drawOverlay, newOverlayObject } from '../../../lib/game/loadingPig/overlayObject'
import type { OverlayObject } from '../../../lib/game/loadingPig/overlayObject'
import { overlayPose } from '../../../lib/game/loadingPig/overlayPose'
import type { ClipFrames } from '../../../lib/game/clipPose'
import { createOverlayPig } from '../three/overlayPig'
import type { OverlayPigScene, PigParts } from '../three/overlayPig'
import { GRUNT_ART, bodyNames } from '../three/soldiers'
import { CHAR_ARCHIVE } from './bodyArts'
import { createGruntParts } from './gruntParts'

const BLACK = 255

/** One crossing to run. */
export interface CrossingRequest {
  branch: CrossingBranch
  /** The screen as it stood — what the pig first lies over. */
  copy: HTMLCanvasElement
  /** The picture branch's picture; null for the zero branch. */
  picture: CanvasImageSource | null
  /** The skin the grunt wears (lib/game/loadingPig/when.ts, `pickSkin`). */
  skin: number
  /** The colours that skin was loaded in: the front end's, or after a battle the
   * battle's (lib/game/missionColours.ts). */
  colours: PaletteChange
  /** `rand() % 2` odd: the side it leaves by, or comes in from. */
  odd: boolean
  /** The training ground's twenty frames of dim first (0x4820E0). */
  dim: boolean
}

export interface LoadingPig {
  /** Run one crossing; resolves when its last phase has ended, the last
   * frame still on the screen. A crossing that cannot load its pig is
   * reported and resolves at once. */
  run(request: CrossingRequest): Promise<void>
  /** The battle frees the pig object (0x4864C0): the next crossing starts
   * with a new one. */
  free(): void
  enter(): void
  leave(): void
  /** The debug reads: the phase it stands in ('off' between crossings), the
   * skin it last wore, and the last frame it drew. */
  phase(): string
  skin(): number
  drawn(): CrossingDraw | null
  /** The model the grunt was last drawn in, by its name in the archive. */
  model(): string | null
  /** One frame painted at once over black, with the pig or without — for a
   * spec to read the canvas between the two, on a 640×480 screen, in the
   * plain pose a new object reaches on its fifth draw. */
  paint(skin: number, draw: CrossingDraw, pig: boolean): Promise<void>
  /** One frame of the dim (1..20) laid at once over a white 640×480 copy, for
   * a spec to read the canvas. */
  paintDim(frame: number): void
}

/** `detail` is the distances its model is picked by as it crosses: High's until
 * a battle has ended, the player's own after (lib/game/detailLevel.ts). */
export function initLoadingPig(detail: DetailInForce): LoadingPig {
  const canvas = byId<HTMLCanvasElement>('loading-pig-screen')
  let visible = false
  let object: OverlayObject = newOverlayObject()
  let clips: ClipFrames[] | null = null
  const gruntIn = createGruntParts()
  let scene: OverlayPigScene | null = null
  let wearing = -1
  /** What the scene is dressed in. */
  let worn: PigParts | null = null
  let current: Crossing | null = null
  let last: CrossingDraw | null = null
  let latched = false

  controller.bindKeyboard(() => visible, anyKey)
  controller.onAction(() => {
    if (visible) latched = true
  })
  canvas.addEventListener('pointerdown', () => {
    if (visible) latched = true
  })

  /** The clips, loaded once, and the grunt in `skin`'s uniform and `colours`. */
  const partsOf = async (skin: number, colours: PaletteChange): Promise<PigParts | null> => {
    if (!clips) {
      const loaded = await window.api.loadClips(CHAR_ARCHIVE)
      if (!loaded.ok) {
        reportFailure('loading the load screen pig\'s animations', loaded.error)
        return null
      }
      clips = loaded.clips
    }
    const loaded = await gruntIn(skin, colours)
    if (!loaded.ok) {
      reportFailure(`loading the load screen pig in skin ${skin}`, loaded.error)
      return null
    }
    return loaded.parts
  }

  /** The scene at the canvas's size, in `skin`'s uniform. */
  const sceneFor = (skin: number, parts: PigParts): OverlayPigScene => {
    if (!scene) scene = createOverlayPig(canvas.width, canvas.height)
    else scene.resize(canvas.width, canvas.height)
    if (worn !== parts) {
      scene.dress(parts)
      worn = parts
    }
    wearing = skin
    return scene
  }

  /** Lay one frame: what is under, the pig, the veil. */
  const lay = (
    context: CanvasRenderingContext2D,
    draw: CrossingDraw,
    under: CanvasImageSource,
    pig: OverlayPigScene | null
  ): void => {
    context.drawImage(under, 0, 0, canvas.width, canvas.height)
    if (pig && clips) {
      const frameCount = clips[draw.clip]?.frameCount ?? 0
      callOverlay(object, draw.clip, draw.phase, frameCount)
      // The library's visibility test: the origin in front of the eye, or
      // the draw is dropped and not counted (display-overlay.md § A clip
      // change; dll 0x10011900, 0x1000DB69..0x1000DBC2). Its side slopes
      // are unread (senyaak/pigs-disasm#888), so only this half is built.
      const body = draw.z > 0 ? overlayPose(clips, drawOverlay(object)) : null
      context.drawImage(pig.render(draw, body, detail.distances), 0, 0)
    }
    if (draw.veil > 0) {
      context.fillStyle = `rgba(0, 0, 0, ${draw.veil / BLACK})`
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
  }

  /** One frame of the dim (0x4820E0): the copy, and over it a black
   * rectangle the whole screen at the frame's alpha (0x482126..0x48217A). */
  const layDim = (context: CanvasRenderingContext2D, under: CanvasImageSource, frame: number): void => {
    context.drawImage(under, 0, 0, canvas.width, canvas.height)
    context.fillStyle = `rgba(0, 0, 0, ${dimAlpha(frame) / BLACK})`
    context.fillRect(0, 0, canvas.width, canvas.height)
  }

  /** A copy of the canvas as it stands. */
  const snapshot = (): HTMLCanvasElement => {
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    copy.getContext('2d')?.drawImage(canvas, 0, 0)
    return copy
  }

  const nextFrame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve))

  return {
    async run(request) {
      canvas.width = request.copy.width
      canvas.height = request.copy.height
      const context = canvas.getContext('2d')
      if (!context) {
        reportFailure('running the load screen', 'no 2D context on its canvas')
        return
      }
      context.drawImage(request.copy, 0, 0)
      latched = false
      const parts = await partsOf(request.skin, request.colours)
      if (!parts) return
      const pig = sceneFor(request.skin, parts)

      let copy = request.copy
      if (request.dim) {
        // 0x4820E0: twenty frames, one a display refresh as the flip holds
        // them — and the zero branch then copies the screen as it stands,
        // which is the last of them.
        for (let frame = 1; frame <= DIM_FRAMES; frame++) {
          await nextFrame()
          layDim(context, request.copy, frame)
        }
        copy = snapshot()
      }

      const crossing = startCrossing(request.branch, canvas.width, request.odd)
      current = crossing
      // The clock the routine reads once a loop, whole milliseconds
      // (0x4AE530 into `[0x52087C]`).
      let clock = Math.floor(performance.now())
      for (;;) {
        const draw = crossing.draw()
        if (!draw) break
        await nextFrame()
        last = draw
        lay(context, draw, draw.under === Under.Picture && request.picture ? request.picture : copy, pig)
        const now = Math.floor(performance.now())
        crossing.advance(now - clock, latched)
        clock = now
      }
      current = null
    },
    free() {
      object = newOverlayObject()
    },
    enter() {
      visible = true
    },
    leave() {
      visible = false
    },
    phase: () => (current ? current.phase() : 'off'),
    skin: () => wearing,
    drawn: () => last,
    model: () => {
      const worn = scene ? scene.worn() : null
      return worn === null ? null : bodyNames(GRUNT_ART)[worn]
    },
    async paint(skin, draw, withPig) {
      canvas.width = SCREEN.width
      canvas.height = SCREEN.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2D context on the load screen')
      const parts = await partsOf(skin, FRONT_END_COLOURS)
      if (!parts) throw new Error(`no grunt in skin ${skin}`)
      const pig = sceneFor(skin, parts)
      const black = document.createElement('canvas')
      black.width = canvas.width
      black.height = canvas.height
      const blackContext = black.getContext('2d')
      if (blackContext) blackContext.fillRect(0, 0, black.width, black.height)
      // A new object eases into its first clip over four draws; the fifth
      // is the plain pose (overlayObject.ts).
      object = newOverlayObject()
      for (let draws = 0; draws <= EASE_DRAWS; draws++) lay(context, draw, black, withPig ? pig : null)
    },
    paintDim(frame) {
      canvas.width = SCREEN.width
      canvas.height = SCREEN.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2D context on the load screen')
      const white = document.createElement('canvas')
      white.width = canvas.width
      white.height = canvas.height
      const whiteContext = white.getContext('2d')
      if (!whiteContext) throw new Error('no 2D context for the dim\'s copy')
      whiteContext.fillStyle = '#fff'
      whiteContext.fillRect(0, 0, white.width, white.height)
      layDim(context, white, frame)
    }
  }
}
