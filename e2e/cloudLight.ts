// WHOSE CLOUD A LIT SPOT IS: a cloud's records are flat squares of one colour, each added
// whole (exe: effects/cloud.md in the disasm repo, 0x489FF5, 0x48A03E..0x48A086), so however
// many of one colour lie over a spot, its green gains a fixed share of what its red gains. A
// grenade's orange cloud rolls a green for every record (0x489843..0x489855), and a spot
// under it is off any one share.

import { cloudChannel } from '../src/lib/game/cloud'
import type { CloudColour } from '../src/lib/game/cloud'
import type { Rgb } from './puffLight'

/** One spot of a frozen look, drawn with the cloud alone and with no effect at all. */
export interface CloudRead {
  lit: Rgb
  bare: Rgb
}

/** The full of a channel: a sum stops there and says nothing of what was added. */
const FULL = 255

/** The spots a cloud lit that can be told, neither red nor green at the full. */
export const readable = (reads: readonly CloudRead[]): CloudRead[] =>
  reads.filter(({ lit: [r, g], bare: [under] }) => r > under && r < FULL && g < FULL)

/** …and those of them that records of `own` colour do not account for: the green they
 * gained is off its share by more than a rounding of the card's a record. */
export const notOf = (own: CloudColour, reads: readonly CloudRead[]): CloudRead[] => {
  const [red, green] = own.map(cloudChannel)
  return readable(reads).filter(({ lit, bare }) => {
    const records = (lit[0] - bare[0]) / red
    return Math.abs(lit[1] - bare[1] - records * green) > records + 1
  })
}
