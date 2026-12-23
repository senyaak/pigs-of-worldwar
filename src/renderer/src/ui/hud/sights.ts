// THE SIGHTS OVERLAY: what the dashboard lays over the rifle cam and the barrel
// cam — black side bars down a building's or a vehicle's gun, the black mask
// with its round hole on foot, and the `target` crosshair in the middle of
// either.
//
// `[exe]` `library/sights-switches.md`, `library/sights-art.md` and
// `weapons/fire/barrel-cam-sights.md` (the disasm repo). Entering camera mode
// 0x0E or 0x11 raises the HUD's sights flag and leaving either drops it
// (0x49F8D6..0x49F8DE, 0x49F87D..0x49F8A9); the overlay 0x457EB0 draws while
// it is up. Every size is in SCREEN pixels, the same at every Display Mode but
// the bars' height, which is the screen's: the exe scales none of the pieces.

import type { DashFrame, HudCore } from './frame'

/** Which of the overlay's two shapes is up, or none. */
export enum SightsOverlay {
  /** On foot: the black screen with the round hole, `chars\sight.mad`. */
  Mask = 'mask',
  /** In a building or a vehicle, `[pig+0x2EC]` 3 or 4: the two side bars. */
  Bars = 'bars'
}

/** Each bar's width, pixels: 0xF0 (0x457EEB..0x457F85). */
export const BAR_WIDTH = 240
/** The mask's model is laid at 0.8 of its own units a pixel (the double
 * 0x4BC808, 0x454A63..0x454AA9)… */
export const MASK_SCALE = 0.8
/** …and 9 pixels above the screen's centre (the double 0x4BC810). */
export const MASK_RISE = 9
/** How many of the model's triangles the HUD lays: 46 records, 0x51CB58 to
 * 0x51D2A8 by 0x28 (0x454A2C, 0x454C0B..0x454C1B). */
export const MASK_RECORDS = 46
/** `target`, dashtims entry 24: 48 by 48 (0x4CF7B8, 0x4CF7BC), at its own size. */
export const TARGET_SIZE = 48
/** The mask's model: `chars\sight.mad` (0x4CF974), its one model `hole`. */
export const SIGHT_ARCHIVE = 'Chars/SIGHT.MAD'
export const SIGHT_MODEL = 'hole'

/** One of the mask's triangles on the screen: three corners, pixels. */
export type ScreenTriangle = readonly [readonly [number, number], readonly [number, number], readonly [number, number]]

/**
 * Which shape is up: none outside the two sights modes; the bars when the
 * acting pig is in a building or a vehicle, else the mask (0x457EB5..0x457EDF;
 * the remake's `inside` is either, `lib/game/indoors.ts`).
 */
export const overlayFor = (sighted: boolean, inside: boolean): SightsOverlay | null =>
  !sighted ? null : inside ? SightsOverlay.Bars : SightsOverlay.Mask

/**
 * The mask's triangles laid on a screen `width` by `height`, once, as the HUD's
 * constructor lays them (0x454A40..0x454C1B): a corner's model z times 0.8 plus
 * half the width across, its y times 0.8 plus half the height less 9 down. The
 * model is flat in its y–z plane, every x 5 (`sights-art.md` § What the model is).
 * `positions` is the model's de-indexed corners, three floats each, three
 * corners a triangle (lib/formats/model.ts).
 */
export function maskTriangles(positions: Float32Array, width: number, height: number): ScreenTriangle[] {
  const corner = (at: number): readonly [number, number] => [
    positions[at * 3 + 2] * MASK_SCALE + width / 2,
    positions[at * 3 + 1] * MASK_SCALE + height / 2 - MASK_RISE
  ]
  const count = Math.min(MASK_RECORDS, Math.floor(positions.length / 9))
  return Array.from({ length: count }, (_, index) => [corner(index * 3), corner(index * 3 + 1), corner(index * 3 + 2)])
}

/** Where `target` stands: centred, `W/2 − 24`, `H/2 − 24`
 * (`library/dashboard-anchors.md`, 0x454641..0x454675). */
export const targetCorner = (width: number, height: number): { x: number; y: number } => ({
  x: width / 2 - TARGET_SIZE / 2,
  y: height / 2 - TARGET_SIZE / 2
})

/** The mask, filled as one path. Each triangle is wound the same way first, so
 * two that overlap cannot cancel, and one fill leaves no seam between them. */
const fillMask = (context: CanvasRenderingContext2D, mask: readonly ScreenTriangle[]): void => {
  const path = new Path2D()
  for (const [a, b, c] of mask) {
    const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const [second, third] = turn < 0 ? [c, b] : [b, c]
    path.moveTo(a[0], a[1])
    path.lineTo(second[0], second[1])
    path.lineTo(third[0], third[1])
    path.closePath()
  }
  context.fill(path, 'nonzero')
}

/** The overlay over the whole screen, under everything else on the dashboard,
 * in the screen's own pixels: opaque black (0xFF000000, untextured) for the bars
 * and the mask, then `target` in its own colours (0x457F8E..0x457F95). */
export const drawSights = (core: HudCore, frame: DashFrame): void => {
  const { context, state, art } = frame
  if (state.sights === null) return
  const { width, height } = core.canvas
  context.save()
  context.fillStyle = '#000000'
  if (state.sights === SightsOverlay.Bars) {
    context.fillRect(0, 0, BAR_WIDTH, height)
    context.fillRect(width - BAR_WIDTH, 0, BAR_WIDTH, height)
  } else {
    fillMask(context, core.dash.mask)
  }
  const mark = art.get('target')
  const at = targetCorner(width, height)
  context.drawImage(mark.image, at.x, at.y, TARGET_SIZE, TARGET_SIZE)
  context.restore()
}
