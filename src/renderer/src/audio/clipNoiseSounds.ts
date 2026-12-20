// WHICH FILE each of the clips' own noises is (lib/game/clipNoises.ts): the
// engine says the bank's index, the number the exe passes `Sound::Play`, and
// this names the entry of `Audio/sfxday.srl` at it — the bank is a numbered
// list (`e2e/002/audio.spec.ts` holds every name here to its number).
//
// `[exe]` `anim/clip-event-sounds.md` § The arms, the index each arm pushes.

import { ClipNoise } from '../../../lib/game/clipNoises'
import type { Cue } from './battle'
import { Place } from './ears'

/** The bank's name at each index the arms play. */
export const CLIP_NOISE_SOUNDS: Readonly<Record<ClipNoise, string>> = {
  [ClipNoise.Sand]: 'FT_SAND',
  [ClipNoise.Thud]: 'I_PICKUP',
  [ClipNoise.Flame]: 'L_FLAME',
  [ClipNoise.Breath]: 'P_BREAT1',
  [ClipNoise.Brrr]: 'P_BRRR',
  [ClipNoise.Brush]: 'P_BRUSH',
  [ClipNoise.Clap]: 'P_CLAP',
  [ClipNoise.Cower1]: 'P_COWER1',
  [ClipNoise.Cower2]: 'P_COWER2',
  [ClipNoise.Cower3]: 'P_COWER3',
  [ClipNoise.Flap]: 'P_FLAP1',
  [ClipNoise.Hand]: 'P_HAND1',
  [ClipNoise.Itch]: 'P_ITCH',
  [ClipNoise.Moan]: 'P_MOAN',
  [ClipNoise.Mutter]: 'P_MUTTER',
  [ClipNoise.Pant]: 'P_PANT',
  [ClipNoise.Sniff]: 'P_SNIFF',
  [ClipNoise.Snort1]: 'P_SNORT1',
  [ClipNoise.Snort2]: 'P_SNORT2',
  [ClipNoise.WhooHoo]: 'P_WHOHO',
  [ClipNoise.Whoopee]: 'P_WHOOPE'
}

/**
 * The cue a clip noise plays: its file at the arm's own volume and pitch, at
 * the point, once, on the ring — every arm calls `Sound::Play(index, volume,
 * pitch, 0, 0, 0, 0, 0, point)` (`anim/clip-event-sounds.md` § How an arm
 * places its sound, `anim/sound-placement.md`).
 */
export const clipNoiseCue = (noise: ClipNoise, volume: number, pitch: number): Cue => ({
  sound: CLIP_NOISE_SOUNDS[noise],
  volume,
  pitch,
  place: Place.Point
})
