// THE COMPUTER'S THROW: the aim solver's lobbed branch.
//
// `[exe]` `ai/aim-solver.md` § The lobbed branch (0x4158D2..0x415BC6) and its
// probe 0x415C00. Every weapon whose row's +0x10 is not 1 — the grenades, the
// launchers' and the emplacements' shells, the MORTAR — is aimed by a
// search: the solver flies the held aim without drawing it (0x415E30,
// lib/game/aimFlight.ts), sees where it came down, and nudges the pitch or the
// charge by a step it halves each try, keeping the best landing so far. A last
// flight with the object test on must land within 256 of the target, or the
// computer has no shot.
//
// None of it is seen. What the player sees is the aim the computer throws at,
// and whether it throws at all.
//
// Pure: the start and the target in the exe's words, a flight to search with,
// an answer out.

import type { AiWorld } from './ai'
import { exeBodyY } from './aiGround'
import { FlightMode, aimFlight, word } from './aimFlight'
import type { ExePoint, Flown, GunAim, LineWorld } from './aimFlight'
import { lobOf } from './grenade'
import { lineWorldFor } from './gunLine'
import type { LineAsk } from './gunLine'
import { solverBearing } from './shotLine'

/** The squared horizontal distance within which a flight has landed: 256²
 * (0x4159F5, 0x415B34, 0x415B68). */
export const LANDED = 0x10000

/** The charge, out of 0xFFF, and the steps the probe cuts it to: multiples of
 * 80 (`* 0x66666667 >> 5`, then `* 80`, 0x415D48..0x415D65), the least step
 * 0x50 (0x415E0D). */
export const FULL_CHARGE = 0xfff
const CHARGE_CUT = 80
const LEAST_CHARGE_STEP = 0x50

/** The pitch the probe turns round on: above it a long flight is pitched up,
 * at it or below pitched down (0x415DAB). 45°. */
const PITCH_PIVOT = 0x200

/** The miss the probe's reset starts from (0x415C0F). */
const NO_MISS = 0x3fff0001

/** The row of 28 MORTAR, `id − 0x184` (0x41593B). */
export const MORTAR_KIND = 0x2a

/** How much higher than the shooter a target is "high": over 0x800 (0x41594E). */
const HIGH_TARGET = 0x800

/** The rows whose target the solver raises by 1000 before it searches
 * (0x415784..0x41579D): their +0x1D and +0x1E both set, kind 0x25 left out —
 * 0, 1, 4, 5, 7, 25 and 48, the skills 31, 32, 41, 42, 40, 20 and 47
 * (`ai/aim-solver-rows.py`; `ai/aim-solver.md` § Which skill takes which
 * branch). */
const RAISED_KINDS: ReadonlySet<number> = new Set([0, 1, 4, 5, 7, 25, 48])
const RAISE = 1000

/** What the probe moves (its second argument). The bearing's arm, 2, is never
 * passed (`ai/aim-solver.md` § The lobbed branch). */
export enum Probe {
  Pitch = 0,
  Charge = 1
}

/** The flight the search flies: the held aim in a mode, stopped under the
 * target's height `targetY` once it has been at or over it. */
export type Fly = (aim: GunAim, mode: FlightMode, targetY: number) => Flown

/** What the branch is asked. */
export interface LobAsk {
  /** The row, `id − 0x184`. */
  kind: number
  /** The start words, `world+0x1C..0x20`. */
  from: ExePoint
  /** The target words, `world+0x3C..0x40`, as the caller hands them. */
  to: ExePoint
  /** The acting pig is in a building (0x415919..0x415930). */
  inBuilding: boolean
}

/** What the branch answers. */
export interface LobSolution {
  /** The answer: the check's flight came down within 256 (0x415B6E). */
  landed: boolean
  /** The aim it leaves in the outputs (0x415BA6..0x415BC6). */
  aim: GunAim
  /** The last flight, its end absolute (0x415B8F..0x415BA2). */
  last: Flown
}

/** A value as a 16-bit unsigned word. */
const uword = (value: number): number => value & 0xffff

/** Down to a multiple of 80, of a value made non-negative as a word first. */
const cut = (value: number): number => Math.trunc(uword(value) / CHARGE_CUT) * CHARGE_CUT

