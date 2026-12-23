// A lob or a gun's round let go in the air over flat ground, for the specs of what
// a flying round meets (unit/roundBoxes.spec.ts, unit/roundPlank.spec.ts).

import { fromExeSpeed } from '../src/lib/game/ballistics'
import { createBullets } from '../src/lib/game/bullets'
import type { BulletWorld, Bullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import type { LobWorld, Lobs } from '../src/lib/game/lobs'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { NO_POSE } from '../src/lib/game/pose'
import { terrain } from './fixture'

export interface Air {
  lobs: Lobs
  shot: Lobbed
  bursts: () => Point[]
}

/** A lob of `skill` high over the ground at `from`, flying at `speed` exe units a
 * frame. */
export function inTheAir(skill: number, from: Point, speed: Point, more: Partial<LobWorld>): Air {
  const events: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false, laid: () => [], put: () => false } as never,
      pose: NO_POSE,
      random: () => 0,
      ...more
    },
    (event) => events.push(event)
  )
  const shot = lobs.drop(skill, from, 0, 0, 0)
  if (shot === null) throw new Error(`skill ${skill} is not a lob`)
  shot.vx = fromExeSpeed(speed.x)
  shot.vy = fromExeSpeed(speed.y)
  shot.vz = fromExeSpeed(speed.z)
  const bursts = (): Point[] => events.flatMap((one) => (one.kind === 'blasted' ? [one.at] : []))
  return { lobs, shot, bursts }
}

/** The guns over flat ground, and where each round let go that has ended did. */
export function guns(more: Partial<BulletWorld>): { bullets: Bullets; ends: () => Point[] } {
  const events: BattleEvent[] = []
  const bullets = createBullets(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false },
      pose: NO_POSE,
      random: () => 0.5,
      ...more
    },
    (event) => events.push(event)
  )
  return { bullets, ends: () => events.flatMap((one) => (one.kind === 'shotLanded' ? [one.at] : [])) }
}
