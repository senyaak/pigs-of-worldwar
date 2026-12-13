// THE BRAIN'S WHOLE VIEW of a turn: read-only copies, nothing live, because the
// brain may not be in this process at all (docs/ai.md).

import type { AiFacts, MountFact } from '../ai'
import { mountCentre } from '../mountCentre'
import { mountRoom } from '../mounts'
import { cornerOf as recordCorner } from '../searchMarks'
import { drowns } from '../drowning'
import type { Pig } from '../game'
import { blastRange, lobOf } from '../grenade'
import type { Lobbed } from '../grenade'
import type { Lobs } from '../lobs'
import { isDead, maxHealthFor } from '../health'
import { SKILL } from '../skills'
import { onField } from '../targetPick'
import { walkGrantFor } from '../walkGrant'
import { walkStep } from '../computerWalk'
import { feetDownAt, swimClip } from '../locomotion'
import { cellsOf, cornerOf, isOpen } from '../mapCells'
import { pathFieldOf } from '../pathField'
import type { BattleCore } from './core'
import { BINOCULARS } from '../mayAct'
import { committed } from './waits'

/** The tile the scorer's probe reads on both axes, 32 (`ai/scorer.md`
 * § The probe), and half a tile, its middle. */
const CENTRE_TILE = 32
const TILE_HALF = 256
/** A tile's mine bit, 0x40, which the live mines answer instead of the file
 * (lib/game/mines.ts). */
const MINE_BIT = 0x40

/** What the battle clock's sum of steps may fall short of a whole hundredth
 * by in floating point (`state.clock`). */
export const CLOCK_SLACK = 1e-6

/**
 * **Every building and ground vehicle as the computer reads it**: its body's
 * place (lib/game/mountCentre.ts), the record's corner radius `[shape+0xC]`
 * (lib/game/searchMarks.ts, `cornerOf`), its health `[+0x4C]` in 128ths, its
 * cells, its room, its count and its holder (lib/game/indoors.ts). A flyer
 * keeps no health and is neither listed nor priced (kind 0x200 lists kinds
 * under 5, 0x441BDE), so it is left out.
 */
const mountsOf = (core: BattleCore): MountFact[] =>
  core.indoors.all().flatMap((mount) => {
    const health = core.mountHealth(mount.id)
    if (health === null) return []
    const record = core.scenery.objects.find((one) => one.id === mount.id)
    if (record === undefined) throw new Error(`mount ${mount.id} has no record on the map`)
    const at = mountCentre(mount)
    return [
      {
        id: mount.id,
        mount: mount.mount,
        kind: mount.kind,
        x: at.x,
        y: at.y,
        z: at.z,
        radius: recordCorner(record),
        health,
        magazine: mount.magazine.map((cell) => ({ ...cell })),
        room: mountRoom(mount.mount, mount.kind),
        aboard: core.indoors.occupants(mount.id),
        holder: core.indoors.holder(mount.id)
      }
    ]
  })

/**
 * **The shot the computer's second press can set off**: the one parked on
 * its pig, when that shot carries its row's hand-detonate flag
 * (`Lob.handDetonate`), which a douse clears. With no shot
 * parked, or one without the flag, the second press 0x449E40 answers 0
 * (`ai/executor-arms.md` § 0x449E40: the second press). So it follows the
 * POINTER, as the player's press does (0x494829, `Lobs.parked`), and not what
 * is in the air: an AIRBURST's five sub-shells falling with nothing parked
 * owe no press. Null when there is none.
 */
export const detonatorShot = (grenades: Lobs, pig: Pig): Lobbed | null => {
  const shot = grenades.parkedShot(pig.id)
  if (shot === null || shot.doused) return null
  const row = lobOf(shot.skill)
  if (row === null) {
    console.warn(`machineFacts: a parked shot of skill ${shot.skill} has no row`)
    return null
  }
  return row.handDetonate ? shot : null
}

