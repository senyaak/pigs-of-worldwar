// THE EARS: `Sound::Play` as the battle calls it. A cue says what is played
// and how it stands in the world, and whoever plays it says where; what comes
// out is a volume and a pan on a channel — `anim/audio-events.md` § Where the
// sound is, `anim/sound-placement.md` for every call site.
//
// In the exe's own order: the speech duck (0x43AB2D), the distance
// (0x43ADA5), the bearing (0x43AE51), then the knobs and the curve, which are
// the bank's (audio/bank.ts). A sound that RIDES its object is placed again on
// every battle step, the object and the camera as they then stand (0x43CBB0);
// every other keeps for life what it was given when it started.
//
// Everything the battle plays comes through `play` here. The pigs' own LINES
// do not: they are files of their own on the speech bus (audio/pigVoice.ts).

import { battleSteps } from './battleSteps'
import { SILENT } from './bank'
import type { Bank } from './bank'
import { Pool } from './channels'
import { asideOf, ducked, falloff, placedAt } from './placing'
import type { Aside } from './placing'
import type { Voice } from './voice'
import type { Point } from '../../../lib/game/pose'
import type { PigId } from '../../../lib/game/events'
import { ThingKind } from '../contracts/sound'
import type { HeardSound, SoundWorld, Thing } from '../contracts/sound'

/** How a sound stands in the world, and so which channels are its own. The
 * call site says it by its arguments 4..8 (0x43AA0C..0x43AA59). */
export enum Place {
  /** At a point, once, on the 2D ring: what nearly every call asks for. */
  Point,
  /** At a point, once, on a positional channel: the bangs and the reports
   * (argument 6 is 2). */
  World,
  /** On the thing that makes it, going where it goes (argument 7). */
  Riding,
  /** …and on one of the four channels kept for what is started once and goes
   * on (argument 5 is −1). */
  RidingKept,
  /** Nowhere: its own pan and its own volume, whatever the camera does — the
   * panned entry, 0x43A780 — on the ring. */
  Flat,
  /** …on a positional channel (its argument 8 is 2). */
  FlatWorld,
  /** …and on one of the four kept ones. */
  FlatKept
}

const POOL: Readonly<Record<Place, Pool>> = {
  [Place.Point]: Pool.Ring,
  [Place.World]: Pool.World,
  [Place.Riding]: Pool.World,
  [Place.RidingKept]: Pool.Kept,
  [Place.Flat]: Pool.Ring,
  [Place.FlatWorld]: Pool.World,
  [Place.FlatKept]: Pool.Kept
}

const rides = (place: Place): boolean => place === Place.Riding || place === Place.RidingKept
const flat = (place: Place): boolean =>
  place === Place.Flat || place === Place.FlatWorld || place === Place.FlatKept
/** On one of the positional channels 0..11, which the pause mutes rather than
 * cuts (0x43A61F). */
const positional = (place: Place): boolean => POOL[place] !== Pool.Ring

/** The two sounds that shake the camera, 12 and 13 of the bank. */
const BANGS: ReadonlySet<Ask['sound']> = new Set(['E_1', 'E_1000P'])

/** One sound asked for, every roll already made, on the exe's scales. */
export interface Ask {
  sound: string
  volume: number
  pitch: number
  place: Place
  /** The exe's priority byte: what it takes to be put off the ring. 0 where
   * the call site passes none. */
  priority?: number
  /** Between the speakers, for a FLAT one alone. */
  pan?: number
  /** Round and round until it is stopped. */
  loop?: boolean
}

/** Where a sound comes from: a thing on the field, a point, or so far and so
 * much to one side of the camera. A FLAT one comes from nowhere. */
export type From = Thing | Point | Aside | null

/** A sound as it plays. */
export interface Sounding {
  /** Its volume and pitch now, ducked and placed as if it began (0x43C460,
   * 0x43C4E0). */
  tune(volume: number, pitch: number): void
  stop(): void
  done(): boolean
}

const NOT_SOUNDING: Sounding = { tune: () => {}, stop: () => {}, done: () => true }

