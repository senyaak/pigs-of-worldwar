// WHAT A WORK DONE IN PIECES HAS MADE SO FAR, each thing with its undoing, so
// that whoever stops the work halfway lets all of it go at once and nothing
// twice. The whole of it, once the work is done, is let go by the same list.

export interface Made {
  /** Put `one` on the list and hand it back: it is disposed of with the rest. */
  keep<T extends { dispose(): void }>(one: T): T
  /** …and what is undone in a way of its own. */
  undo(work: () => void): void
  /** Everything let go, the last made first: a thing goes before what it was
   * made on. Nothing the second time. */
  release(): void
}

export function createMade(): Made {
  const undoings: (() => void)[] = []
  let released = false
  const undo = (work: () => void): void => {
    if (released) {
      // The work is to stop where it was let go; what it still made is not left.
      work()
      throw new Error('made after everything was let go')
    }
    undoings.push(work)
  }
  return {
    keep(one) {
      undo(() => one.dispose())
      return one
    },
    undo,
    release() {
      released = true
      for (let work = undoings.pop(); work !== undefined; work = undoings.pop()) work()
    }
  }
}