/** dx² + dz² as the solver's 32-bit `imul`s make it. */
const square2 = (dx: number, dz: number): number => (Math.imul(dx, dx) + Math.imul(dz, dz)) | 0

/**
 * **The lobbed branch, 0x4158D2..0x415BC6**, on the aim the solver's head
 * leaves: the bearing to the target (0x41571D..0x415767), the target raised
 * 1000 for `RAISED_KINDS`.
 *
 * 1. The probe's reset (0x4158E2).
 * 2. Full charge at 45°, a charge probe from a step of 0x7FF
 *    (0x4158E7..0x415907). A charge still 0xFFF after it fell short at the
 *    longest reach: straight to the check (0x41590C..0x415935).
 * 3. The search (0x41593B..0x4159CE): 28 MORTAR full charge, pitch 0x300,
 *    pitch probes from 0x80 until one answers 0, and then straight to the
 *    check (0x415ADC..0x415B12); a target over 0x800 higher, the pig not in a
 *    building, charge 0xFF0, pitch 0x300, pitch probes from 0x80
 *    (0x415944..0x415994); anything else charge 0x870, pitch 0x1E0, charge
 *    probes from 0x438 (0x415996..0x4159CE).
 * 4. The last flight more than 256 off: up to two charge probes, each from a
 *    step of 0x50 (0x4159D0..0x415A42).
 * 5. Still off: pitch probes from 0x10 until one answers 0; still off after
 *    those, the pitch moves by the step that last probe was handed and one
 *    more pitch probe runs (0x415A44..0x415AD5).
 * 6. The check (0x415B14..0x415B73): the last flight within 256, the held aim
 *    flown once more with the object test on its 6th to 25th frame end; the
 *    answer is whether that one lands within 256 too. Otherwise the answer
 *    is 0, and the check's flight is not flown.
 */
export function solveLob(ask: LobAsk, fly: Fly): LobSolution {
  const sx = word(ask.from.x)
  const sz = word(ask.from.z)
  const tx = word(ask.to.x)
  const tz = word(ask.to.z)
  const ty = word(ask.to.y + (RAISED_KINDS.has(ask.kind) ? RAISE : 0))
  // world+0x34, the target's squared distance (0x41571D..0x41575B).
  const reach2 = square2(tx - sx, tz - sz)
  let bearing = word(solverBearing({ x: sx, z: sz }, { x: tx, z: tz }))
  let pitch = 0
  let charge = 0
  const held = (): GunAim => ({ bearing, pitch, charge })
  // The probe's own memory, reset (0x415C0F..0x415C34).
  let best = { miss: NO_MISS, pitch: 0, bearing: 0, charge: 0 }
  let last: Flown | null = null
  const missOf = (flown: Flown): number => square2(flown.end.x - tx, flown.end.z - tz)

  /** **The probe 0x415C00**: one flight of the held aim, the best kept, the
   * aim nudged by `step.value`, the step halved. True while it may go on. */
  const probe = (what: Probe, step: { value: number }): boolean => {
    const flown = fly(held(), FlightMode.Ground, ty)
    last = flown
    const reach = square2(flown.end.x - sx, flown.end.z - sz)
    const miss = missOf(flown)
    // A worse landing goes back to the best; a better one is the best
    // (0x415C9B..0x415CDE).
    if (miss > best.miss) {
      pitch = best.pitch
      charge = best.charge
      bearing = best.bearing
    } else best = { miss, pitch, bearing, charge }
    const long = reach > reach2
    if (what === Probe.Pitch) {
      // Above 45° a long flight goes up and a short one down; at 45° or under
      // the other way round (0x415DA4..0x415DD4).
      const up = pitch > PITCH_PIVOT ? long : !long
      pitch = word(up ? pitch + step.value : pitch - step.value)
    } else if (long) {
      charge = uword(cut(charge - step.value))
    } else {
      const more = cut(charge + step.value)
      charge = more > FULL_CHARGE ? FULL_CHARGE : more
    }
    // The step halved; a charge's cut to 80 as well, and under 0x50 it is
    // spent (0x415DD8..0x415E1A).
    if (step.value <= 1) return false
    step.value = Math.trunc(step.value / 2)
    if (what !== Probe.Charge) return true
    step.value = Math.trunc(step.value / CHARGE_CUT) * CHARGE_CUT
    return step.value >= LEAST_CHARGE_STEP
  }

  /** Probes until one answers 0 (0x415981..0x415992, 0x4159BD..0x4159CE,
   * 0x415B01..0x415B12). */
  const search = (what: Probe, step: { value: number }): void => {
    for (let going = true; going; ) going = probe(what, step)
  }
  const off = (): boolean => last === null || missOf(last) > LANDED
  const chargeStep = { value: 0x7ff }
  const pitchStep = { value: 0 }
  charge = FULL_CHARGE
  pitch = PITCH_PIVOT
  probe(Probe.Charge, chargeStep)
  const short = charge === FULL_CHARGE
  if (!short && ask.kind === MORTAR_KIND) {
    charge = FULL_CHARGE
    pitch = 0x300
    pitchStep.value = 0x80
    search(Probe.Pitch, pitchStep)
  } else if (!short) {
    if (ty - word(ask.from.y) > HIGH_TARGET && !ask.inBuilding) {
      charge = 0xff0
      pitch = 0x300
      pitchStep.value = 0x80
      search(Probe.Pitch, pitchStep)
    } else {
      charge = 0x870
      pitch = 0x1e0
      chargeStep.value = 0x438
      search(Probe.Charge, chargeStep)
    }
    for (let tries = 2; tries > 0 && off(); tries--) {
      chargeStep.value = LEAST_CHARGE_STEP
      probe(Probe.Charge, chargeStep)
    }
    // `handed`, the step the last of these probes was handed: 0 when the
    // first answered 0 (0x415A52, 0x415A88).
    let handed = 0
    if (off()) {
      pitchStep.value = 0x10
      for (let going = probe(Probe.Pitch, pitchStep); going; ) {
        handed = pitchStep.value
        going = probe(Probe.Pitch, pitchStep)
      }
    }
    if (off()) {
      pitch = word(pitch + handed)
      probe(Probe.Pitch, pitchStep)
    }
  }
  let landed = false
  if (!off()) {
    const checked = fly(held(), FlightMode.Check, ty)
    last = checked
    landed = missOf(checked) <= LANDED
  }
  if (last === null) throw new Error('the lobbed branch flew nothing')
  return { landed, aim: held(), last }
}