export interface Ears {
  play(ask: Ask, from: From): Sounding
  /** The acting pig, as it is now. */
  acting(): Thing
  /** Whether this thing's handle is taken (`[obj+0x20]` not −1): a sound that
   * rides it takes it as it starts (0x43AD01), and the end of ANY that does
   * frees it, whichever of them took it last (0x43C912..0x43C919). */
  ridden(thing: Thing): boolean
  /** The battle has got to this step of the engine's: everything that rides is
   * placed anew, once a battle step. */
  update(engineSteps: number): void
  /** Whose ears they are: the scene, once it stands. */
  attend(world: SoundWorld): void
  /** Cut everything: the battle is put away (0x43C430 at 0x47E466). */
  silence(): void
  /**
   * The pause opens (0x43A5F0 at 0x491FB0). Every sound on a positional
   * channel, 0..11, is muted and plays on unheard, a loop looping and a
   * one-shot running to its end; every sound on the ring, 12..23, is cut for
   * good (0x43A61F..0x43A655). While muted, a positional sound set again keeps
   * its silence and the volume it had (0x43C4B9..0x43C4C5).
   */
  mute(): void
  /**
   * The pause closes (0x43A6D0 at 0x491F0F, 0x492166): every positional sound
   * still playing gets back the volume it kept (0x43A6F8..0x43A70E). One that
   * rides its thing is placed with it from the next battle step on (0x43CBB0);
   * one that rides nothing is set to that volume at once and keeps it to its
   * end — its volume before the fall-off, so a bang at a point comes back
   * louder than it was (0x43C9C0 sets a channel with no object at once,
   * 0x43C9E3..0x43CA04, and Sound::Play kept the volume before the fall-off,
   * 0x43AEB5; an exe defect, docs/facts/exe-fixes.md).
   */
  unmute(): void
  /** Every sound asked for, in order, as it was last placed. */
  heard(): HeardSound[]
}

/** One sound this has started, and what it takes to place it again. */
interface Playing {
  voice: Voice
  ask: Ask
  from: From
  /** Its volume after the duck, which is what is kept (`[ch+0x1A]`): placing
   * it again does not duck it again. */
  volume: number
  /** What the pause's mute saved of `volume` (`[mgr+0x104 + 2i]`). */
  saved: number
  entry: HeardSound
}

const isThing = (from: Thing | Point | Aside): from is Thing => 'kind' in from
const isAside = (from: Point | Aside): from is Aside => 'bearing' in from
const sameThing = (a: Thing, b: Thing): boolean => a.kind === b.kind && a.id === b.id

