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

test('SAVE ARMY goes back to the squad, and the squad it saved asks REALLY QUIT?', { tag: '@nodata' }, () => {
  // exe: kind 9 takes the back routine's common arm (byte 0x42DC89 = 4), so
  // record 21 follows its link, and the squad keeps its own.
  const links = walked('menu', 'oneplayer', 'team', 'name', 'player', 'save')
  expect(links.back('save')).toBe('player')
  expect(links.back('player')).toBe('name')

  // exe: the save ends in a navigation to record 12 (0x42C399 → 0x42C5CE), and
  // 0x42DB17 takes a link to record 21 as it takes LOAD GAME's.
  const saved = walked('menu', 'oneplayer', 'team', 'name', 'player', 'save', 'player')
  expect(saved.back('player')).toBe('reallyquit')
  expect(saved.back('reallyquit')).toBe('player')
})

test('NO on the REALLY QUIT? asked over SAVE ARMY is the squad', { tag: '@nodata' }, () => {
  const links = walked('menu', 'oneplayer', 'team', 'name', 'player', 'save', 'reallyquit')
  // exe: 0x42DB17..0x42DB40: record 24's link to record 21 is put on record 12.
  expect(links.back('reallyquit')).toBe('player')
  expect(links.back('player')).toBe('name')
})

test('#1326 R1 R2 LOAD GAME left by ESC: BACKSPACE on the main menu asks REALLY QUIT?, and NO is the squad', { tag: '@nodata' }, () => {
  const links = walked('menu', 'oneplayer', 'load', 'menu')
  expect(links.leadsBack('menu')).toBe(true)
  // exe: 0x42DB12..0x42DB5C — a link to record 10 is replaced by record 24,
  // whatever record is current, and record 24's own is set to record 12.
  expect(links.back('menu')).toBe('reallyquit')
  // exe: 0x42DBCE — the main menu's link went with it.
  expect(links.leadsBack('menu')).toBe(false)
  expect(links.back('reallyquit')).toBe('player')
  // No navigation has opened the squad, so nothing is behind it (0x42DB6D..0x42DB80).
  expect(links.back('player')).toBe('surequit')
  expect(links.back('surequit')).toBe('player')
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
