// The frontend's exit door (ui/exitDoor.ts): a battle launched off a menu is
// launched once, however many presses reach the bar while it loads.
//
// exe: pigmap/notes.md, 0x42C5A0 — a launch navigates onto record 22 GAME
// ENGINE, kind 10, and the navigate arm refuses to move away from a kind-10
// record: the frontend loop exits there. One choice, one battle.

import { test, expect } from '@playwright/test'

import { createExitDoor } from '../src/renderer/src/ui/exitDoor'

/** An open that loads until the spec lets it finish. */
function loading(): { open: () => Promise<boolean>; calls: () => number; finish(opened: boolean): void } {
  let calls = 0
  let settle: (opened: boolean) => void = () => {
    throw new Error('the open was never begun')
  }
  return {
    open: () => {
      calls += 1
      return new Promise<boolean>((resolve) => {
        settle = resolve
      })
    },
    calls: () => calls,
    finish: (opened) => settle(opened)
  }
}

test('a second launch while the first loads is refused, and the first arrives once', { tag: '@nodata' }, async () => {
  const door = createExitDoor()
  const battle = loading()
  let arrived = 0
  const launch = door.launch(battle.open, () => (arrived += 1))
  const second = door.launch(battle.open, () => (arrived += 1))
  expect(battle.calls(), 'opens begun by two presses').toBe(1)
  expect(door.launching()).toBe(true)
  await second

  battle.finish(true)
  await launch
  expect(arrived, 'the battle shown').toBe(1)
  expect(door.launching()).toBe(false)
})

test('a launch that does not open leaves the door free', { tag: '@nodata' }, async () => {
  const door = createExitDoor()
  const battle = loading()
  let arrived = 0
  const refused = door.launch(battle.open, () => (arrived += 1))
  battle.finish(false)
  await refused
  expect(arrived, 'nothing to show').toBe(0)
  expect(door.launching()).toBe(false)

  const again = door.launch(battle.open, () => (arrived += 1))
  expect(battle.calls(), 'the next press launches again').toBe(2)
  battle.finish(true)
  await again
  expect(arrived).toBe(1)
})