export function createEars(
  bank: () => Bank,
  parts: {
    /** Whether a speech line is up — a pig's, the sergeant's, the
     * instructor's (0x43BB10). */
    speaking: () => boolean
  }
): Ears {
  let world: SoundWorld | null = null
  let playing: Playing[] = []
  /** The things whose handle is taken (`ridden`). */
  let held: Thing[] = []
  const heard: HeardSound[] = []
  let step = 0
  /** The pause's mute is on (`[mgr+0x2C]`, 0x43A6BC). */
  let muted = false

  /** Where it is by the camera's compass, or null when nothing can say. */
  const aside = (from: From): Aside | null => {
    if (from === null) return null
    if (!isThing(from) && isAside(from)) return from
    if (world === null) return null
    const at = isThing(from) ? world.where(from) : from
    return at === null ? null : asideOf(at, world.listener())
  }

  const place = (one: Playing, at: Aside): void => {
    const { volume, pan } = placedAt(one.volume, at)
    one.entry.volume = volume
    one.entry.pan = pan
    one.voice.tune({ gain: volume / 100, pan })
  }

  const free = (thing: Thing): void => {
    held = held.filter((other) => !sameThing(other, thing))
  }

  /** Let go of everything that has run out or been cut (0x43C3F0), each
   * freeing the handle of what it rode. */
  const sweep = (): void => {
    for (const { voice, ask, from } of playing) {
      if (voice.done() && rides(ask.place) && from !== null && isThing(from)) free(from)
    }
    playing = playing.filter((one) => !one.voice.done())
  }

  return {
    play(ask, from) {
      const through = bank()
      if (through === SILENT) return NOT_SOUNDING
      const kept = ducked(ask.volume, parts.speaking())
      let volume = kept
      let pan = ask.pan ?? 0
      const at = flat(ask.place) ? null : aside(from)
      if (!flat(ask.place)) {
        if (at === null) {
          console.warn(`${ask.sound} was played from nowhere and is not heard`)
          return NOT_SOUNDING
        }
        const placed = placedAt(kept, at)
        volume = placed.volume
        pan = placed.pan
      }
      const voice = through.play(ask.sound, {
        gain: volume / 100,
        rate: ask.pitch / 100,
        pan,
        pool: POOL[ask.place],
        ...(ask.priority === undefined ? {} : { priority: ask.priority }),
        ...(ask.loop === undefined ? {} : { loop: ask.loop })
      })
      const entry: HeardSound = {
        sound: ask.sound,
        asked: ask.volume,
        volume,
        pitch: ask.pitch,
        pan,
        channel: voice.channel,
        riding: rides(ask.place)
      }
      heard.push(entry)
      const one: Playing = { voice, ask, from, volume: kept, saved: kept, entry }
      sweep()
      // One with no channel is dropped before it touches anything (0x43AAF5).
      if (voice.channel !== null) {
        playing.push(one)
        if (rides(ask.place) && from !== null && isThing(from)) {
          free(from)
          held.push(from)
        }
        // …and one of the two bangs shakes the camera by half the falloff there,
        // at least 1: how loud it was asked for, and how far off it is, past the
        // falloff's own end too, make no difference (0x43ADDD..0x43AE06).
        if (at !== null && world !== null && BANGS.has(ask.sound)) {
          world.shake(Math.max(1, Math.trunc(falloff(at.distance) / 2)))
        }
      }
      return {
        tune(to, pitch) {
          // The pitch is set on every channel (0x43C4E0); the volume is not on
          // a muted one (0x43C4B9..0x43C4C5).
          if (muted && positional(ask.place)) {
            entry.pitch = pitch
            voice.tune({ rate: pitch / 100 })
            return
          }
          one.volume = ducked(to, parts.speaking())
          entry.asked = to
          entry.pitch = pitch
          if (flat(ask.place)) {
            entry.volume = one.volume
            voice.tune({ gain: one.volume / 100, rate: pitch / 100 })
            return
          }
          voice.tune({ rate: pitch / 100 })
          const at = aside(from)
          if (at !== null) place(one, at)
        },
        stop: voice.stop,
        done: voice.done
      }
    },
    acting() {
      if (world === null) throw new Error('a sound of the acting pig, with no battle standing')
      return { kind: ThingKind.Pig, id: world.acting() }
    },
    ridden(thing) {
      sweep()
      return held.some((other) => sameThing(other, thing))
    },
    update(engineSteps) {
      const to = battleSteps(engineSteps)
      if (to === step) return
      step = to
      sweep()
      for (const one of playing) {
        if (!rides(one.ask.place)) continue
        // A thing that has left the field leaves its sound where it last was.
        const at = aside(one.from)
        if (at !== null) place(one, at)
      }
    },
    attend(now) {
      world = now
    },
    silence() {
      for (const one of playing) one.voice.stop()
      playing = []
      held = []
    },
    mute() {
      muted = true
      for (const one of playing) {
        if (one.voice.done()) continue
        if (!positional(one.ask.place)) {
          // 0x43C8E0 lets the ring's buffer go (0x43A646..0x43A655).
          one.voice.stop()
          continue
        }
        // 0x43C9C0(0): the volume kept is 0, and so is what is heard
        // (0x43A61F..0x43A63C).
        one.saved = one.volume
        one.volume = 0
        one.entry.volume = 0
        one.voice.tune({ gain: 0 })
      }
      sweep()
    },
    unmute() {
      muted = false
      sweep()
      for (const one of playing) {
        if (!positional(one.ask.place)) continue
        one.volume = one.saved
        // One that rides is placed with this volume at the next step.
        if (rides(one.ask.place)) continue
        one.entry.volume = one.volume
        one.voice.tune({ gain: one.volume / 100 })
      }
    },
    heard: () => heard.map((one) => ({ ...one }))
  }
}

/** A pig, as what a sound comes from. */
export const ofPig = (pig: PigId): Thing => ({ kind: ThingKind.Pig, id: pig })
