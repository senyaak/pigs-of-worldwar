// THE RING A SIDE PLAYED AT ANOTHER MACHINE IS REPLAYED FROM: the class
// 0x4BD400 keeps its entries in rings of 0x800, written at `+0x6118` and read
// at `+0x611C` (constructor 0x48CD40; `frontend/network-battle-sync.md`
// § The ring, in the disasm repo).
//
// Pure.

/** The ring's length: the write and the read wrap at 0x800 (0x48CED7,
 * 0x48CE53). */
export const RING_ENTRIES = 0x800

export interface Ring<P> {
  entries: (P | null)[]
  write: number
  read: number
}

export const freshRing = <P>(): Ring<P> => ({
  entries: Array.from({ length: RING_ENTRIES }, () => null),
  write: 0,
  read: 0
})

/** Whether nothing is waiting: the write and the read stand together
 * (0x48CE14, 0x48CF33). */
export const ringEmpty = <P>(ring: Ring<P>): boolean => ring.write === ring.read

/** An entry put in, 0x48CE70 (read whole to 0x48CEE8): written where the write
 * stands, which moves on and wraps, with no test against the read. So an
 * entry 0x800 ahead of the read lands on the oldest unread one, and the ring
 * then reads as empty. */
export function ringPut<P>(ring: Ring<P>, entry: P): void {
  ring.entries[ring.write] = entry
  ring.write = (ring.write + 1) % RING_ENTRIES
}

/** The next entry taken, 0x48CE00 (read whole to 0x48CE68), or null with the
 * ring empty (0x48CE08..0x48CE1B). */
export function ringTake<P>(ring: Ring<P>): P | null {
  if (ringEmpty(ring)) return null
  const entry = ring.entries[ring.read]
  ring.read = (ring.read + 1) % RING_ENTRIES
  return entry
}
