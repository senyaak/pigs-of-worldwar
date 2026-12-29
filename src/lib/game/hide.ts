// HIDE — skill 55, the espionage careers' disguise, read end to end
// (`weapons/espionage.md` in the disasm repo, 2026-08-27).
//
// The pig does not fade: it BECOMES A BUSH. `Pig::SetHidden` (0x47D080)
// stops the pig being submitted to the renderer at all — no model, no name
// plate, no scanner blip — and stands a DECOY scenery object where it was:
// the nearest disguisable prop within 0x2000 (8192) units, out of a fixed
// list of model names (filter 0x47D450), **CRATE4 when nothing is near**.
// The flag `[pig+0x3B2]` is what `Team::BuildTargetList` (0x44A7D0) skips —
// a hidden pig cannot be targeted — and a melee strike on one diverts whole
// to a KNOCK ON WOOD, no damage (lib/game/strikes.ts).
//
// The flag's writers are enumerated in the read, and its life is short:
// - it drops BY ITSELF in the pig's own next turn, when its card is over — the
//   same per-turn pass that ticks the poison (0x470425 in 0x4703A0). The
//   duration is ONE ROUND, and using it ENDS the turn (record +0x1C/+0x1D);
// - any damage reveals (TakeDamage's tail), a blast reveals, any
//   knockdown/fling reveals (0x470C80), death reveals;
// - MADNESS gas's touch knocks it off (0x477A3B) — an arm no hidden pig
//   reaches, its body being out of the sweep (lib/game/gas.ts);
// - the exe's AI espionage pigs START the battle hidden (the Map::Load tail
//   sweep, 0x47D790) — mirrored at engine build.
//
// The decoy is REAL COVER — the manual's "extra protection", read to the
// numbers (`weapons/hidden-pig-hit.md`, 2026-12-05): every disguise holds 20
// points, crate, bush or tree, because `SetHidden` overwrites the model's
// table health with 0xA00 (0x47D3CE..0x47D3D4). The hidden pig's body is out
// of the physics (0x47D3B6), so nothing meets the PIG: a round, a dart, a
// flame or a fire-rain droplet meets the decoy (0x43832D → 0x48D990), and a
// BLAST's sweep finds the decoy and never the pig (the candidates skip the
// bit, 0x406A3F; the decoy's own effect arm runs the falloff onto itself,
// 0x48EB2E). `absorb` below is the decoy's `TakeDamage` 0x48D990, read to its
// two returns; lib/game/bullets.ts, blast.ts and droplet.ts are its callers.
// A blade knocks on wood for nothing (lib/game/strikes.ts). A breakable on
// the object list, it is also one of what 34 HOMING MISSILE's target snaps
// onto (lib/game/snapObjects.ts).
//
// The disguise lands at the END of the gesture clip (81), the exe's own
// shape: both espionage skills resolve through the end-of-sequence path
// 0x473600, the clip carrying no event-65 keyframe. It hid AT THE PRESS for
// a while (`[deliberate]`, since revoked in play: "свин тоже анимацию
// делает … а потом только прячется"). The clip's SOUND is decoded now
// (2026-08-28, the DLL's keyframe table + the exe's event switch,
// anim/audio-events.md): two keyframes — phase 1078 event 25, the winded
// pant, gated on the fatigue counter `[pig+0x1B8]` being over 201
// (lib/game/panting.ts), so a fresh pig is silent there;
// and phase 2310 event 43, a COIN-FLIP FART (P_FART1-3, half the plays
// silent) and its green puff (lib/game/fart.ts), the gag the gesture is. The
// GAS touches nobody hidden: not the pig, out of the physics, and not the
// decoy, whose effect arm leaves the status gases out (0x48EB18;
// lib/game/gas.ts).
//
// Pure, like the rest of lib/game.

import { amountOf, spend } from './inventory'
import { SKILL } from './skills'
import { weaponOf } from './weapons'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { MapObject } from '../formats/pog'
import type { Emit, PigId } from './events'
import { strain } from './fart'
import type { StrainParts } from './fart'
import type { Pig } from './game'
import { originY } from './body'
import { hurtPig } from './health'
import { pickupModelOf } from './pickupModel'
import { pigMiddle } from './pigBox'
import { restingPlaceOf } from './scenery'
import type { Point } from './pose'

/**
 * The models a pig may pass for — the filter 0x47D450's own list, BY NAME
 * (the exe checks model ids 42, 104-106, 109-115; these are their names in
 * the shipped archives, the same convention every name table in this engine
 * uses, lib/game/endOfGame.ts).
 */
