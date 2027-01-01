// A pig standing hidden as a disguise of one's choosing, for the specs of what meets a
// disguise (unit/disguiseBox.spec.ts, unit/lobMeetsDisguise.spec.ts).

import { expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createHide } from '../src/lib/game/hide'
import type { Decoy, Hides } from '../src/lib/game/hide'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'

/** Facing the world's +z, and its +x. */
export const ALONG_Z = 0
export const ALONG_X = Math.PI / 2
/** Where it stands: the middle of a cell of the map's grid, so that a grenade's blast
 * reaches past none of the nine its sweep looks in. */
export const AT: Point = { x: 1024, y: 0, z: 1024 }
export const from = (x: number, up: number, z: number): Point => ({ x: AT.x + x, y: AT.y - up, z: AT.z + z })

export interface Scene {
  pig: Pig
  hides: Hides
  heard: BattleEvent[]
}

/** A pig standing at `AT`, hidden as `model`. */
export const hiddenAs = (model: Decoy['model'], heading: number): Scene => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['SCOUT'] }],
    spawns: [{ ...AT, heading, pigClass: 0 }]
  })
  const [pig] = game.players[0].pigs
  const heard: BattleEvent[] = []
  const prop = { name: model, id: 1, type: 0, ...AT, yaw: 0 } as unknown as MapObject
  const hides = createHide(
    { pigs: () => [pig], objects: [prop], pickups: () => [], clips: [], claimId: () => 2, pose: NO_POSE, random: () => 0, training: false },
    (event) => heard.push(event)
  )
  expect(hides.concealNow(pig)).toBe(true)
  expect(hides.decoys()[0].model).toBe(model)
  return { pig, hides, heard }
}
