// THE DIAL and the weapon slot beside it, top right.
//
// The brass is always there. The face, the stops and the needle are what the
// dial's own picture says (lib/game/aimDial.ts, `library/aim-dial.md`): this
// steps it once a picture and lays down what that picture shows.

import { aimRadians } from '../../../../lib/game/aim'
import { DIAL_GREEN, NEEDLE_LEVEL, STOP_LEVEL, STOP_LOB, STOP_LOW, stepAimDial } from '../../../../lib/game/aimDial'
import type { Sprite } from '../sprites'
import type { DashFrame, HudCore } from './frame'
import { LAYOUT } from './layout'

/** A sprite at an authored place, turned upside down when `flipped`: the two
 * lower fans and the stop below level are their upper twins with the rows
 * swapped (0x455BB0..0x455CB7; the corner swap of flag 0x80, 0x458A5C). */
const lay = (frame: DashFrame, sprite: Sprite, x: number, y: number, alpha: number, flipped: boolean): void => {
  const { context, scale } = frame
  context.save()
  context.scale(scale, scale)
  context.globalAlpha = alpha / 255
  context.translate(x, flipped ? y + sprite.height : y)
  if (flipped) context.scale(1, -1)
  context.drawImage(sprite.image, 0, 0)
  context.restore()
}

// The dial and the weapon slot, top right. The slot stays empty until
// there is a weapon to put in it.
export const drawDial = (core: HudCore, frame: DashFrame): void => {
  const { skills, dash } = core
  const { context, scale, viewWidth, state, art, blit } = frame
  const { dial: DIAL } = LAYOUT
  const dialX = viewWidth - DIAL.width - DIAL.margin.right
  const dialY = DIAL.margin.top

  // One picture of the dial's own, on the screen's real time: the dashboard's
  // frame runs every picture, under the pause too (0x44E54C), as the map's
  // does (ui/hud.ts).
  stepAimDial(dash.dial, { ...state.dial, menu: skills.open() }, state.delta)
  const shown = dash.dial.shown

  // The face first, under the rim: fan k is `wedge1` for k 0 and 2 and
  // `wedge2` for 1 and 3 (0x2B + (k & 1)), white in the file and multiplied
  // by its colour (`tinted`), at the face's one alpha.
  if (shown.face !== null) {
    const { fans, alpha } = shown.face
    fans.forEach((colour, k) => {
      const painted = colour === DIAL_GREEN ? dash.fans.green : dash.fans.red
      const at = DIAL.fans[k]
      lay(frame, painted[k & 1], dialX + at.x, dialY + at.y, alpha, k >= 2)
    })
  }

  blit(art.get('ang1'), dialX, dialY + DIAL.arc.top)
  blit(art.get('ang3'), dialX, dialY + DIAL.arc.bottom)
  blit(art.get('ang2'), dialX + DIAL.slot.x, dialY + DIAL.slot.top)
  blit(art.get('ang4'), dialX + DIAL.slot.x, dialY + DIAL.slot.bottom)
  blit(art.get('ang5'), dialX + DIAL.slot.cap.x, dialY + DIAL.slot.cap.y)

  // What is in hand, in the ring beside the needle — the same icon the
  // skill menu shows, out of the same archive (ui/skillMenu.ts).
  const carried = skills.icon(state.holding)
  if (carried) {
    const box = DIAL.slot.icon
    blit(
      carried,
      dialX + box.x + (box.width - carried.width) / 2,
      dialY + box.y + (box.height - carried.height) / 2
    )
  }

  // The stops at the range's edges, by the bits the choice wrote
  // (0x4589BF..0x458A5C).
  if (shown.stops !== null) {
    const { bits, alpha } = shown.stops
    const { lob, level, low } = DIAL.stops
    if (bits & STOP_LOB) lay(frame, art.get('divide1'), dialX + lob.x, dialY + lob.y, alpha, false)
    if (bits & STOP_LEVEL) lay(frame, art.get('divide2'), dialX + level.x, dialY + level.y, alpha, false)
    if (bits & STOP_LOW) lay(frame, art.get('divide1'), dialX + low.x, dialY + low.y, alpha, true)
  }

  // The needle turns on the hub. The art points left, which is the draw's
  // 0xC00, level; up is up (0x458784..0x4589B4).
  if (shown.needle !== null) {
    const needle = art.get('angpoint')
    context.save()
    context.scale(scale, scale)
    context.globalAlpha = shown.needle.alpha / 255
    context.translate(dialX + DIAL.hub.x, dialY + DIAL.hub.y)
    context.rotate(aimRadians(shown.needle.angle - NEEDLE_LEVEL))
    context.drawImage(needle.image, -needle.width, -needle.height / 2)
    context.restore()
  }
}