export const DISGUISE_MODELS = new Set([
  'CRATE4',
  'BUSH1',
  'BUSH2',
  'BUSH3',
  'TREEB',
  'TREEG',
  'TREEP',
  'TREEPA',
  'TREEW',
  'CACTUS',
  'CACT2'
])

/** How far the disguise scout looks — 0x2000, sixteen tiles. */
export const DECOY_REACH = 8192

/** …and what a pig passes for when nothing is near: the exe's own fallback. */
export const DECOY_FALLBACK = 'CRATE4'

/**
 * What every disguise can TAKE before it breaks: 20 points, whatever the
 * model. The constructor puts the model's own table health in `[decoy+0x4C]`
 * and `SetHidden` overwrites it with 0xA00 (0x47D3CE..0x47D3D4,
 * `weapons/hidden-pig-hit.md` § Its health is 20 points).
 */
export const DECOY_HEALTH = 20

/** The one disguise that heals back: `[obj+0xB2]` is 1 for CRATE4 alone
 * among the disguises (0x48D2B0; the bushes and trees get 0 at 0x48D2B9). */
export const HEALS_BACK = 'CRATE4'

/** …and the crate's own table health, which the constructor keeps in
 * `[decoy+0xA8]` (0x48D095): 0x1400 at 0x4D6D50, 40 points. The heal-back is
 * a quarter of it, granted while the decoy is under two thirds of it
 * (0x48DBAE..0x48DBF8). */
export const CRATE_TABLE_HEALTH = 40

/** How a decoy that wears out goes: effect 6, the small puff, when the pig
 * took a left-over (the unhide arm marks `[decoy+0xB3]`, 0x47D3F4..0x47D408),
 * and effect 0x3E, the grey smoke, when it did not — the break handler's two
 * arms (0x48D8D3, 0x48D909; `weapons/hidden-pig-hit.md` § The break). */
export enum DecoyGoes {
  Puff = 6,
  Smoke = 0x3e
}

/**
 * The nearest disguisable prop's model name, or the crate, for a pig whose centre
 * is at `at`: the crate with no prop in reach, or with a pickup nearer than the
 * nearest one (0x47D19E..0x47D231). The pickup may be any, one still waiting out of
 * sight included, which is measured from where it waits (`Scenery.listed`). Height
 * counts as the plan does (0x44E850).
 */
export function nearestDisguise(objects: readonly MapObject[], pickups: readonly Point[], at: Point): string {
  const away = (one: Point): number => Math.hypot(one.x - at.x, one.y - at.y, one.z - at.z)
  let name = DECOY_FALLBACK
  let nearest = DECOY_REACH
  for (const object of objects) {
    const model = object.name.toUpperCase()
    // A pickup is walked with the pickups.
    if (!DISGUISE_MODELS.has(model) || pickupModelOf(model) !== null) continue
    const off = away(restingPlaceOf(object))
    if (off >= nearest) continue
    nearest = off
    name = model
  }
  return pickups.some((one) => away(one) < nearest) ? DECOY_FALLBACK : name
}

/** One standing disguise — what the renderer draws instead of the pig.
 * `y` is the pig's SOLES; the art lifts by the model's own extent, the way
 * the boots do (three/decoyArt.ts). */
export interface Decoy {
  /** Its place in the order the battle made things: `SetHidden` builds the
   * decoy at the disguise (0x47D254..0x47D2F6) and the base constructor
   * appends it to the object list (`objects/load-order.md`), after every
   * record of the map and every object made before it — the order 34's snap
   * breaks a tie by (lib/game/snapObjects.ts). */
  id: MapObject['id']
  pig: PigId
  model: string
  x: number
  y: number
  z: number
  yaw: number
  /** What it has left to take, in points (DECOY_HEALTH when it stands up). */
  health: number
  /** Whether the crate's heal-back is still owed: `[obj+0xB2]` set (CRATE4
   * alone, HEALS_BACK) and `[obj+0x89]` not yet cleared — 1 from the
   * constructor (0x48D09B), 0 once the heal-back is granted (0x48DBE1). */
  healBack: boolean
}

