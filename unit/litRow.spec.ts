// PHASE 001 (menus) — THE ROW A SCREEN IS COME TO ON (#1326): a navigation puts
// it on the first row, the back routine leaves the one it had. The real screens
// (ui/barScreen.ts, ui/playerScreen.ts) with no window and no art: they are
// entered, and the keys are the controller's.
//
// `[exe]`, the disasm repo's `frontend/confirm-box.md`: the navigation 0x42DCA0
// zeroes the lit row of the record it opens (0x42DD97); the back routine
// 0x42D790 writes none and lights the one the record has (0x42DC54..0x42DC59).

import { expect, test } from '@playwright/test'

import { NO_ARMY } from '../src/lib/game/noArmy'
import { newSquad } from '../src/lib/game/roster'
import { nextMap } from '../src/lib/game/save'
import { StartGoes, startMissionGoes } from '../src/lib/game/startMission'
import type { BarScreen } from '../src/renderer/src/ui/barScreen'
import type { PlayerScreen } from '../src/renderer/src/ui/playerScreen'
import { Way } from '../src/renderer/src/ui/way'

const page = globalThis as unknown as Record<'window' | 'document', unknown>
const kept = { window: page.window, document: page.document }
const nothing = (): void => undefined

test.beforeAll(() => {
  page.window = Object.assign(new EventTarget(), { api: {} })
  page.document = Object.assign(new EventTarget(), {
    getElementById: () => Object.assign(new EventTarget(), { width: 0, height: 0, getContext: () => null })
  })
})
test.afterAll(() => {
  Object.assign(page, kept)
})

const BAR_SCREENS: { name: string; open: () => Promise<BarScreen> }[] = [
  {
    name: 'MAIN MENU',
    open: async () =>
      (await import('../src/renderer/src/ui/menu')).initMenu({
        onQuit: nothing,
        back: () => null,
        onNewGame: nothing,
        onMultiPlayer: nothing,
        onOptions: nothing,
        onAssets: nothing
      })
  },
  {
    name: 'ONE PLAYER',
    open: async () =>
      (await import('../src/renderer/src/ui/onePlayer')).initOnePlayer({
        onNewGame: nothing,
        onLoadGame: nothing,
        onProvingGround: nothing,
        onBack: nothing,
        onEscape: nothing
      })
  },
  {
    name: 'OPTIONS',
    open: async () =>
      (await import('../src/renderer/src/ui/options')).initOptions({
        onBack: nothing,
        onEscape: nothing,
        onControls: nothing,
        onCredits: nothing
      })
  }
]

for (const { name, open } of BAR_SCREENS) {
  test(`#1326 R4 ${name}: forward is the first row, back the row it was left on`, { tag: '@nodata' }, async () => {
    const { controller } = await import('../src/renderer/src/input/controller')
    const screen = await open()
    try {
      screen.enter(Way.Forward)
      controller.tap('menuDown')
      controller.tap('menuDown')
      expect(screen.selected()).toBe(2)
      screen.leave()
      // exe: 0x42DC54..0x42DC59 — the row is read and not written.
      screen.enter(Way.Unlinked)
      expect(screen.selected()).toBe(2)
      screen.leave()
      // exe: 0x42DD97.
      screen.enter(Way.Forward)
      expect(screen.selected()).toBe(0)
    } finally {
      screen.leave()
    }
  })
}

const START_MISSION = 8
const SAVE_TEAM = 9

interface Squad {
  screen: PlayerScreen
  press(action: 'menuUp' | 'menuDown', times: number): void
}

/** The squad screen; `fromRecord` is whether the next arrival is from another
 * record and not from the rename's name entry, an overlay over it. */
async function squad(pigs: number, fromRecord = true): Promise<Squad> {
  const { controller } = await import('../src/renderer/src/input/controller')
  const { initPlayerScreen } = await import('../src/renderer/src/ui/playerScreen')
  const screen = initPlayerScreen({
    onStart: nothing,
    onSaveTeam: nothing,
    onBack: nothing,
    onEscape: nothing,
    promote: () => ({ kind: 'none' }),
    careerPick: () => false,
    swap: nothing,
    rename: nothing,
    afterRecord: () => fromRecord,
    hint: () => false
  })
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
  screen.show(newSquad(names, [0, 1, 2, 3, 4, 5, 6, 7], 0).slice(0, pigs), 'TEAM', 0, 'CAMP')
  return {
    screen,
    press: (action, times) => {
      for (let at = 0; at < times; at++) controller.tap(action)
    }
  }
}

