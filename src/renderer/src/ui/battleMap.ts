// The map on the dashboard — the SCANNER, drawn.
//
// What it is and where every number comes from is lib/game/scanner.ts; this
// puts it on the canvas. Three things to keep in mind about its LOOK, all
// read out of `_d3d.dll` rather than chosen here:
//
// - **it is not a view from straight above.** The board is a square of ground
//   seen through a camera tilted 28.125° down, with a real ±15% perspective
//   recession along the screen-vertical axis. On a 640×480 screen its near
//   edge is 167 pixels wide and its far edge 128.
// - **it does not follow the camera and it is not masked.** The whole level is
//   drawn, always centred on the widget, and only TURNED — so the square's
//   corners sweep round as the player turns and are meant to be seen doing it.
//   There is no clipping of any kind in the original.
// - **it sits in the bottom-left corner**, 110 in from the left and 75 up from
//   the bottom, and slides UP into that place over the battle's first twenty
//   pictures, 0.8 s.
// - **it SHRINKS** while the power gauge is up and while the map view's camera
//   is, easing between its two sizes and sliding left as it goes so its left
//   edge stays put (lib/game/scanner.ts, `scannerWanted`).
//
// One more thing, since play asked twice about the white on it: the WHITE is
// the original's own arithmetic and the picture is right. `lib/game/mapRaster.ts`
// carries the proof.
//
// Canvas 2D can only do affine transforms, so the board is subdivided and each
// cell drawn affinely — which is what the library does too, for the same
// reason, only at 2×2 where this uses more. Laying one cell down, and keeping
// two neighbours from leaving a hairline between them, is `ui/affine.ts`.

import {
  BLIP_COLOURS,
  BLIP_OBJECTS,
  BLIP_WHITE,
  SCANNER_CENTRE,
  SCANNER_REACH,
  SCANNER_SLIDE,
  SCANNER_SLIDE_FROM,
  easeScannerScale,
  projectScanner,
  scannerShrink,
  scannerWanted
} from '../../../lib/game/scanner'
import type { Blip, BlipIcon, Eye } from '../../../lib/game/scanner'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { MapRaster } from '../../../lib/game/mapRaster'
import { grow, texturedTriangle } from './affine'
import { loadTims, tinted } from './sprites'
import type { Sprite } from './sprites'
import { reportFailure } from '../failures/report'

const MARKERS = 'Language/Tims/MAPICONS.MTD'
/** The frames the entrance takes, which is the length of the exe's own table. */
const SLIDE_FRAMES = SCANNER_SLIDE.length
/**
 * How many cells the board is cut into, each way, before each is drawn with an
 * affine transform. The library uses 2 for the same reason; more is cheap here
 * and keeps the recession smooth across a quad this wide.
 */
const CELLS = 8
/** The markers are 10×11 and the library draws them at exactly that. */
const BLIP_WIDTH = 10
const BLIP_HEIGHT = 11

/** Where the camera is and which way it looks. */
export type { Eye }

export interface BattleMapState {
  /** Seconds since the last frame. */
  delta: number
  eye: Eye | null
  blips: readonly Blip[]
  /** Whether the power gauge is up — the dashboard draws it (ui/hud/instruments.ts). */
  gauge: boolean
  /** Whether the camera is the map view's, the exe's mode 7 (lib/game/mapView.ts). */
  mapView: boolean
}

export interface BattleMap {
  /** Decode the markers and paint every colour they can take. */
  load(): Promise<void>
  /** Hand it the level's picture, or null to leave it blank. */
  ground(raster: MapRaster | null): Promise<void>
  /** Draw one frame on a picture of this size in pixels: the map keeps its place
   * off the left edge and the bottom (`scanner/chain.md`, 0x454597, 0x4545AC). */
  draw(context: CanvasRenderingContext2D, viewWidth: number, viewHeight: number, state: BattleMapState): void
  /** Back to the entrance — the next battle plays it again. */
  reset(): void
  /** Whether the board is in its place with the level's picture on it: the
   * entrance played out and the ground handed over. */
  arrived(): boolean
}

const key = (icon: BlipIcon, colour: readonly number[]): string => `${icon}|${colour.join(',')}`