export interface Hides {
  /** The use: the charge goes, the gesture clip (81) starts, and the
   * disguise lands at its END. False mid-gesture. A pig still in the disguise
   * it started the battle in, on the battle's first turn, goes through it all
   * the same and keeps the one it has: `Pig::SetHidden(1)` does nothing to a
   * hidden pig (0x47D0C3).
   * The turn's end is the caller's — the record says the use spends it
   * (lib/game/spend.ts). */
  begin(pig: Pig): boolean
  /** Take the disguise NOW, no gesture — the Map::Load tail sweep's own
   * instant path (0x47D790): the enemy's spies start the battle hidden and
   * nobody is watching them do it. */
  concealNow(pig: Pig): boolean
  /** Whether the gesture clip is still holding the pig. */
  running(): boolean
  /** One frame; `actor` is the pig taking cover. */
  update(delta: number, actor: Pig): void
  /** A turn ending or a warp mid-gesture: the disguise lands now — the
   * charge went at the use and the beat must not eat it. */
  reset(actor: Pig): void
  /** Shed it — damage, a fling, death, or the wearer's own next turn.
   * Idempotent; quiet when the pig was not hiding. */
  reveal(pig: PigId): void
  /** The per-turn pass has reached this pig (lib/game/battle/turnPass.ts, which
   * says when), and drops the disguise unconditionally (0x470425). */
  turnStarted(pig: Pig): void
  /**
   * A hit of `amount` points on a hidden pig's DECOY — the decoy's own
   * `TakeDamage` 0x48D990 (`weapons/hidden-pig-hit.md` § The decoy's side).
   * The caller has stopped there: nothing of the hit reaches the pig but
   * what this hands on. An amount of 0 does nothing (0x48D9A9). The decoy
   * loses the hit and floats its number; left at a point or more it stands,
   * and a crate standing for the first time gets 10 points back. Under a
   * point it breaks: the left-over, cut to whole points, is the pig's as
   * plain damage — no knock, no freeze, no squeal (0x48DB4E) — and the pig
   * is revealed, the decoy going in a puff after a left-over and in grey
   * smoke without one. `by` is credited with a kill the left-over makes.
   * Nothing for a pig that is not hiding.
   */
  absorb(pig: Pig, amount: number, by: PigId | undefined): void
  /** Every disguise standing — what the snapshot carries. */
  decoys(): readonly Decoy[]
  clear(): void
}

export interface HideWorld extends StrainParts {
  pigs: () => Pig[]
  /** The map's own records — where the disguise scout looks. */
  objects: MapObject[]
  /** …and the centre of every pickup there is (`Scenery.listed`). */
  pickups: () => readonly Point[]
  /** What times the gesture clip — empty in a bare spec's world, where the
   * disguise then lands at the use. */
  clips: ClipTiming[]
  /** The id the next object the battle makes takes, past every record's
   * (lib/game/scenery.ts `claimId`) — what a new decoy is numbered by. */
  claimId: () => MapObject['id']
  /** The training ground, where a PIG cannot be killed (lib/game/health.ts) —
   * a decoy's left-over included. */
  training: boolean
}

/** Where in clip 81 the STRAIN lands — the clip's own second keyframe:
 * phase 2310, event id 43, a coin-flip fart (anim/audio-events.md, read
 * 2026-08-28 out of the DLL's keyframe table). */
export const STRAIN_PHASE = 2310

/** …against the phase scale every clip event is authored in. */
const CLIP_PHASE_UNITS = 4096