test('#1326 R3 the squad come back to by NO or BACK keeps its lit row, and forward is START MISSION', { tag: '@nodata' }, async () => {
  const { screen, press } = await squad(8)
  try {
    for (let row = 0; row <= SAVE_TEAM; row++) {
      // exe: 0x42DD97 — item 0 of record 12 is START MISSION.
      screen.enter(Way.Forward)
      expect(screen.selected()).toBe(START_MISSION)
      press('menuUp', (START_MISSION - row + SAVE_TEAM + 1) % (SAVE_TEAM + 1))
      expect(screen.selected()).toBe(row)
      screen.leave()
      // exe: 0x42D790, 0x42DC54..0x42DC59.
      screen.enter(Way.Unlinked)
      expect(screen.selected(), `row ${row}`).toBe(row)
      screen.leave()
    }
  } finally {
    screen.leave()
  }
})

test('#1326 R3 back from a record the lit pig\'s dial alone is off its first row; after a RENAME both stay', { tag: '@nodata' }, async () => {
  for (const { fromRecord, dials } of [
    // exe: 0x41B391..0x41B3A3 clears every widget, and 0x427EB6..0x427F6D asks
    // for the lit pig's column alone.
    { fromRecord: true, dials: [2, 0] },
    // exe: 0x41B28C..0x41B2D2 — kind 0, the name entry, is of the squad's family:
    // nothing is cleared. 0x42DC47..0x42DC4C: the row stays too.
    { fromRecord: false, dials: [2, 1] }
  ]) {
    const { screen, press } = await squad(8, fromRecord)
    try {
      screen.enter(Way.Forward)
      // Up past the right column's third and second pig to the left's third.
      press('menuUp', 6)
      press('menuDown', 4)
      press('menuUp', 1)
      // The right column's second pig was lit last there; now the left's third.
      expect(screen.selected()).toBe(5)
      press('menuDown', 1)
      expect(screen.dials()).toEqual([4, 1])
      const { controller } = await import('../src/renderer/src/input/controller')
      controller.tap('menuLeft')
      press('menuDown', 1)
      expect(screen.selected()).toBe(2)
      expect(screen.dials()).toEqual([2, 1])
      screen.leave()
      screen.enter(Way.Unlinked)
      expect(screen.selected()).toBe(2)
      expect(screen.dials()).toEqual(dials)
    } finally {
      screen.leave()
    }
  }
})

test('#1326 R2 with no army since the launch the squad is eight empty slots, no name and no points', { tag: '@nodata' }, async () => {
  // exe: frontend/squad-without-army.md — team record 0 as 0x482260 leaves it.
  expect(NO_ARMY).toEqual({ name: '', squad: [], tokens: 0, position: 0 })
  // exe: 0x428AD3..0x428AEF, 0x42C10E — position 0.
  expect(nextMap(NO_ARMY)).toBe('CAMP')
  expect(startMissionGoes(NO_ARMY, false)).toBe(StartGoes.AskTraining)

  const { screen, press } = await squad(0)
  try {
    screen.enter(Way.Unlinked)
    // exe: 0x42F2AB..0x42F2B0, 0x42DC54..0x42DC59 — no navigation has opened
    // record 12 yet, so its row is the item 0 it was built with.
    expect(screen.selected()).toBe(START_MISSION)
    expect(screen.labels().slice(0, START_MISSION)).toEqual(Array(START_MISSION).fill(''))
    expect(screen.values()).toEqual(Array(SAVE_TEAM + 1).fill(null))
    // exe: 0x428968..0x42896E — an empty slot has the mission on the board, as
    // an action does: the points, NEXT MISSION = and its name.
    const mission = screen.board()
    expect(mission).toHaveLength(3)
    press('menuUp', 1)
    expect(screen.selected()).toBe(START_MISSION - 1)
    expect(screen.board()).toEqual(mission)
  } finally {
    screen.leave()
  }
})
