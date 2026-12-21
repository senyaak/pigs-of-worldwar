// THE DIAL and the weapon slot beside it, top right.

import { aimRadians } from '../../../../lib/game/aim'
import type { DashFrame, HudCore } from './frame'
import { LAYOUT } from './layout'

// The dial and the weapon slot, top right. The slot stays empty until
// there is a weapon to put in it.
export const drawDial = (core: HudCore, frame: DashFrame): void => {
  const { skills, dash } = core
  const { context, scale, viewWidth, state, art, blit } = frame
  const { dial: DIAL } = LAYOUT
  const dialX = viewWidth - DIAL.width - DIAL.margin.right
  const dialY = DIAL.margin.top

  // The face first, under the rim: each fan has its point at the hub and
  // opens left, and the pair is mirrored to fill the lower half too.
  context.save()
  context.scale(scale, scale)
  context.translate(dialX + DIAL.hub.x, dialY + DIAL.hub.y)
  context.globalAlpha = DIAL.alpha
  for (const half of [1, -1]) {
    context.save()
    context.scale(1, half)
    for (const wedge of dash.fans) context.drawImage(wedge.image, -wedge.width, -wedge.height)
    context.restore()
  }
  context.restore()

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
  // The needle turns on the hub, and it is the aim angle it shows: the
  // arc is a half-disc and the angle's own limit is ±1023 of 4096, which
  // is the same ±90° (lib/game/aim.ts).
  const needle = art.get('angpoint')
  context.save()
  context.scale(scale, scale)
  context.translate(dialX + DIAL.hub.x, dialY + DIAL.hub.y)
  context.rotate(aimRadians(state.aim ?? 0))
  context.drawImage(needle.image, -needle.width, -needle.height / 2)
  context.restore()
}
