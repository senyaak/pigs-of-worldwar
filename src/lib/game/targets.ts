// Everything on a map that is not a pig and can still be knocked down: the
// training ground's dummies, and the whole of a map's SCENERY beside them.
//
// In the original they are all ONE class — vtable 0x4bd440, constructor
// 0x48d000, the list at `[0x537df0]` — and they answer the SAME virtual slot a
// pig does, `[vtbl+0x34]`, so the melee strike hits them through exactly the
// same call it hits a body with (0x476723).
//
// **A dummy is not a special case; it is the cheapest row of a table.** The
// constructor reads the health out of 0x4d6d18 by the record's kind, and every
// dummy type is 128 of the engine's 128ths — one whole point (`weapons/melee.md`),
// which play said before the disassembly did. A house wall is 60 points out of
// the same table, and the reason "тнт не дамажит дом" was that this file only
// ever built targets for the one name it had seen break
// (lib/game/breakable.ts).
//
// Pure: records in, targets out, plus the reach test the melee shares.

import { isFixed } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import { isBodiless } from './bodiless'
import { bladeStrikes, breakableHealth, isBog, isMetal, isStructure } from './breakable'
import { caught, strikeGap } from './melee'
import type { Point } from './melee'
import { healBackOf } from './pieceDamage'
import type { Piece } from './pieceDamage'
import { boxOf, orientedOf } from './obstacles'
import type { Oriented } from './orientedBox'
import { HEIGHT_SCALE } from './terrain'

/** What the training ground's dummies are called in a map's own `.MAD`. */
export const DUMMY_MODEL = 'DUMMY'

/**
 * What a DUMMY is worth in health — one point, so the weakest thing that swings
 * still flattens it.
 *
 * Named here because the whole training ground rests on it; every other
 * breakable's number comes out of `breakableHealth`.
 *
 * A target is hurt through the breakable's own TakeDamage 0x48D990
 * (lib/game/pieceDamage.ts), which has no training floor: the training ground
 * kills dummies, that is what they are for.
 */
export const DUMMY_HEALTH = 1

/** A breakable piece standing on the map: what TakeDamage reads and writes
 * (lib/game/pieceDamage.ts, `Piece`) and where and what it is. */
export interface Target extends Piece {
  /** The POG record's own id — what identifies its art, so a broken one can
   * be taken off the map and out of the collision world. */
  id: number
  /**
   * Where it stands, in the GAME's own space — the space a pig's node lives
   * in, and the space the blade's points come back in.
   *
   * The record's stored y is an ELEVATION, up-positive, of the model's
   * CENTRE; game space is Y-DOWN and rides `HEIGHT_SCALE`. Converting it is
   * not a detail: taking the record's y as it stands puts a dummy some three
   * thousand units from a blade that has to be within 360 of it, so every
   * swing missed on the vertical alone while the horizontal was dead on.
   * `three/props.ts` places the ART by exactly this line.
   */
  x: number
  y: number
  z: number
  /** A piece of a building set — the only broken thing whose damage prints
   * a floating number (lib/game/breakable.ts, `isStructure`). */
  structure: boolean
  /** …and whether it is METAL, which is what a blast on it SOUNDS like
   * (lib/game/breakable.ts, `isMetal`). */
  metal: boolean
  /** …and whether it is the OUTHOUSE, whose break alone makes a noise
   * (lib/game/breakable.ts, `isBog`). */
  bog: boolean
  /** …and whether it has no BODY (lib/game/bodiless.ts): the flowers and the
   * grass, which no blast and no round meets. */
  bodiless: boolean
  /** …and whether a BLADE can strike it at all: the dummies' kinds alone
   * (lib/game/breakable.ts, `bladeStrikes`; lib/game/strikes.ts). */
  bladed: boolean
  /**
   * Its collider as a blast's sweep meets it (lib/game/blastCatch.ts): its
   * record's box, turned as it stands (0x4A6245,
   * `objects/pog-format.md`). A TILTED piece — a ramp, a step, a roof — is the
   * record's whole box here, where the exe's is a thin plank turned inside it
   * (0x4AAB4A): #393. Null for a piece no blast meets, the boots (`bootsTarget`).
   * While a piece is knocked loose this, and where it stands, follow its body
   * (lib/game/wokenPieces.ts).
   */
  box: Oriented | null
  /** The model of a piece the BATTLE built rather than the map — a dead pig's
   * boots (`bootsTarget`) — which keeps the box its kind is built with
   * (lib/game/breakableBox.ts); absent for a map's record. */
  built?: string
  /** …and how it is turned, `Obstacle.turn`'s way; absent for a map's record, whose own
   * says it. */
  turn?: number
}

/** The boots' model name, row 29 of the name table (`damage/remains.md`,
 * model 0x1D at 0x468634). */
export const BOOTS_MODEL = 'BOOTS'

