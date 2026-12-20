// A STAND-IN AudioContext for the specs that want the bank's real mixer
// (audio/mixer.ts): Node has none. A graph a test can walk, a clock that does
// not run, and sources that start and stop and make no noise.
//
// The bank keeps ONE context for the app, made on first use, and a worker
// keeps the bank from one spec file to the next: every spec that needs a
// context imports this one, so that whichever runs first leaves the others
// nodes they know.

/** A node of the stand-in graph: a gain, and where it goes. */
export class StandInGain {
  gain = { value: 1 }
  to: StandInGain | StandInDestination | null = null
  connect<T extends StandInGain | StandInDestination>(next: T): T {
    this.to = next
    return next
  }
}

export class StandInDestination {}

/** A source: it plays until it is stopped, and says so as a real one does. */
class StandInSource {
  buffer: unknown = null
  onended: (() => void) | null = null
  connect<T extends StandInGain | StandInDestination>(next: T): T {
    return next
  }
  start(): void {}
  stop(): void {
    this.onended?.()
  }
}

/** A context that keeps its state and builds a graph a test can walk. */
class StandInContext {
  state: AudioContextState = 'running'
  currentTime = 0
  destination = new StandInDestination()
  createGain(): StandInGain {
    return new StandInGain()
  }
  createBufferSource(): StandInSource {
    return new StandInSource()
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
