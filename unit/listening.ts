// EARS for the specs of a MOMENT: what a call site asks `Sound::Play` for —
// the file, its volume and its pitch — before the world places it
// (audio/ears.ts). Where a sound then is has its own specs, `ears.spec.ts` and
// `soundPlacing.spec.ts` — and for those and the rest that want the real ears,
// a BANK that writes down what it is told.

import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank, Play } from '../src/renderer/src/audio/bank'
import { ofPig } from '../src/renderer/src/audio/ears'
import type { Ask, Ears, From, Sounding } from '../src/renderer/src/audio/ears'
import type { Level } from '../src/renderer/src/audio/voice'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import type { BattleEvent } from '../src/lib/game/events'

const SOUNDING: Sounding = { tune: () => {}, stop: () => {}, done: () => false }

/** Ears that hand every sound asked for to `hear`, which may answer with the
 * sound it wants to be told about again. */
export const earsThat = (hear: (ask: Ask, from: From) => Sounding | void): Ears => ({
  play: (ask, from) => hear(ask, from) ?? SOUNDING,
  acting: () => ofPig(0),
  ridden: () => false,
  update: () => {},
  attend: () => {},
  silence: () => {},
  mute: () => {},
  unmute: () => {},
  heard: () => []
})

/** One sound as these specs write it down: its volume and its pitch over the
 * exe's 100. */
export interface Noted {
  name: string
  gain: number
  rate: number
}
export const noted = (ask: Ask): Noted => ({ name: ask.sound, gain: ask.volume / 100, rate: ask.pitch / 100 })

/** What the battle's listener plays of water for these events, by name: a projectile's
 * contact is FT_MUD as it skims and FT_WATER as it is put out (#1252). */
export const waterSounds = (events: readonly BattleEvent[]): string[] => {
  const names: string[] = []
  const audio = createBattleAudio(earsThat(({ sound }) => void names.push(sound)))
  for (const event of events) audio.listen(event)
  return names.filter((name) => ['I_SPLASH', 'FT_MUD', 'FT_WATER'].includes(name))
}

/** One sound a bank was asked to play. */
export interface Told {
  name: string
  /** What it was played with, and what it has been set to since. */
  first: Play
  now: Play
  tuned: Partial<Level>[]
  /** Cut. */
  stopped: boolean
  /** Run to its end, by the spec's own word. */
  ended: boolean
}

/** A bank that plays nothing and keeps everything: `channel` answers which of
 * them a sound gets, null for one that is dropped. */
export const tellingBank = (channel: (play: Play) => number | null = () => 12): { bank: Bank; told: Told[] } => {
  const told: Told[] = []
  const bank: Bank = {
    ...SILENT,
    play(name, options = {}) {
      const one: Told = { name, first: options, now: { ...options }, tuned: [], stopped: false, ended: false }
      told.push(one)
      const taken = channel(options)
      return {
        channel: taken,
        tune(to) {
          one.tuned.push(to)
          one.now = { ...one.now, ...to }
        },
        stop: () => void (one.stopped = true),
        done: () => taken === null || one.stopped || one.ended
      }
    }
  }
  return { bank, told }
}
