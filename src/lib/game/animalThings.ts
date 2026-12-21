// THE WORLD LIST AS A BEE SEES IT — every object the choice 0x4395C0 scores
// or follows (lib/game/animalSeek.ts), out of the battle's pigs and its target
// list, in the order the exe's world list `[0x537FBC]` has them.
//
// That list is in creation order, its one insert appending
// (`objects/load-order.md`): the map's records in record order, each pig at
// its spawn marker's record, and whatever the battle makes after them — a dead
// pig's boots — in the order made, numbered past every record
// (lib/game/scenery.ts, `claimId`). So sorting by those ids is the list's
// order, and the order breaks a tie of scores: the first is kept.
//
// The choice tests no placed flag (0x4395D8..0x43969A): a record the script
// still holds back is scored like the rest. A pig waiting to come on or gone
// stays on the list, scored nothing, and a bee that follows a pig that goes
// keeps to where it lies. What leaves the list is a target broken or taken off
// it (lib/game/targets.ts), and its follower lets go
// (lib/game/animalFlock.ts).
//
// Pure.

import { ThingKind } from './animalSeek'
import type { Thing } from './animalSeek'
import { originY } from './body'
import type { Pig } from './game'
import type { MapObject } from '../formats/pog'
import { BOOTS_MODEL } from './targets'
import type { Target } from './targets'

/** What the list is read from. */
export interface ThingSources {
  /** Every pig of every side, on the field or not. */
  pigs: readonly Pig[]
  /** The breakables still on the list (lib/game/targets.ts). */
  targets: readonly Target[]
  /** The map's record names, by id. */
  names: ReadonlyMap<MapObject['id'], MapObject['name']>
  /** The marker a pig was fielded from, or null (`Game.recordOf`). */
  recordOf(pig: Pig): MapObject['id'] | null
  /** Waiting to come on: state 1 (`Game.waiting`). */
  waiting(pig: Pig): boolean
  /** The pig on turn. */
  acting: Pig
  /** Its side is the computer's in a game of one player. */
  computerInCampaign(pig: Pig): boolean
}

/** The breakable kinds the choice scores: 1, the BOOTS, and 0x1F, the outhouse
 * (0x439601, 0x439604; `[+0x84]` is the name-table row less 0x1C,
 * lib/game/breakable.ts `isBog`). */
const kindOf = (target: Target, names: ThingSources['names']): ThingKind | null => {
  if (target.bog) return ThingKind.Bog
  const name = target.built ?? names.get(target.id)
  if (name !== undefined && name.toUpperCase() === BOOTS_MODEL) return ThingKind.Boots
  return null
}

/** The things, in the world list's order. A pig fielded from no marker — none
 * is, on a shipped map — stands after every record. */
export function thingsOf(from: ThingSources): Thing[] {
  const listed: { order: number; thing: Thing }[] = []
  for (const target of from.targets) {
    const kind = kindOf(target, from.names)
    if (kind === null) continue
    listed.push({
      order: target.id,
      thing: {
        key: `object:${target.id}`,
        kind,
        x: target.x,
        y: target.y,
        z: target.z,
        out: false,
        health: 0,
        computerInCampaign: false,
        acting: false
      }
    })
  }
  for (const pig of from.pigs) {
    const record = from.recordOf(pig)
    listed.push({
      order: record ?? Number.MAX_SAFE_INTEGER,
      thing: {
        key: `pig:${pig.id}`,
        kind: ThingKind.Pig,
        x: pig.position.x,
        y: originY(pig.position.y, pig.body),
        z: pig.position.z,
        out: pig.gone || from.waiting(pig),
        health: pig.health,
        computerInCampaign: from.computerInCampaign(pig),
        acting: pig === from.acting
      }
    })
  }
  // A stable sort keeps two pigs of no marker in the order they were made.
  return listed.sort((a, b) => a.order - b.order).map((one) => one.thing)
}