/**
 * **A dead pig's BOOTS, as the prop they are**: the death dispatcher builds
 * them with the breakable class's own constructor, 0x48D000(0x1D, …) at
 * 0x468634, so they are an ordinary piece of scenery on the breakable list,
 * with the health of their row of the table at 0x4D6D18, 200 points
 * (0x4D6D1C; `damage/remains.md` § Kind 0 only). `id` is the next one the
 * battle makes (lib/game/scenery.ts, `claimId`); `at` their body's point, the
 * box's centre (lib/game/corpses.ts, `bootsAt`), and `turn` the way they lie, the
 * pig's own (the constructor's angle, `(−0x400 − heading) & 0xFFF`).
 *
 * The constructor leaves them at rest like every breakable (`[obj+0x89]` = 1
 * at 0x48D09B, "the boots" named; `objects/breakable-wake.md` § Its writers),
 * and their kind 1 is not one the constructor gives `[obj+0xB2]` = 0, so they
 * get the heal-back once (0x48D260..0x48D2B9, 0x48DBAE..0x48DBF8; § The
 * heal-back names "the boots"). They are never fixed: that bit is a map
 * record's field 13, and the boots have no record.
 *
 * No blast meets them: their arm of the constructor, 0 alone, sets bit 1 of
 * `[body+0x44]`, which hides a body from a blast's sweep, its candidates and its
 * hits alike, and from nothing else (0x48D2FE, `objects/breakable-box.md`;
 * 0x406A44, 0x40A11B, `movement/pairing.md` § The bits a body carries).
 */
export function bootsTarget(id: Target['id'], at: Point, turn: number): Target {
  const health = breakableHealth(BOOTS_MODEL)
  if (health === null) throw new Error('the breakable table has no BOOTS row')
  return {
    id,
    x: at.x,
    y: at.y,
    z: at.z,
    health,
    fixed: false,
    atRest: true,
    healBack: healBackOf(BOOTS_MODEL, health),
    structure: isStructure(BOOTS_MODEL),
    metal: isMetal(BOOTS_MODEL),
    bog: isBog(BOOTS_MODEL),
    bodiless: isBodiless(BOOTS_MODEL),
    bladed: bladeStrikes(BOOTS_MODEL),
    box: null,
    built: BOOTS_MODEL,
    turn
  }
}

/**
 * Everything a map stands on its ground that can be knocked down.
 *
 * Matched by MODEL NAME through the exe's own table, which is how a record is
 * paired to its geometry anyway (lib/game/breakable.ts). CAMP's eleven dummies
 * come out of it at one point each; so do its 85 firs at eighty, and the eighteen
 * wall, floor and roof pieces its house is built out of at sixty — which is what
 * makes a charge next to a house do something at last.
 */
export function targetsOf(objects: MapObject[]): Target[] {
  const out: Target[] = []
  for (const object of objects) {
    const fromTable = breakableHealth(object.name)
    if (fromTable === null) continue
    // The constructor puts the table's health in both `[obj+0x4C]` and the
    // maximum `[obj+0xA8]`, and field 12 overrides both (0x4A619C, 0x4A619F).
    const health = ownHealth(object) ?? fromTable
    out.push({
      id: object.id,
      x: object.x,
      y: -object.y * HEIGHT_SCALE,
      z: object.z,
      health,
      fixed: isFixed(object),
      atRest: true,
      healBack: healBackOf(object.name, health),
      structure: isStructure(object.name),
      metal: isMetal(object.name),
      bog: isBog(object.name),
      bodiless: isBodiless(object.name),
      bladed: bladeStrikes(object.name),
      box: orientedOf(boxOf(object))
    })
  }
  return out
}

/**
 * **A RECORD'S OWN HEALTH, which beats the table** — field 12, and it is read.
 *
 * Play: "у дома кажется сильно много хп — по крайней мере в игре с 1-го взрыва
 * дверь ломается." Right, and the door says so itself: CAMP's record 46 is the
 * `STW04_D2` door piece and its field 12 is **50**, exactly TNT's fifty points at
 * the core, where the wall pieces around it leave the field at 255 and take the
 * table's sixty. One charge takes the door and not the wall.
 *
 * The exe reads it in the loader's common tail (0x4a6179): not 0xFF and it writes
 * `field12 << 7` — the same 128ths — into `[+0x4c]`, and for the breakable class
 * into `[+0xa8]`, the maximum, as well. 0xFF means "use the table", and 5479 of
 * the 6322 shipped records say exactly that.
 */
export const ownHealth = (object: MapObject): number | null => {
  const stored = object.fields[12]
  return stored === 0xff || stored <= 0 ? null : stored
}

/**
 * Whether a swing sampled at `blade` catches this dummy — the same box and
 * the same 67.5° cone a pig is caught by, because the exe runs the identical
 * test on it (0x4762e0 against 0x475c45, instruction for instruction).
 */
export function reached(
  blade: Point[],
  attacker: { x: number; z: number; heading: number },
  target: Target
): boolean {
  return caught(strikeGap(blade, attacker, target))
}

// **Which of them is actually THERE is the script's** — `lib/game/script.ts`,
// and the battle asks it before a swing may catch one, the same way the exe's
// strike tests the placed flag `[obj+0x30]` (0x476319). Every dummy CAMP
// carries but the first is field-14 = 23, which means the loader takes it off
// the map and something else has to put it back. The list here is still all of
// them: a target that has not arrived yet is one that is going to.
