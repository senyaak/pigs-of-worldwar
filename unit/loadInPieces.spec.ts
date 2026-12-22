// WHAT STOPS A LOAD BETWEEN TWO OF ITS PIECES, and what it had made by then
// (src/renderer/src/pieces/made.ts, src/renderer/src/ui/battle/load.ts; issue
// #1492 R3: "what was made is let go, and nothing goes on building"). Pure.

import { test, expect } from '@playwright/test'

import { Refusal } from '../src/lib/failures'
import { createMade } from '../src/renderer/src/pieces/made'
import { createLoad } from '../src/renderer/src/ui/battle/load'

/** The browser's own scheduler, which Node has none of. */
const withScheduler = (): void => {
  Object.assign(globalThis, { scheduler: { postTask: async (work: () => void) => work() } })
}

test('R3 what was made is let go once, the last made first', { tag: '@nodata' }, () => {
  const gone: string[] = []
  const made = createMade()
  const ground = { dispose: () => void gone.push('ground') }
  expect(made.keep(ground)).toBe(ground)
  made.undo(() => gone.push('listener'))
  made.keep({ dispose: () => void gone.push('squad') })
  made.release()
  expect(gone).toEqual(['squad', 'listener', 'ground'])
  made.release()
  expect(gone).toHaveLength(3)
})

test('R3 a thing made after everything was let go is not left, and stops the work', { tag: '@nodata' }, () => {
  const gone: string[] = []
  const made = createMade()
  made.release()
  expect(() => made.keep({ dispose: () => void gone.push('late') })).toThrow('made after everything was let go')
  expect(gone).toEqual(['late'])
})

test('R3 a load put away lets go at once and refuses at its next piece', { tag: '@nodata' }, async () => {
  withScheduler()
  const load = createLoad()
  let gone = 0
  load.made.undo(() => (gone += 1))
  await load.turn()
  expect(load.isPutAway()).toBe(false)

  const turning = load.turn()
  load.putAway()
  // …before the break it stands in is over.
  expect(gone).toBe(1)
  // failures.md, "Kinds of failure": the person walked out, nothing broke.
  await expect(turning).rejects.toThrow(Refusal)
  await expect(load.turn()).rejects.toThrow('put away before it was up')
  expect(() => load.goOn()).toThrow(Refusal)
  load.putAway()
  expect(gone).toBe(1)
})
