// THE CHANNELS: the exe plays an effect on one of twenty-four, and which one
// decides what it may cut and what is dropped — `Sound::Play` 0x43A9D0 and its
// unplaced twin 0x43A780, `anim/audio-events.md` § Where the sound is.
//
// Two kinds. **The POSITIONAL ones, 0..11, are never taken from a sound**: a
// play looks for an idle one among its own (0..3 or 4..11) and is dropped when
// there is none (0x43AA64..0x43AA8B, 0x43AAF5). **The RING, 12..23, is the 2D
// sounds'**, and there a newer sound takes the place of an older one whose
// priority is not above its own (0x43AAA9..0x43AAEB).
//
// Pure: it knows who sits where, and nothing of what sounds.

/** Which of the channels a play looks among. */
export enum Pool {
  /** 0..3: the sounds that are started once and kept — a drone, a hiss, the
   * turn clock's tick (argument 5 is −1, 0x43AA36). */
  Kept,
  /** 4..11: every other positional sound (0x43AA4C). */
  World,
  /** 12..23: the 2D ring (0x43AA22). */
  Ring
}

const CHANNELS = 24
const RING_FIRST = 12
const FIRST: Readonly<Record<Pool, number>> = { [Pool.Kept]: 0, [Pool.World]: 4, [Pool.Ring]: RING_FIRST }
const LAST: Readonly<Record<Pool, number>> = { [Pool.Kept]: 3, [Pool.World]: 11, [Pool.Ring]: 23 }

/** What sits on a channel. */
export interface Sitter {
  /** Whether it has run to its end or been cut: its channel is idle. */
  done(): boolean
  /** Cut it: something has taken its channel. */
  stop(): void
}

export interface Seat<T> {
  channel: number
  sitter: T
}

export interface Channels<T extends Sitter> {
  /**
   * Find a channel for a sound of `priority` (the exe's argument 6, 0 unless a
   * call site says otherwise) and put what `make` gives on it — or null: the
   * sound is dropped, and nothing is made.
   */
  seat(pool: Pool, priority: number, make: () => T): Seat<T> | null
  /** Everything still sounding. */
  sounding(): T[]
}

export function createChannels<T extends Sitter>(): Channels<T> {
  const taken: ({ priority: number; sitter: T } | null)[] = Array.from({ length: CHANNELS }, () => null)
  /** Where the ring's next search starts (`[mgr+0x10]`). */
  let cursor = RING_FIRST

  const idle = (channel: number): boolean => {
    const one = taken[channel]
    return one === null || one.sitter.done()
  }
  const after = (channel: number): number => (channel === LAST[Pool.Ring] ? RING_FIRST : channel + 1)

  /** The first idle one of the pool's own. */
  const positional = (pool: Pool): number | null => {
    for (let channel = FIRST[pool]; channel <= LAST[pool]; channel++) if (idle(channel)) return channel
    return null
  }

  /** The first from the cursor whose priority is not above `priority`: a
   * channel that has run out holds 0 (its release, 0x43C8E0). The cursor goes
   * with the search, so a sound dropped leaves it where it began. */
  const ring = (priority: number): number | null => {
    for (let tries = FIRST[Pool.Ring]; tries <= LAST[Pool.Ring]; tries++) {
      const one = taken[cursor]
      if (one === null || one.sitter.done() || one.priority <= priority) return cursor
      cursor = after(cursor)
    }
    return null
  }

  return {
    seat(pool, priority, make) {
      const channel = pool === Pool.Ring ? ring(priority) : positional(pool)
      if (channel === null) return null
      // What is on it is stopped first (0x43AB18).
      const before = taken[channel]
      if (before !== null && !before.sitter.done()) before.sitter.stop()
      const sitter = make()
      taken[channel] = { priority, sitter }
      // …and the cursor steps past it once it plays (0x43AEF2..0x43AF11).
      if (pool === Pool.Ring) cursor = after(channel)
      return { channel, sitter }
    },
    sounding() {
      const out: T[] = []
      for (const one of taken) if (one !== null && !one.sitter.done()) out.push(one.sitter)
      return out
    }
  }
}
