// A STAND-IN AudioContext for the specs that want the bank's real mixer
// (audio/mixer.ts): Node has none. A graph a test can walk, a clock that does
// not run, and sources that start and stop and make no noise.
//
// The bank keeps ONE context for the app, made on first use, and a worker
// keeps the bank from one spec file to the next: every spec that needs a
// context imports this one, so that whichever runs first leaves the others
// nodes they know.
//
// The worker keeps the rest of the audio's modules the same way: where the
// knobs stand (audio/mixer.ts), the pause menu's click once a spec has loaded
// it (audio/menuClick.ts). A red test ends its worker, so a spec finds them
// either as some other left them or as the exe builds them. A spec that reads a
// level therefore sets the knobs before each test (`openKnobs`), and one that
// counts a line's sources asks for that bus's own (`sourcesInto`).

import { setMasterVolume, setSfxVolume, setSpeechOn } from '../src/renderer/src/audio/mixer'

type StandInNode = StandInGain | StandInMerger | StandInDestination

/** A node of the stand-in graph: a gain, and where it goes — every place it
 * goes, in the order it was joined to them. */
export class StandInGain {
  gain = { value: 1 }
  outs: StandInNode[] = []
  get to(): StandInNode | null {
    return this.outs[0] ?? null
  }
  connect<T extends StandInNode>(next: T): T {
    this.outs.push(next)
    return next
  }
}

/** Two sides made one sound of: a join, which takes nothing off. */
export class StandInMerger extends StandInGain {}

export class StandInDestination {}

/** A source: it plays until it is stopped, and says so as a real one does. */
export class StandInSource {
  buffer: unknown = null
  loop = false
  playbackRate = { value: 1 }
  playing = false
  /** How far into its buffer it was started, in seconds. */
  offset = 0
  onended: (() => void) | null = null
  to: StandInNode | null = null
  connect<T extends StandInNode>(next: T): T {
    this.to = next
    return next
  }
  start(_when = 0, offset = 0): void {
    this.playing = true
    this.offset = offset
  }
  stop(): void {
    this.playing = false
    this.onended?.()
  }
}

/** Every source the stand-in has made, the newest last. */
export const sources: StandInSource[] = []

/** A context that keeps its state and builds a graph a test can walk. */
class StandInContext {
  state: AudioContextState = 'running'
  currentTime = 0
  destination = new StandInDestination()
  createGain(): StandInGain {
    return new StandInGain()
  }
  createChannelMerger(): StandInMerger {
    return new StandInMerger()
  }
  createBufferSource(): StandInSource {
    const source = new StandInSource()
    sources.push(source)
    return source
  }
  decodeAudioData(): Promise<object> {
    return Promise.resolve({})
  }
  suspend(): Promise<void> {
    this.state = 'suspended'
    return Promise.resolve()
  }
  resume(): Promise<void> {
    this.state = 'running'
    return Promise.resolve()
  }
}

;(globalThis as unknown as { AudioContext: unknown }).AudioContext = StandInContext

/** Both knobs full and SPEECH on: nothing taken off any level. Not where the
 * exe's manager starts, which has the effects at 80 (`BUILT_LEVELS`,
 * lib/game/volumeControl.ts). */
export function openKnobs(): void {
  setMasterVolume(100)
  setSfxVolume(100)
  setSpeechOn(true)
}

const passes = (from: StandInNode | null, bus: StandInNode): boolean =>
  from === bus || (from instanceof StandInGain && from.outs.some((next) => passes(next, bus)))

/** Every source made whose sound goes through `bus`, the newest last. */
export function sourcesInto(bus: AudioNode | null): StandInSource[] {
  if (bus === null) throw new Error('the stand-in context was not taken')
  return sources.filter((source) => passes(source.to, bus as unknown as StandInNode))
}

/** How loud a sound sent into `node` reaches the speakers: every gain on its
 * way to the destination, multiplied. */
export function heard(node: AudioNode | null): number {
  let at = node as unknown as StandInGain | StandInDestination | null
  let level = 1
  while (at instanceof StandInGain) {
    level *= at.gain.value
    at = at.to
  }
  if (!(at instanceof StandInDestination)) throw new Error('the path does not reach the speakers')
  return level
}