/**
 * **The computer's throw from a place**: the lobbed branch flown through the
 * brain's world (lib/game/gunLine.ts, `lineWorldFor`, the same ground and the
 * same sweep the gun's second flight meets), at the speed of the skill's row.
 * Every row the branch flies for a thrown skill carries gravity from its birth
 * (`weapons/fire/past-its-life.md` § Kind by kind, +0x24). Null for a skill
 * the engine does not throw.
 */
export function lobFor(
  skill: number,
  from: ExePoint,
  to: ExePoint,
  inBuilding: boolean,
  world: LineWorld
): LobSolution | null {
  const row = lobOf(skill)
  if (row === null) return null
  const flight = { kind: row.kind, speed: row.speed, straight: null }
  return solveLob({ kind: row.kind, from, to, inBuilding }, (aim, mode, targetY) =>
    aimFlight(flight, from, aim, targetY, world, mode)
  )
}

/**
 * **The computer's throw from where it stands**: the acting pig with its
 * soles at `from` (our space, Y-down) throwing `skill` at `target`, each at
 * its body's point, 160 over its feet in the exe's units (lib/game/aiGround.ts,
 * `exeBodyY`; the kind-1 arm hands the solver the pigs' body positions,
 * 0x4458B9..0x44592F, 0x445A61..0x445ADF). Null as `lobFor` is.
 */
export function lobFrom(
  world: LineAsk & { acting: Pick<AiWorld['acting'], 'id'> },
  skill: number,
  from: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  inBuilding: boolean
): LobSolution | null {
  const body = (at: { x: number; y: number; z: number }): ExePoint => ({ x: at.x, y: exeBodyY(at.y), z: at.z })
  return lobFor(
    skill,
    body(from),
    body(target),
    inBuilding,
    lineWorldFor(world, { id: world.acting.id, x: from.x, z: from.z })
  )
}
