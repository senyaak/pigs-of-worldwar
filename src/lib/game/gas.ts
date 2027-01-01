// The GAS canisters' STREAM — 26 POISON, 24 FREEZE and 25 MADNESS — and what
// their clouds do to a pig they wash over.
//
// A gas grenade flies and rolls like any other (its row is in grenade.ts, whose
// `gas` names the cloud), and everything special about it is here. The exe's
// projectile update has an every-5th-frame dispatcher (0x4365a2, byte map
// 0x436D08), and kind 28's arm (0x4366d6) spawns effect 0x5E at the canister's
// own position from **frame 15** of the flight on — so a full fuse lets go a couple of
// dozen little clouds, and a rolling canister DRAWS A LINE of them. The
// destructor spawns one last 0x5E and pops (I_BULIT1 at half volume,
// 0x432d83); there is **no 0x54 blast and no push** — the row's force is nil.
// A doused canister goes quiet entirely (`[proj+0x86]`, 0x437d3b): a gas
// grenade in the water is nothing at all, which lobs.ts already grants by
// never detonating a doused thing.
//
// The TOUCH is `Pig::OnHitObject`'s 0x5E arm (0x477b25): each cloud makes one
// phantom sweep — a sphere, **no line of sight, gas reaches round a corner**,
// and it wakes and pushes nobody. First service per THROW is fifteen points
// FLAT (the falloff 0x48cba0 is only the gate), the Sneeze clip, the squeal —
// and the poison bit. Every later cloud of the same throw only refreshes the
// bit: `[pig+0x3b1]` masks the service and is cleared per attack (0x46965e).
// The poison itself — ten a turn, for ever, cured by any heal — is
// lib/game/poison.ts.
//
// FREEZE is the same canister in everything but its numbers and its cloud
// (`weapons/gas.md` § FREEZE): kind 26's arm 0x436628 spawns 0x5D off its own
// row, the destructor's slot 26 (0x435AD4) one last 0x5D and the same pop, and
// the 0x5D touch (0x477919) is TWENTY flat with no falloff call, the same
// Sneeze and squeal, per-throw mask `[pig+0x3B1] & 2` — and the freeze bit on
// every touch (lib/game/freeze.ts).
//
// MADNESS is the same canister once more (`weapons/gas.md` § MADNESS): kind
// 27's arm 0x436671 streams the red 0x5F, the destructor's slot 27 (0x435AD8)
// is one last 0x5F and the pop. The 0x5F touch (0x477A25) is fifteen flat on
// the first touch of the throw (`[pig+0x3B1] & 4`), the squeal and NO clip,
// and every touch rewinds the madness timer (lib/game/madness.ts). The touch
// also knocks HIDE off (0x477A3B), which no pig ever meets: a hidden pig's body
// is out of the sweep (below), the same belt-and-braces the blast arm's unhide
// is (`weapons/espionage.md` § What reaches a hidden pig at all). And the end
// of a madness canister — the pop (0x432D0E) or the sinking (0x437D70) —
// RELEASES every pig, which is what sets the caught ones running.
//
// The BIG_GUN's 41 GAS SHELL streams too (`weapons/artillery.md` § The six
// shells): the every-5th-frame block lets kind 4 through and sends it to the
// POISON's own arm 0x4366D6, which spawns its 0x5E with kind 28's numbers
// hard-wired (0x4C2494..0x4C249C) — so a shell's stream is the canister's,
// cloud for cloud. Its destructor (0x4344F4) is one more 0x5E, but off the
// SHELL's own row, 2048 of reach, and the shells' boom E_1000P rather than the
// canister's pop; the touch is the 0x5E arm's, so fifteen once per throw
// however many of its clouds a pig stands in.
//
// The read end to end is `weapons/gas.md` in the disasm repo (2026-08-27).
// Pigs, and the pickups, which a cloud only touches (lib/game/sweptPickups.ts): whether a
// dummy answers a 0x5E is unread, and a dummy takes no
// turns to be poisoned on.
//
// Pure, game space (Y-down), like the rest of lib/game.

