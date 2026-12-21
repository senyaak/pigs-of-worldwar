// A SOUND THE PAUSE CAN HOLD: one buffer played once, which can be stopped
// where it is and started again from that very place.
//
// It is what the pause does to the two things it gives back from where they
// stopped (`anim/pause-sound.md`): the speech line, whose DirectSound buffer
// gets `Stop` at the mute and `Play` at the unmute, the play position kept in
// between (0x43CFC0(1) at 0x43A69F, 0x43CFC0(0) at 0x43A754); and the CD,
// paused by `MCI_PAUSE` and played on by an `MCI_PLAY` with no `MCI_FROM`
// (0x43C6C0, 0x43C6D0).
//
// A Web Audio source plays once and has no pause, so a hold stops it and keeps
// how far it had got, and the resume starts a new source of the same buffer
// from there.

export interface Holdable {
  /** Stop it where it is, keeping the place. Nothing once it has ended. */
  hold(): void
  /** Start it again from the place it was held at. */
  resume(): void
  /** Cut it for good. */
  stop(): void
}

/**
 * Play `buffer` once into `out`. `ended` is told when it runs to its end — not
 * when it is held or cut. `held` starts it held: a sound whose file landed
 * while the pause stood waits for the pause to close.
 */
export function playHoldable(
  ctx: AudioContext,
  buffer: AudioBuffer,
  out: AudioNode,
  ended: () => void,
  held = false
): Holdable {
  let source: AudioBufferSourceNode | null = null
  /** How far into the buffer it was when the source playing now started. */
  let offset = 0
  let startedAt = 0
  let over = false

  const begin = (): void => {
    const going = ctx.createBufferSource()
    going.buffer = buffer
    going.connect(out)
    going.onended = () => {
      // A source stopped by a hold or a cut says it ended too.
      if (source !== going) return
      source = null
      over = true
      ended()
    }
    startedAt = ctx.currentTime
    going.start(0, offset)
    source = going
  }

  const halt = (): void => {
    const going = source
    // Cleared first: `stop()` fires `onended`.
    source = null
    if (going !== null) going.stop()
  }

  if (!held) begin()

  return {
    hold() {
      if (over || source === null) return
      offset += ctx.currentTime - startedAt
      halt()
    },
    resume() {
      if (over || source !== null) return
      begin()
    },
    stop() {
      over = true
      halt()
    }
  }
}
