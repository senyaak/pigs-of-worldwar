// A FILM'S OWN SOUNDTRACK — queued as one stream, from the moment the film
// starts, and cut when it closes.
//
// The exe hands Bink DirectSound (BinkSetSoundSystem(BinkOpenDirectSound),
// 0x43EEE5) and the film plays its own track, not through the game's sound
// manager (`pigmap/films.md` § The player); BinkClose ends it (0x43F000).
// The sound runs ahead of the pictures in the file — the first frame
// carries 0.78 s of it, the frames after 1 920 pairs or none
// (docs/facts/films.md) — so each frame's samples are laid end to end
// after the ones before, on the clock of the film's start.

import { context } from './mixer'

/** Seconds of sound. */
export type Seconds = number

export class FilmSound {
  private readonly ctx = context()
  private readonly sources: AudioBufferSourceNode[] = []
  private readonly start: Seconds
  /** Sample pairs queued so far. */
  private queued = 0

  constructor(
    private readonly sampleRate: number,
    private readonly channels: number
  ) {
    this.start = this.ctx ? this.ctx.currentTime : 0
  }

  /** How much sound has been queued: what the film's frames decoded. */
  get seconds(): Seconds {
    return this.queued / this.sampleRate
  }

  /** One frame's samples, interleaved floats, after everything queued. */
  queue(samples: Float32Array): void {
    const frames = Math.floor(samples.length / this.channels)
    if (frames === 0) return
    const at = this.start + this.queued / this.sampleRate
    this.queued += frames
    const ctx = this.ctx
    // A machine with no audio device plays the film silent (audio/mixer.ts).
    if (!ctx) return
    const buffer = ctx.createBuffer(this.channels, frames, this.sampleRate)
    for (let channel = 0; channel < this.channels; channel++) {
      const out = buffer.getChannelData(channel)
      for (let i = 0; i < frames; i++) {
        // The coder does not clamp (lib/formats/bink.ts): the player does.
        out[i] = Math.max(-1, Math.min(1, samples[i * this.channels + channel]))
      }
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)
    source.onended = () => {
      const at = this.sources.indexOf(source)
      if (at >= 0) this.sources.splice(at, 1)
    }
    this.sources.push(source)
    source.start(Math.max(at, ctx.currentTime))
  }

  /** The film closed: its sound stops where it is. */
  stop(): void {
    for (const source of this.sources.splice(0)) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
  }
}