import { catchesPig } from './blastCatch'
import { lobOf } from './grenade'
import type { Lob, Lobbed } from './grenade'
import { GasCloud } from './gasCloud'
import { fromExeFrames } from './ballistics'
import { ON_THE_FRAME } from './frameClock'
import { DAMAGE_UNIT } from './projectile'
import { hurtPig, isDead } from './health'
import { originY } from './body'
import type { Emit, PigId } from './events'
import type { Pig } from './game'
import type { Madness } from './madness'
import type { Point } from './pose'
import { SKILL } from './skills'
import { bodied } from './bodyTouch'
import { sweepPickups } from './sweptPickups'
import type { SweptPickups } from './sweptPickups'
import type { Wrecks } from './wreck'

/** The frame of the flight the valve opens on (0x4365ba's compare). */
export const GAS_OPEN_FRAMES = 15
/** …and a cloud every 5th frame after it (the dispatcher's own stride). */
export const GAS_PUFF_FRAMES = 5

/** The Sneeze — clip 0x25, played on the pig the moment the gas takes it
 * (0x477b6a..0x477b74), and again by the reaction to being hurt with the bit
 * on (lib/game/reaction.ts). The clip index is the exe's own, off the call site the way
 * every entry of ANIM is (lib/game/locomotion.ts). */
export const SNEEZE_CLIP = 37

/**
 * The row a STREAMED cloud is spawned with — not always the projectile's own.
 * The POISON's arm reads kind 28's row hard-wired (0x4366EF..0x4366FD read
 * 0x4C2494, 0x4C2498 and 0x4C249C), and the GAS SHELL is sent to that arm
 * (byte map 0x436D08: kind 4 takes slot 0 and kind 28 slot 3, and both slots
 * of the table 0x436CF4 are 0x4366D6), so a shell's
 * stream is the canister's 512 and 1920. The FREEZE's and MADNESS's arms read
 * the projectile's own row (0x436649, 0x436692). The pop is always the
 * projectile's own (`pop` below).
 */
export function streamRow(row: Lob): Lob {
  if (row.gas !== GasCloud.Poison) return row
  const poison = lobOf(SKILL.POISON_GAS)
  if (poison === null) {
    console.warn('gas: the POISON canister has no row to stream with')
    return row
  }
  return poison
}

export interface GasWorld {
  pigs: () => Pig[]
  /** …and who among them has no body for a cloud to reach (lib/game/bodyTouch.ts,
   * `bodied`). Optional the way `BlastWorld.buildings` is. */
  buildings?: Pick<Wrecks, 'sheltered'>
  training: boolean
  /** The bit each cloud leaves on a pig: 0x5E's poison (lib/game/poison.ts),
   * 0x5D's freeze (lib/game/freeze.ts), 0x5F's madness (lib/game/madness.ts). */
  poison: { afflict(pig: Pig): void }
  freeze: { afflict(pig: Pig): void }
  madness: Pick<Madness, 'afflict' | 'release'>
  /** Whether anything stands behind the canister in the exe's list
   * (lib/game/projectileEffects.ts). Optional the way `buildings` is: a bare
   * spec keeps no list, and its canister is the last thing in it. */
  behind?: (shot: Lobbed) => boolean
  /** The pickups a cloud's sweep touches (lib/game/sweptPickups.ts). Optional the way
   * `buildings` is. */
  pickups?: SweptPickups
}

export interface Gas {
  /**
   * One frame of a live canister — lobs.ts calls it for every flying or
   * rolling lob whose row says `gas`. Opens the valve at frame 15, lets a
   * cloud go every 5th frame after, each cloud sweeping once as it is born.
   */
  stream(shot: Lobbed): void
  /** The fuse ran out, the shell touched, or the hand detonated it: one last
   * cloud off the projectile's own row and the pop — INSTEAD of a blast,
   * which is the exe's own shape. */
  pop(shot: Lobbed): void
  /** Water doused it mid-stream: the valve is forgotten, nothing more comes.
   * The pop never happens — lobs.ts never detonates a doused thing. */
  quench(shot: Lobbed): void
  /** One POISON cloud here, nobody's, off the canister's own row: what a DRUM2 goes up
   * in (0x465314..0x465332; lib/game/crateBlast.ts). */
  loose(at: Point): void
  /** An attack begins (0x46965E) or a turn is over (0x467ED8): every pig's marks go, and
   * the next cloud of each kind is paid for again. */
  unmark(): void
  /** Drop everything — a new battle. */
  clear(): void
}

