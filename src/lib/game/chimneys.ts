// THE CHIMNEYS: which props smoke, from when, which way, and what ends it
// (`effects/chimney-smoke.md` in the disasm repo).
//
// `[exe]` `CHIM`, on top of the big windmill of EYRIE and ROAD, has one update of its own,
// the battle's first, and in it makes effect 0x3B half its box over its middle
// (0x48E0CA..0x48E21C). It never makes another: one nudged or knocked loose leaves its
// smoke standing where it was made, and only its destructor finishes it (0x48D6F9), with
// every puff in the air.
//
// The exe has two more that smoke: `SWILL1`, with the same 0x3B, and `CHIM2`, with a bigger
// one, 0x3A. No shipped map places either (`effects/chimney-smoke.py`), so neither is here.
//
// THE WIND is a heading for the whole battle, `[0x4D72A8]`: the one the map's windmill sails
// were placed at, the later of several halved with what came before (0x48D204..0x48D223),
// and on a map without them a roll (0x48F010..0x48F01A). Nothing but this smoke reads it.
//
// What the smoke does once made is lib/game/chimneySmoke.ts.
//
// Pure, game space (Y-down).

import type { MapObject } from '../formats/pog'
import type { EffectField } from './effectField'
import type { Effect } from './effects'
import { placedBody } from './propBox'
import type { Point } from './pose'
import type { Rand } from './random'
import type { Target } from './targets'

/** The model that smokes, breakable kind 0x35. */
const CHIMNEY = 'CHIM'

/** The sails that say which way the wind blows, breakable kinds 0x33 and 0x37 (0x48D1F4,
 * 0x48D1FC). Their other pair, `WIN_SV` and `WIND2V`, does not. */
const VANES = new Set(['WIN_SH', 'WIND2H'])

/** What the heading holds until something sets it (0x48F450). */
const UNSET = -0x200

/** A record's yaw: its field 5, a signed word in 4096ths of a turn. */
const YAW = 5

/** The wind's heading for a battle over these records, in the order they are built. */
export function windHeading(objects: readonly Pick<MapObject, 'name' | 'fields'>[], rand: Rand): number {
  let wind = UNSET
  for (const { name, fields } of objects) {
    if (!VANES.has(name.toUpperCase())) continue
    wind = wind === UNSET ? fields[YAW] : Math.trunc((wind + fields[YAW]) / 2)
  }
  return wind === UNSET ? rand() & 0xfff : wind
}

export interface ChimneyWorld {
  /** Everything breakable still standing (lib/game/targets.ts). */
  targets: readonly Target[]
  /** The map's records, for how each was placed. */
  objects: readonly MapObject[]
  effects: Pick<EffectField, 'chimney'>
  /** `rand()` off the battle's stream. */
  rand: Rand
}

export interface Chimneys {
  /** Ahead of the world's walk, every step: the first one lights them. */
  update(): void
  /** This piece is gone, and its smoke with it. */
  broke(id: Target['id']): void
}

export function createChimneys({ targets, objects, effects, rand }: ChimneyWorld): Chimneys {
  const chimneys = objects.filter(({ name }) => name.toUpperCase() === CHIMNEY)
  // The exe rolls for every map without sails; here only where a chimney would read it, so
  // that no other battle's stream moves.
  const wind = chimneys.length > 0 ? windHeading(objects, rand) : 0
  const smokes = new Map<Target['id'], Effect>()
  let lit = false

  /** Half its box over its middle, in whole units (0x48E0D7..0x48E175). */
  const mouthOf = (record: MapObject): Point => {
    const { at, half } = placedBody(record)
    return { x: Math.trunc(at.x), y: Math.trunc(at.y) - half[1], z: Math.trunc(at.z) }
  }

  return {
    update() {
      if (lit) return
      lit = true
      for (const record of chimneys) {
        if (!targets.some(({ id }) => id === record.id)) continue
        const smoke = effects.chimney(mouthOf(record), wind)
        if (smoke !== null) smokes.set(record.id, smoke)
      }
    },
    broke(id) {
      const smoke = smokes.get(id)
      if (smoke !== undefined) smoke.finished = true
    }
  }
}
