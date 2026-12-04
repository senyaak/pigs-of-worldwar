// WHICH shots a second FIRE press reaches: the pig's parked shot and the
// chain behind it.
//
// The exe keeps two things for this, and both are read whole in
// `weapons/missiles.md` § Which shots one press reaches (the disasm repo):
//
// - every pig's `[pig+0x16C]`, the shot it last fired, which the battle input
//   hands a fresh FIRE press to (0x494829);
// - a chain through each shot's `[+0x0C]` (previous) and `[+0x10]` (next),
//   nil on a shot out of the hand (0x4A7E15, 0x4A7E18), into which a burst
//   INSERTS the children it makes, after itself, in the order it makes them
//   (the CLUSTER 0x43290E, the AIRBURST 0x4333DC, the SUPER 0x433763).
//
// When a shot ends, the destructor's tail cuts it out of its chain and writes
// its owner's pointer — whichever shot was parked — to its previous, else its
// next, else nil; or plain nil after the arms that clear the tail's flag
// (0x4357F9, 0x43588F..0x4358EE). The press then runs 0x435B90 on the parked
// shot, which recurses into the next one before it finishes (0x435E6F), so it
// reaches the parked shot and every one after it, up to the first that its
// entry turns away.
//
// This is the bookkeeping alone, over any kind of shot: `lobs.ts` says which
// shots are there and what each one is.

import type { Pig } from './game'

/** Whose shot it is — the pig that fired it. */
type Owner = Pig['id']

export interface ShotChain<Shot> {
  /** `shot` has left `owner`'s hand: it is what the next press goes to — the
   * fire arm's `[pig+0x16C] = shot`. */
  park(owner: Owner, shot: Shot): void
  /** What `owner`'s next press goes to — its `[pig+0x16C]` — or undefined when
   * that is nil (0x494829). */
  parkedOn(owner: Owner): Shot | undefined
  /** `shot` has burst into `children`, given in the order it MADE them: they go
   * into its chain right after it. */
  insertAfter(shot: Shot, children: readonly Shot[]): void
  /**
   * `shot` is gone: out of its chain, and `owner`'s pointer handed to its
   * previous, else its next, else nobody — or to nobody at once when the arm it
   * ended in does not hand on (`handsOn` false).
   */
  retire(shot: Shot, owner: Owner | undefined, handsOn: boolean): void
  /**
   * What one press of `owner`'s reaches: the parked shot and those chained
   * after it, stopping at the first `takes` turns away — which is not taken and
   * passes the press on to nobody. Empty when nothing is parked or the parked
   * one is turned away.
   */
  reach(owner: Owner, takes: (shot: Shot) => boolean): Shot[]
  /** The battle's lobs are gone. */
  clear(): void
}

export function createShotChain<Shot>(): ShotChain<Shot> {
  /** `[+0x10]`. */
  const next = new Map<Shot, Shot>()
  /** `[+0x0C]`. */
  const previous = new Map<Shot, Shot>()
  /** `[pig+0x16C]`, by the pig's id. */
  const parked = new Map<Owner, Shot>()

  const link = (from: Shot, to: Shot | undefined): void => {
    if (to === undefined) {
      next.delete(from)
      return
    }
    next.set(from, to)
    previous.set(to, from)
  }

  return {
    park(owner, shot) {
      parked.set(owner, shot)
    },
    parkedOn: (owner) => parked.get(owner),
    insertAfter(shot, children) {
      // The saved next, a cursor that starts AT the shot, each child linked
      // behind the cursor, and the saved one behind the last child.
      const after = next.get(shot)
      let cursor = shot
      for (const child of children) {
        link(cursor, child)
        cursor = child
      }
      link(cursor, after)
    },
    retire(shot, owner, handsOn) {
      const before = previous.get(shot)
      const after = next.get(shot)
      if (before !== undefined) link(before, after)
      else if (after !== undefined) previous.delete(after)
      next.delete(shot)
      previous.delete(shot)
      if (owner === undefined) return
      const heir = handsOn ? (before ?? after) : undefined
      if (heir === undefined) parked.delete(owner)
      else parked.set(owner, heir)
    },
    reach(owner, takes) {
      const reached: Shot[] = []
      let shot = parked.get(owner)
      while (shot !== undefined && takes(shot)) {
        reached.push(shot)
        shot = next.get(shot)
      }
      return reached
    },
    clear() {
      next.clear()
      previous.clear()
      parked.clear()
    }
  }
}