export function createGas(world: GasWorld, emit: Emit): Gas {
  /** Per live canister: when the NEXT cloud is due, in seconds of `age`. */
  const valves = new Map<number, number>()
  /** Who has been SERVICED by each kind of cloud — paid the points and sneezed. The exe's
   * `[pig+0x3B1]`, a bit a kind (2 at 0x477922, 4 at 0x477A40, 8 at 0x477B39): on the
   * pig, so whoever's cloud it was. */
  const serviced: Record<GasCloud, Set<Pig['id']>> = {
    [GasCloud.Freeze]: new Set(),
    [GasCloud.Madness]: new Set(),
    [GasCloud.Poison]: new Set()
  }
  const unmark = (): void => Object.values(serviced).forEach((marks) => marks.clear())

  /** Which status a cloud's touch sets — the arm of `Pig::OnHitObject` its id
   * takes (0x477919 for 0x5D, 0x477A25 for 0x5F, 0x477b25 for 0x5E). */
  const statusOf = (cloud: GasCloud): GasWorld['poison'] =>
    cloud === GasCloud.Freeze ? world.freeze : cloud === GasCloud.Madness ? world.madness : world.poison

  /** Canisters whose end has been seen: the sinking calls the release once, at
   * the douse (0x437D70), however many frames the canister takes to go under. */
  const ended = new Set<number>()

  /** The end of a MADNESS canister: every pig released (0x437600), and the
   * camera handed to the last one with a running timer. */
  const releaseFor = (shot: Lobbed): void => {
    if (ended.has(shot.id)) return
    ended.add(shot.id)
    const row = lobOf(shot.skill)
    if (row === null || row.gas !== GasCloud.Madness) return
    const held = world.madness.release(world.pigs())
    if (held !== null) emit({ kind: 'madLoose', pig: held.id })
  }

  /** The canister's next cloud, at its own spot. */
  const puff = (shot: Lobbed, row: Lob): void => {
    puffAt({ x: shot.x, y: shot.y, z: shot.z }, row, world.behind?.(shot) ?? false, shot.owner)
  }

  /** One cloud, born here with `row`'s numbers: the picture, then the sweep. `reached` is
   * `gasPuffed`'s (lib/game/events.ts), `by` whose weapon it is. */
  const puffAt = (at: Point, row: Lob, reached: boolean, by: PigId | undefined): void => {
    if (row.gas === undefined) return
    const cloud = row.gas
    // …with the phantom it sweeps with, the row's radius and force
    // (`0x487AD0`'s fourth and sixth arguments), which is what reaches a
    // projectile in flight (lib/game/flightSweeps.ts).
    emit({ kind: 'gasPuffed', at, cloud, radius: row.blast, force: row.force, reached })
    const paid = serviced[cloud]
    // Fifteen points FLAT for the poison and the madness, twenty for the
    // freeze — the row's damage over the health unit. The poison's falloff is only the gate, and
    // the freeze's arm calls none at all. Who the cloud catches is its
    // sweep's, every blast's square (lib/game/blastCatch.ts). So no share in the
    // amount; the poison's gate in the square's corners is #865's.
    const points = row.damage / DAMAGE_UNIT
    const status = statusOf(cloud)
    // A pig INSIDE a building or a vehicle, climbing in, or on a jetpack's ride
    // is in no sweep (`bodied`, 0x406A3F), and nothing hands it the touch: the
    // mounts' own handlers return on a cloud's id (0x49C68A, 0x4406E0;
    // `weapons/gas-inside.md`), so a cloud asks nothing of the mounts either.
    // It is not serviced: out again, the next cloud is its first of the attack.
    for (const pig of bodied(world.pigs(), world.buildings)) {
      // …and neither a dead pig nor one taken off the map is in the cloud.
      if (pig.gone || isDead(pig)) continue
      // …and a DISGUISED one is untouchable by gas ENTIRELY — read both ways
      // (2026-08-27): the hidden pig's body is inert (`[body+0x44] & 1`, the
      // sweep's first test at 0x406AEA skips it), and the decoy's own effect
      // arm EXCLUDES the status-gas ids 0x5C..0x61 (0x48EB18). A bush does
      // not breathe. `weapons/espionage.md` in the disasm repo.
      if (pig.hidden) continue
      if (!catchesPig({ at, radius: row.blast }, pig)) continue
      const body = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
      // The points are paid once an attack…
      if (!paid.has(pig.id)) {
        paid.add(pig.id)
        const outcome = hurtPig(pig, points, world.training, emit)
        // A blow like any weapon's: the touch passes cause 0 (0x477b54), which on
        // the pig being played ends its turn (0x467c56, `turns/notes.md`).
        emit({ kind: 'damaged', at: body, amount: points, pig: pig.id, blow: true })
        emit({ kind: 'gassed', pig: pig.id, at: body })
        // The Sneeze — over the hit, not instead of anything: a standing pig
        // sneezes and goes back to standing about. The madness arm plays no
        // clip (0x477A40..0x477B09).
        if (cloud !== GasCloud.Madness) emit({ kind: 'clip', pig: pig.id, index: SNEEZE_CLIP, once: true })
        if (outcome === 'gibbed') emit({ kind: 'killed', pig: pig.id, by, gibbed: true })
      }
      // …and the bit goes on (or is refreshed) for EVERYONE the cloud reaches,
      // AFTER the points, as each arm writes it (0x4779FA, 0x477B09, and the
      // poison's after its clip): the madness's 250 is not cut by the touch's
      // own fifteen (lib/game/madness.ts).
      status.afflict(pig)
    }
    // …and the crates and the drums, told of it as of any blast, round a corner too: one
    // on its way down loses its canopy (0x40A296, 0x4665B1).
    if (world.pickups !== undefined) {
      sweepPickups({ at, effect: cloud, radius: row.blast, force: row.force }, row.damage, world.pickups, () => false)
    }
  }

  /** `shot`'s own row, or null, said, when it has none to puff with. */
  const rowOf = (shot: Lobbed): Lob | null => {
    const row = lobOf(shot.skill)
    if (row === null) console.warn(`gas: skill ${shot.skill} streams and has no row`)
    return row
  }

  return {
    stream(shot) {
      const own = rowOf(shot)
      if (own === null) return
      const row = streamRow(own)
      const open = fromExeFrames(GAS_OPEN_FRAMES)
      // The age is a running sum of the battle's steps, a hair off the frame it
      // stands on, as the fuse is (lib/game/lobFlight.ts, `fuseOut`).
      const age = shot.age + ON_THE_FRAME
      if (age < open) return
      let due = valves.get(shot.id)
      if (due === undefined) {
        // The valve opens: the hiss starts here and runs as a poll, the way
        // the fuse's tick does (contracts/sound.ts).
        emit({ kind: 'gasStreaming', at: { x: shot.x, y: shot.y, z: shot.z } })
        due = open
      }
      while (age >= due) {
        puff(shot, row)
        due += fromExeFrames(GAS_PUFF_FRAMES)
      }
      valves.set(shot.id, due)
    },
    pop(shot) {
      // The madness's pop releases BEFORE its last cloud's sweep: the exe
      // spawns the cloud, calls 0x437600 (0x432D0E), and the cloud sweeps the
      // frame after it is born — so a pig only that last cloud catches runs at
      // once, and is not the one handed the camera.
      releaseFor(shot)
      const row = rowOf(shot)
      if (row !== null) puff(shot, row)
      emit({ kind: 'gasPopped', at: { x: shot.x, y: shot.y, z: shot.z }, skill: shot.skill })
      valves.delete(shot.id)
    },
    quench(shot) {
      releaseFor(shot)
      valves.delete(shot.id)
    },
    loose(at) {
      const row = lobOf(SKILL.POISON_GAS)
      if (row === null) throw new Error('the POISON canister has no row for a cloud')
      // Raised while the battle steps, ahead of the effects being owed their time
      // (lib/game/engine.ts, `update`), so its clock runs from this very step: an update
      // at its birth besides would put a second one inside its first frame.
      puffAt(at, row, false, undefined)
    },
    unmark,
    clear() {
      unmark()
      valves.clear()
      ended.clear()
    }
  }
}