/** What the machine is told when it is asked. */
export const factsFor = (core: BattleCore, acting: Pig): AiFacts => {
  const { game, scenery, grenades, sights, actuator, state, query, mines } = core
  // Hands free and the mulling beat spent: ASK. The facts handed over
  // are the brain's whole view — read-only copies, nothing live
  // (docs/ai.md) — and they are DATA, because the brain may not be in
  // this process at all (lib/game/brainPort.ts). The answer is picked
  // up in the branch above, which may be this same step (a local
  // brain) or a dozen steps later (a brain down a pipe).
  const AI_LOG = typeof process !== 'undefined' && process.env?.AI_LOG === '1'
  const actingSide = game.players.indexOf(game.currentPlayer)
  const seen = (
    pig: Pig
  ): { x: number; y: number; z: number; health: number; id: number; name: string } => ({
    x: pig.position.x,
    y: pig.position.y,
    z: pig.position.z,
    health: pig.health,
    // WHICH pig — what a turn's plan is held on (lib/game/plan.ts):
    // a plan about a SPOT quietly transfers to whoever walks onto it.
    id: pig.id,
    // For the telemetry line alone — the brain never reads a name
    // (lib/game/ai.ts, `Seen`).
    name: pig.name
  })
  // How the LAST order ended, read once: the brain's cue and the
  // telemetry's story must be the same reading.
  const previous = actuator.outcome()
  const refusal = actuator.refusal()
  const facts: AiFacts = {
      timeLeft: game.timeLeft,
      wits: core.wits ?? 0,
      mapId: core.mapId ?? 0,
      patches: core.patches,
      previous,
      // `Pig::MayAct` 0x467A10 (`weapons/fire/may-act.md`): a hand that holds
      // something but 64 (0x467A49), feet not in the air (0x467A28), no press
      // or clip it committed to (0x467AA4).
      mayAct:
        acting.holding !== null &&
        acting.holding !== BINOCULARS &&
        state.loco.airborne === null &&
        !committed(core),
      acting: {
        id: acting.id,
        x: acting.position.x,
        y: acting.position.y,
        z: acting.position.z,
        heading: acting.heading,
        aim: sights.angle(),
        health: acting.health,
        maxHealth: maxHealthFor(acting.record),
        walkStep: walkStep(walkGrantFor(acting.record), acting.health),
        rank: acting.pigClass,
        inside: (() => {
          const mount = core.indoors.inside(acting)
          return mount === null
            ? null
            : { id: mount.id, mount: mount.mount, kind: mount.kind, magazine: mount.magazine.map((cell) => ({ ...cell })) }
        })(),
        holding: acting.holding,
        carrying: acting.carrying.map((slot) => ({ ...slot })),
        fallback: game.fallbackOf(acting.id)
      },
      handovers: game.handovers,
      // `[game+0x40C]` over the number of sides `[game+0x344]`
      // (`turns/top-of-turn-pass.md`, 0x48F81B..0x48F82A).
      round: Math.trunc(game.handovers / game.players.length),
      // The probe 0x447110 reads tile (32, 32) whatever it is asked
      // (`ai/scorer.md` § The probe): water, lava or a wall in its flag
      // byte, or a mine still buried there.
      centre: (() => {
        const centre = cornerOf(CENTRE_TILE) + TILE_HALF
        const flags = cellsOf(query).flags(CENTRE_TILE, CENTRE_TILE)
        return !isOpen(flags & ~MINE_BIT) || mines.buried(centre, centre)
      })(),
      foes: game.players.flatMap((player, side) =>
        side === actingSide
          ? []
          : // A DISGUISED pig is not on the list at all — the exe's
            // `Team::BuildTargetList` skips the hidden flag before
            // anything is priced (lib/game/hide.ts). Nor is a pig still
            // OFF THE FIELD: the enemy list's test skips states 8 and 1
            // (0x44A803..0x44A82C, `objects/dead-pig-put-out.md`).
            player.pigs.filter((pig) => !isDead(pig) && !pig.hidden && !game.waiting(pig)).map(seen)
      ),
      // The pig list in the exe's order, everyone on the field, the hidden
      // too: the target pick counts them in a crowd and never targets one
      // (lib/game/targetPick.ts). A pig off the field or gone is no body on
      // it; a corpse still lying is (`onField`, 0x44A803..0x44A82C).
      field: game.pigList.flatMap((id) => {
        const side = game.players.findIndex((player) => player.pigs.some((pig) => pig.id === id))
        const pig = game.players[side].pigs.find((one) => one.id === id)
        if (pig === undefined || !onField(pig, game.waiting(pig))) return []
        const mount = core.indoors.inside(pig)
        return [
          {
            id,
            x: pig.position.x,
            y: pig.position.y,
            z: pig.position.z,
            side,
            rank: pig.pigClass,
            health: pig.health,
            maxHealth: maxHealthFor(pig.record),
            inside: mount === null ? null : { mount: mount.mount, kind: mount.kind },
            hidden: pig.hidden,
            poisoned: core.poison.poisoned(pig),
            frozen: core.freeze.frozen(pig),
            mad: core.madness.mad(pig),
            feetDown: feetDownAt(query, pig.position.x, pig.position.y, pig.position.z),
            swimming: swimClip(core.anim.wornBy(pig).index),
            kills: core.scoreboard.kills(id),
            dealt: core.scoreboard.dealt(id)
          }
        ]
      }),
      // …and the pigs of that list whose body is off the map, the exe's
      // state 8 (lib/game/corpses.ts): the friend test on a dead target
      // reads it (lib/game/grunt.ts).
      gone: game.pigList.filter((id) => game.players.some((player) => player.pigs.some((pig) => pig.id === id && pig.gone))),
      friends: game.currentPlayer.pigs
        .filter((pig) => pig !== acting && !isDead(pig) && !game.waiting(pig))
        .map(seen),
      swimming: state.loco.swimming,
      swims: !drowns(acting.pigClass, game.playerCount),
      // The jetpack's hold on the acting pig, the pack or its canopy
      // (lib/game/jetpack.ts).
      jet: (() => {
        const pilot = core.jetpack.state().pilot
        return pilot === null || pilot.pig !== acting.id ? null : pilot.phase
      })(),
      // Whole hundredths: the exe's clock counts them (`scale/frame-rate.md`).
      clock: Math.floor(state.clock + CLOCK_SLACK),
      players: game.playerCount,
      // The machine's own shot its second press can set off — the parked
      // one, measured where IT is (0x449E94..0x449EFC), not the camera's
      // newest. Planted charges are never it (lib/game/lobs.ts `parked`).
      thrown: (() => {
        const shot = detonatorShot(grenades, acting)
        if (shot === null) return null
        const row = lobOf(shot.skill)
        if (row === null) {
          console.warn(`machineFacts: a parked shot of skill ${shot.skill} has no row`)
          return null
        }
        return {
          x: shot.x,
          z: shot.z,
          age: shot.age,
          // The blast's outer edge — what the dumbest detonation
          // window is as wide as (lib/game/grunt.ts).
          rim: blastRange(row)
        }
      })(),
      chargeWait: state.chargeWait,
      crates: scenery
        .remaining()
        .filter((one) => one.kind === 'crate')
        // Its height the record's own place, the middle of its body
        // (lib/game/obstacles.ts, `boxOf`): what 0x4A8800 measures to.
        .map((one) => ({
          x: one.x,
          y: (one.body.top + one.body.bottom) / 2,
          z: one.z,
          skill: one.skill,
          amount: one.amount
        })),
      pathField: pathFieldOf({
        pigs: core.everyone(),
        acting,
        away: (pig) => core.indoors.inside(pig) !== null || core.airships.carrying(pig),
        decoys: core.hides.decoys(),
        mines: core.mines.bits(),
        objects: scenery.objects,
        targets: core.targets
      }),
      mounts: mountsOf(core),
      doors: core.indoors.doorScan(acting)
    }
  return facts
}
