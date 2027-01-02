// ONE SOUND SOUNDING: a source, its volume, and the two speakers' gains, kept
// for as long as it plays so that it can be set again and cut — what the exe
// holds a channel's DirectSound buffer for.

import { context, effectLevel, effectsOut, wakeAudio } from './mixer'
import { panGains } from './placing'

/** The samples a second every effect is recorded at (audio/bank.ts). */
const RECORDED = 22050
/** The exe holds a buffer's frequency at 100 Hz at the least (0x43CB73..0x43CB86): a
 * sound asked for at pitch 0 plays, at 100 samples a second. */
const SLOWEST = 100 / RECORDED

/** How a sound is heard. */
export interface Level {
  /** The exe's volume over its own 100 — never louder than 1, and not yet a
   * gain: the mixer makes one of it (`effectLevel`, audio/mixer.ts). */
  gain: number
  /** Its pitch over the exe's 100: 1 is as recorded, and `SLOWEST` the least that is
   * played. */
  rate: number
  /** Between the speakers, −100..100 (`panGains`, audio/placing.ts). */
  pan: number
}

export interface Voice {
  /** The channel it plays on (audio/channels.ts) — null for a sound that was
   * dropped, or that there is nothing to play. */
  channel: number | null
  /** Set it again as it plays: what is left out stands (0x43C460, 0x43C4E0,
   * 0x43CA60). Nothing once it has ended. */
  tune(to: Partial<Level>): void
  /** Cut it now. One still waiting for its file never starts. */
  stop(): void
  /** Whether it has run to its end, been cut, or never was. */
  done(): boolean
}

/** A sound that makes none, and is over before it began. */
export const NO_VOICE: Voice = { channel: null, tune: () => {}, stop: () => {}, done: () => true }

/** A voice as the mixer sees it. */
export interface LiveVoice extends Omit<Voice, 'channel'> {
  /** Its buffer is here: start it. Null is a file that will never come, and
   * the voice is over. */
  begin(buffer: AudioBuffer | null): void
  /** A knob has moved: take its level through the mixer again. */
  remix(): void
}

/** The nodes of one that is sounding. */
interface Nodes {
  source: AudioBufferSourceNode
  volume: GainNode
  left: GainNode
  right: GainNode
}

export function createVoice(level: Level, how: { loop: boolean; full: boolean }): LiveVoice {
  let now = { ...level }
  let over = false
  let nodes: Nodes | null = null

  const apply = (to: Nodes): void => {
    to.volume.gain.value = effectLevel(now.gain, how.full)
    to.source.playbackRate.value = Math.max(now.rate, SLOWEST)
    const { left, right } = panGains(now.pan)
    to.left.gain.value = left
    to.right.gain.value = right
  }

  return {
    begin(buffer) {
      if (over) return
      const ctx = context()
      const out = effectsOut()
      if (ctx === null || out === null || buffer === null) {
        // nothing will sound, so it is already over
        over = true
        return
      }
      // Chromium keeps the context suspended until the page has been clicked;
      // the game's first sound often comes before that, and waking here is
      // what makes it audible from the next one on.
      wakeAudio()
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = how.loop
      const sides = ctx.createChannelMerger(2)
      nodes = { source, volume: ctx.createGain(), left: ctx.createGain(), right: ctx.createGain() }
      source.connect(nodes.volume)
      nodes.volume.connect(nodes.left)
      nodes.left.connect(sides, 0, 0)
      nodes.volume.connect(nodes.right)
      nodes.right.connect(sides, 0, 1)
      sides.connect(out)
      apply(nodes)
      source.onended = () => {
        over = true
        nodes = null
      }
      source.start()
    },
    tune(to) {
      now = { ...now, ...to }
      if (nodes !== null) apply(nodes)
    },
    remix() {
      if (nodes !== null) apply(nodes)
    },
    stop() {
      if (over) return
      over = true
      if (nodes !== null) nodes.source.stop()
      nodes = null
    },
    done: () => over
  }
}