export function createBattleMap(): BattleMap {
  /** Every marker in every colour it is ever drawn in, painted once. */
  const painted = new Map<string, Sprite>()
  let ground: ImageBitmap | null = null
  let loaded = false
  /** How far into the entrance, 0..SLIDE_FRAMES — the exe's own counter. */
  let entered = 0
  /**
   * The board's half-size on screen as DRAWN, which eases toward the size
   * asked for — the library's `[0x1002C684]`. Null until a battle's first
   * frame, which takes the asked-for size whole: `afInitScanner` copies it in
   * with no ramp (dll 0x1000A293, 0x1000A2CC; `scanner/board.md` § The ease).
   */
  let scale: number | null = null

  return {
    async load() {
      if (loaded) return
      try {
        const markers = await loadTims(MARKERS)
        // A pig takes any of the eight team colours or white while it is the
        // one the camera is on; a crate and a propoint take one colour each.
        // That is the whole set, so there is nothing to work out per frame.
        const wanted: [BlipIcon, [number, number, number]][] = [
          ...BLIP_COLOURS.map((colour) => ['iconpig', colour] as [BlipIcon, [number, number, number]]),
          ['iconpig', BLIP_WHITE],
          ...Object.values(BLIP_OBJECTS).map(
            (marker) => [marker.icon, marker.colour] as [BlipIcon, [number, number, number]]
          )
        ]
        for (const [icon, colour] of wanted) {
          const at = key(icon, colour)
          if (painted.has(at)) continue
          painted.set(at, await tinted(markers.get(icon), colour))
        }
        loaded = true
      } catch (error) {
        // A stripped install has no markers; the rest of the dashboard still
        // draws.
        reportFailure('loading the battle map', error)
      }
    },

    async ground(raster) {
      if (!raster) {
        ground?.close()
        ground = null
        return
      }
      const pixels = new ImageData(new Uint8ClampedArray(raster.rgba), raster.size, raster.size)
      const next = await createImageBitmap(pixels)
      ground?.close()
      ground = next
    },

    reset() {
      entered = 0
      scale = null
    },

    arrived: () => entered >= SLIDE_FRAMES && ground !== null,

    draw(context, viewWidth, viewHeight, state) {
      if (!state.eye) return
      // The entrance is STEPPED, one entry of its table a picture, and the
      // battle draws one picture a step of 40 ms (`scale/frame-rate.md`,
      // 0x47FC49); the delta only says how many have gone by. The counter goes
      // up before the table is read (0x4582F0), so the first picture shows the
      // first entry and the twentieth the last.
      entered = Math.min(SLIDE_FRAMES, entered + state.delta / FRAME_SECONDS)
      const progress = SCANNER_SLIDE[Math.max(0, Math.ceil(entered) - 1)] / 100
      const slide = SCANNER_SLIDE_FROM * (1 - progress)

      // THE SIZE: small while the gauge or the map view is up, and the drawn
      // size ramps toward it a step a picture (lib/game/scanner.ts).
      const wanted = scannerWanted(state.gauge, state.mapView)
      const live = scale === null ? wanted : easeScannerScale(scale, wanted, state.delta)
      scale = live
      // …and the widget slides left with it, so its left edge holds still.
      const cx = SCANNER_CENTRE.left + scannerShrink(live)
      const cy = viewHeight - SCANNER_CENTRE.fromBottom + slide
      const yaw = state.eye.heading

      if (ground) {
        // The board is the square ±scale, cut into cells and laid down two
        // triangles at a time. Its texture's COLUMN runs along world z and its
        // ROW along world x (lib/game/mapRaster.ts), and the library insets
        // the UVs to texel CENTRES — the quad's rim sits on texel 0.5 and 63.5
        // rather than on the texture's own edge.
        const texels = ground.width
        const inset = 0.5
        const usable = texels - 1
        const at = (i: number): number => (i / CELLS) * 2 - 1
        const uv = (t: number): number => inset + ((t + 1) / 2) * usable
        context.save()
        // SMOOTHED, and that is READ now rather than judged: the library sets
        // `D3DTSS_MAGFILTER` and `MINFILTER` to LINEAR once at start-up
        // (dll 0x10006518 and 0x1000652C, the only two filter writes in the
        // whole of `.text`), and `DrawScanner` never touches the state. So a
        // 64-pixel picture over 167 is stretched bilinearly by the original
        // too, and the blocky reading would have been the wrong one.
        context.imageSmoothingEnabled = true
        for (let row = 0; row < CELLS; row++) {
          for (let column = 0; column < CELLS; column++) {
            const px0 = at(row) * live
            const px1 = at(row + 1) * live
            const py0 = at(column) * live
            const py1 = at(column + 1) * live
            // px runs along world x, which is the texture's ROW; py along z,
            // which is its COLUMN.
            const corners: [number, number, number, number][] = [
              [px0, py0, uv(at(column)), uv(at(row))],
              [px0, py1, uv(at(column + 1)), uv(at(row))],
              [px1, py1, uv(at(column + 1)), uv(at(row + 1))],
              [px1, py0, uv(at(column)), uv(at(row + 1))]
            ]
            const screen = corners.map(([px, py]) => {
              const point = projectScanner(px, py, yaw)
              return [cx + point.x, cy + point.y] as [number, number]
            })
            const source = corners.map(([, , u, v]) => [u, v] as [number, number])
            for (const [i, j, k] of [
              [0, 1, 2],
              [0, 2, 3]
            ]) {
              texturedTriangle(
                context,
                ground,
                [source[i], source[j], source[k]],
                grow([screen[i], screen[j], screen[k]])
              )
            }
          }
        }
        context.restore()
      }

      // The blips go through the SAME projection and are drawn upright at
      // their own 10×11 — the library never scales them, never turns them with
      // the board and never clips them, so one outside the board is simply
      // drawn outside it.
      context.save()
      context.imageSmoothingEnabled = false
      for (const blip of state.blips) {
        const marker = painted.get(key(blip.icon, blip.colour))
        if (!marker) continue
        const point = projectScanner((blip.x * live) / SCANNER_REACH, (blip.z * live) / SCANNER_REACH, yaw)
        context.drawImage(
          marker.image,
          Math.round(cx + point.x - BLIP_WIDTH / 2),
          Math.round(cy + point.y - BLIP_HEIGHT / 2),
          BLIP_WIDTH,
          BLIP_HEIGHT
        )
      }
      context.restore()
    }
  }
}
