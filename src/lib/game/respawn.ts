// A DEATH MATCH'S PIG COMES BACK — the score game's respawn 0x467220, which the
// death dispatcher calls last of all, after the pig's own command
// (0x468B0A..0x468B29; `damage/respawn.md` in the disasm repo).
//
// What the player sees: the pig that died is gone until the next player's
// turn. Then it drops in by aeroplane and canopy at one of its side's spawn
// points, on full health (one point once SUDDEN DEATH's round has come), with
// its family's starting kit and nothing it picked up, not winded, not
// poisoned, frozen or disguised, its hand empty. Its kills, damage dealt, best
// turn and medals stay. The drop-in is the walker's and the arrival's
// (lib/game/game.ts, `letIn`; lib/game/battle/arrival.ts).
//
// Pure, game space, Y-down.

import type { Anim } from './anim'
import { respawnHealth, roundOf } from './deathMatch'
import type { PigId } from './events'
import type { Game, Pig } from './game'
import { outfit } from './kits'
import { ANIM, restingY } from './locomotion'
import { overlap } from './orientedBox'
import { pigBoxAbout, pigBoxOn } from './pigBox'
import type { Rand } from './random'
import { pickRespawn, releaseRespawn } from './respawnPoints'
import type { PickedPoint, RespawnPoint, RespawnStore } from './respawnPoints'
import { createStepMemory } from './sidestep'
import { headingOfYaw } from './targeting'
import type { TerrainQuery } from './terrain'
import { HEIGHT_SCALE } from './terrain'

/** How far over the ground the respawn leaves the pig while it waits:
 * `Map::SampleHeight(x, z) + 0x40` (0x46767A). The arrival lifts it 0xA00 from
 * there (lib/game/dropIn.ts, `arrive`), 2624 in all
 * (`parachute/drop-heights.md` § The arrival). */
export const RESPAWN_RISE = 0x40

/** The yaw word's mask on the way to vtbl+0x48, `& 0xFFF` (0x4676D6). */
const YAW_MASK = 0xfff

export interface RespawnWorld {
  game: Game
  anim: Anim
  query: TerrainQuery
  /**
   * The pigs whose box can stand on a point: the picker's sweep meets bodies
   * only, so a pig off the field, inside something or removed is none of them
   * (bit 0 of `[body+0x44]`, 0x406A3F; `damage/respawn.md` § The spawn
   * picker).
   */
  bodies: () => readonly Pig[]
  /** Out of the mount it died in, if it did: its death cleared `[pig+0x170]`
   * (0x467D7E), so it waits and comes down inside nothing (lib/game/indoors.ts,
   * `clear`). */
  outside: (pig: Pig) => void
  /** The status byte `[pig+0x3A4]` zeroed (0x467570): the poison's bit… */
  poison: { cure(pig: PigId): void }
  /** …and the freeze's. */
  freeze: { thaw(pig: PigId): void }
  /** The exe's `rand()` off the battle's stream (lib/game/random.ts). */
  rand: Rand
  /** The bar's strength strip and score lines queued, the respawn's last call
   * (0x45EC50 at 0x4677F1..0x467803; lib/game/strengthStrip.ts). */
  strip: () => void
}

export interface Respawns {
  /** A pig's death has finished in the score game: it comes back. */
  respawn(pig: Pig): void
  /**
   * The walker has let a pig in: its spawn point is free again (0x46784B), and
   * the answer is how far over the ground it waited, `RESPAWN_RISE` for a pig
   * sent back here and nothing for any other.
   */
  arrived(pig: Pig): number
}

/**
 * The respawn, over `stores`, one per side in the game's order
 * (lib/game/respawnPoints.ts, `respawnStores`).
 */
export function createRespawns(world: RespawnWorld, stores: readonly RespawnStore[]): Respawns {
  const { game, anim, query } = world
  /** Each waiting pig's point, `[pig+0x3D0]` (0x49975E, 0x49980A). */
  const held = new Map<PigId, { side: number; index: PickedPoint['index'] }>()

  /** The picker's sweep: another pig's box overlapping this pig's, stood with
   * its body at the point's x, y and z words (0x49966E..0x499716). */
  const occupied =
    (pig: Pig) =>
    (point: RespawnPoint): boolean => {
      const here = pigBoxAbout({ x: point.x, y: -point.y * HEIGHT_SCALE, z: point.z })
      return world.bodies().some((other) => other !== pig && overlap(pigBoxOn(other.position), here))
    }

  return {
    respawn(pig) {
      const side = game.players.findIndex((player) => player.pigs.includes(pig))
      const store = stores[side]
      if (store === undefined) {
        console.warn(`pig ${pig.id} died on side ${side}, which keeps no respawn points`)
        return
      }
      // Its side's point (0x46762E): the picker comes before anything about
      // the pig is put right, since a point it cannot pick leaves it gone.
      const picked = pickRespawn(store, occupied(pig), world.rand)
      if (picked === null) {
        console.warn(`side ${side} has no respawn point for pig ${pig.id}: it stays gone`)
        return
      }
      held.set(pig.id, { side, index: picked.index })
      // Full health under HEALTH, or one point in SUDDEN DEATH's rounds
      // (0x4672D7..0x46732A).
      pig.health = respawnHealth(
        pig.record,
        game.healthFactor,
        roundOf(game.handovers, game.players.length),
        game.suddenDeath
      )
      // Not winded (`[pig+0x1B8]`, 0x467358) and not disguised (`[pig+0x3B2]`,
      // 0x467595); the record's kit and nothing else (0x46742B..0x467488), and
      // nothing in hand (`[pig+0x2F4]`, 0x46749B).
      pig.exertion = 0
      // …nor going round anything (0x4675B5..0x4675C1).
      pig.steps = createStepMemory()
      pig.hidden = false
      pig.carrying = outfit(pig.record)
      pig.holding = null
      // The status byte, poison and freeze alike (0x467570).
      world.poison.cure(pig.id)
      world.freeze.thaw(pig.id)
      // State 0 then 1: neither dying nor removed, but off the field
      // (0x46748F, 0x4676F7).
      pig.dead = false
      pig.gone = false
      // Standing still, the aiming arms down (0x4675EA..0x4675F9).
      anim.setClip(pig, ANIM.IDLE)
      anim.overlay(pig, -1, 0)
      // At the point's x and z, 0x40 over the ground there (0x467664..
      // 0x46767A), facing the point's yaw as it is (0x4676D0..0x4676E0).
      world.outside(pig)
      pig.position = { x: picked.x, y: restingY(query, picked.x, picked.z) - RESPAWN_RISE, z: picked.z }
      pig.heading = headingOfYaw(picked.yaw & YAW_MASK)
      // …until the next player's turn (0x467702).
      game.standBy(pig)
      // …and the bar drops in with the strip and the score lines (0x467803).
      world.strip()
    },
    arrived(pig) {
      const point = held.get(pig.id)
      if (point === undefined) return 0
      held.delete(pig.id)
      const store = stores[point.side]
      if (store !== undefined) releaseRespawn(store, point.index)
      return RESPAWN_RISE
    }
  }
}