export function createHide(world: HideWorld, emit: Emit): Hides {
  const standing = new Map<number, Decoy>()
  /** Seconds left of the gesture clip. */
  let playing = 0
  /** Who owes a disguise — the pig, held from the use to the clip's end. */
  let owing: Pig | null = null
  /** Seconds until the clip's strain keyframe — 0 once fired or none due. */
  let strainIn = 0

  /** Shed it; `goes` is how a decoy that wore out leaves (DecoyGoes), and
   * absent for every other reveal. */
  const reveal = (pig: PigId, goes?: DecoyGoes): void => {
    const decoy = standing.get(pig)
    if (decoy === undefined) return
    standing.delete(pig)
    const one = world.pigs().find((each) => each.id === pig)
    if (one) one.hidden = false
    emit(
      goes === undefined
        ? { kind: 'revealed', pig }
        : { kind: 'revealed', pig, broke: { at: { x: decoy.x, y: decoy.y, z: decoy.z }, goes } }
    )
  }

  /** The disguise itself — the pig vanishes and the prop stands up. */
  const conceal = (pig: Pig): void => {
    if (pig.hidden) return
    pig.hidden = true
    const model = nearestDisguise(world.objects, world.pickups(), pigMiddle(pig.position))
    standing.set(pig.id, {
      id: world.claimId(),
      pig: pig.id,
      model,
      x: pig.position.x,
      y: pig.position.y,
      z: pig.position.z,
      yaw: pig.heading,
      health: DECOY_HEALTH,
      healBack: model === HEALS_BACK
    })
    emit({ kind: 'hid', pig: pig.id })
  }

  return {
    begin(pig) {
      if (playing > 0) return false
      // The generic charge — moot for the Scout's unlimited slot, honest for
      // anyone who found one in a crate.
      spend(pig.carrying, SKILL.HIDE)
      const clip = weaponOf(SKILL.HIDE).attackClip
      emit({ kind: 'clip', pig: pig.id, index: clip, once: true })
      playing = clipSeconds(world.clips[clip])
      // The strain rides the clip to its own keyframe, the way the
      // pickpocket's whistle does.
      strainIn = (playing * STRAIN_PHASE) / CLIP_PHASE_UNITS
      owing = pig
      // A bare spec's world has no clips to time: the disguise lands now.
      if (playing <= 0) {
        owing = null
        conceal(pig)
      }
      return true
    },
    concealNow(pig) {
      if (pig.hidden) return false
      spend(pig.carrying, SKILL.HIDE)
      conceal(pig)
      return true
    },
    running: () => playing > 0,
    update(delta, actor) {
      if (playing <= 0) return
      if (strainIn > 0) {
        strainIn -= delta
        if (strainIn <= 0) {
          strainIn = 0
          strain(world, actor, emit)
        }
      }
      playing -= delta
      if (playing > 0) return
      playing = 0
      owing = null
      conceal(actor)
    },
    reset(actor) {
      if (owing !== null) conceal(owing ?? actor)
      owing = null
      playing = 0
      strainIn = 0
    },
    reveal,
    absorb(pig, amount, by) {
      const decoy = standing.get(pig.id)
      if (decoy === undefined) return
      // The medic dart's row is 0, and an amount of 0 returns before
      // anything is touched (0x48D9A9).
      if (amount === 0) return
      decoy.health -= amount
      // The WHOLE hit's number floats off the cover, cut to points, when it
      // is a point or more (0x48DA6D..0x48DAFB, `amount >> 7`) —
      // `structure` so it prints without naming a pig nothing can see.
      if (amount >= 1) {
        emit({ kind: 'damaged', at: { x: decoy.x, y: decoy.y, z: decoy.z }, amount: Math.trunc(amount), structure: true })
      }
      // A point or more left: it stands (0x48DB20), and a crate disguise
      // gets a quarter of its table health back, once (0x48DBAE..0x48DBF8).
      if (decoy.health >= 1) {
        if (decoy.healBack && decoy.health < (CRATE_TABLE_HEALTH * 2) / 3) {
          decoy.healBack = false
          decoy.health += CRATE_TABLE_HEALTH / 4
        }
        return
      }
      // Under a point it breaks. What the hit had left over, cut to whole
      // points toward zero (0x48DB36..0x48DB43), goes to the pig as plain
      // `TakeDamage(rest, 0)` (0x48DB4E), and the unhide marks the decoy for
      // the puff; nothing left over skips both (0x48DB48), and the break
      // handler's own unhide leaves the grey smoke.
      const rest = Math.trunc(-decoy.health)
      if (rest <= 0) {
        reveal(pig.id, DecoyGoes.Smoke)
        return
      }
      // Revealed ahead of the damage, where the exe reveals right after it
      // (0x48DB58), so that the bus's reveal on any damage finds the decoy
      // already gone and does not take its puff.
      reveal(pig.id, DecoyGoes.Puff)
      const outcome = hurtPig(pig, rest, world.training, emit)
      // `Pig::TakeDamage` alone: the number, the health, the tallies, death
      // under a point (0x467AC0). It calls no sound — what is heard is the
      // round's, or the blast's — so the event carries `ownSound` to keep the
      // pain squeal off; no `hit`, no knock, no freeze, no smoke.
      emit({
        kind: 'damaged',
        at: { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z },
        amount: rest,
        pig: pig.id,
        blow: true,
        ownSound: true
      })
      if (outcome === 'gibbed') emit({ kind: 'killed', pig: pig.id, by, gibbed: true })
    },
    turnStarted(pig) {
      if (pig.hidden) reveal(pig.id)
    },
    decoys: () => [...standing.values()],
    clear() {
      for (const decoy of standing.values()) {
        const one = world.pigs().find((each) => each.id === decoy.pig)
        if (one) one.hidden = false
      }
      standing.clear()
    }
  }
}

/** Whether this pig would start the battle hidden — the exe's Map::Load tail
 * sweep (0x47D790): a MACHINE side's pig holding HIDE, unless its marker puts
 * it INSIDE something (`startsInside`, lib/game/startInside.ts): the sweep skips
 * a pig whose `[+0x3C0]` is set (0x47D7AB), and it runs before the boarding, so
 * a marked pig is never disguised whether or not it finds a mount
 * (`objects/getting-inside.md` § Who reads `[pig+0x3C0]`). Asked by the engine
 * at build, once per pig. */
export const startsHidden = (pig: Pig, machineSide: boolean, startsInside: boolean): boolean =>
  machineSide && !startsInside && amountOf(pig.carrying, SKILL.HIDE) !== 0
