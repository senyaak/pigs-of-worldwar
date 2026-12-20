// PHASE 001 (domain) — WHERE BACKSPACE GOES IN THE MENUS (lib/game/backLinks.ts).
//
// `[exe]`, the disasm repo: `frontend/escape-and-pause.md` and
// `frontend/confirm-box.md` § ESC and BACKSPACE on record 39 — every
// navigation links the record it opens to the one it left (0x42DE40,
// 0x42DE60), and the back routine 0x42D790 follows the link and clears it.

import { expect, test } from '@playwright/test'

import { createBackLinks } from '../src/lib/game/backLinks'
import type { BackLinks, FrontendRecord } from '../src/lib/game/backLinks'

/** The links after a walk through these records, from a cold launch. */
const walked = (...path: FrontendRecord[]): BackLinks => {
  const links = createBackLinks()
  path.forEach((record, at) => links.navigate(at === 0 ? null : path[at - 1], record))
  return links
}

test('R2 BACKSPACE goes back the way the player came, a record at a time', { tag: '@nodata' }, () => {
  const links = walked('menu', 'oneplayer', 'team', 'name', 'player')
  // exe: 0x42DB93..0x42DBCE — the current record's link, then cleared.
  expect(links.back('player')).toBe('name')
  expect(links.back('name')).toBe('team')
  expect(links.back('team')).toBe('oneplayer')
  expect(links.back('oneplayer')).toBe('menu')
  // exe: 0x42CE1F — the main menu's entry zeroes its own link, so there it ends.
  expect(links.leadsBack('menu')).toBe(false)
  expect(links.back('menu')).toBeNull()
})

test('after ESC to the main menu BACKSPACE opens the record ESC left', { tag: '@nodata' }, () => {
  // exe: frontend/confirm-box.md — the navigation writes the link after
  // record 1's entry has zeroed it (0x42CE1F, then 0x42DE60).
  const links = walked('menu', 'options', 'controls')
  links.navigate('controls', 'menu')
  expect(links.leadsBack('menu')).toBe(true)
  expect(links.back('menu')).toBe('controls')
  expect(links.back('controls')).toBe('options')
})

test('a record opened off the main menu takes the main menu its own way back', { tag: '@nodata' }, () => {
  const links = createBackLinks()
  // ESC on LOAD GAME, then ONE PLAYER chosen and left again.
  links.navigate('load', 'menu')
  links.navigate('menu', 'oneplayer')
  expect(links.back('oneplayer')).toBe('menu')
  // exe: 0x42CE1F — the main menu's SELECT zeroes its own link first.
  expect(links.leadsBack('menu')).toBe(false)
  expect(links.back('menu')).toBeNull()
})

test('a squad loaded from LOAD GAME asks REALLY QUIT?, and NO comes back to it', { tag: '@nodata' }, () => {
  const links = walked('menu', 'oneplayer', 'load', 'player')
  // exe: 0x42DB2C..0x42DB62 — record 24, linked to the squad and not to the list.
  expect(links.back('player')).toBe('reallyquit')
  expect(links.back('reallyquit')).toBe('player')
  // The squad's own link is spent by then: it asks the parentless question.
  expect(links.back('player')).toBe('surequit')
})

test('with nothing behind them the squad and the level select ask, and no other record does', { tag: '@nodata' }, () => {
  for (const record of ['player', 'levelselect'] as const) {
    const links = walked('menu', 'oneplayer', record)
    // The front end is left for a battle and opens again on this record.
    links.clear()
    links.navigate(null, record)
    expect(links.leadsBack(record)).toBe(true)
    // exe: 0x42DB6D..0x42DB80 — records 12 and 28 go to record 0, whose NO is
    // the back routine again (`frontend/confirm-box.md`).
    expect(links.back(record), record).toBe('surequit')
    expect(links.back('surequit')).toBe(record)
  }
  expect(createBackLinks().back('options')).toBeNull()
})
