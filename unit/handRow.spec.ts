// PHASE 002 (domain) — which of mode 4's two rows a ridden 16 GUIDED MISSILE
// is watched from, and the rows themselves. Pure. lib/game/handRow.ts.
//
// Every number and every stamp is the disasm repo's
// `weapons/fire/weapon-in-hand-stamp.md` (the stamp 0x49F6F0 and its sixteen
// callers, the weapon-in-hand handler 0x493BB0 read whole) and
// `weapons/fire/weapon-in-hand-camera.md` (its take-in-hand switch and mode
// 4's elevation ceiling). The scene's half — the ride looking at the missile
// itself — is e2e/002/guided-missile.spec.ts.

import { test, expect } from '@playwright/test'

import {
  HAND_ROWS,
  HandRow,
  TURN_ROW,
  drawnRow,
  elevationOfColumn,
  firedRow,
  putAwayRow,
  switchedRow
} from '../src/lib/game/handRow'
import type { Pig } from '../src/lib/game/game'

const BAYONET = 1
const GUIDED_MISSILE = 16
const GRENADE = 19
const MINE = 35
const TNT = 37
const EJECT_PIG = 62

const PLAYER = false
const COMPUTER = true

const DEG = Math.PI / 180

/** A turn played from its start: each step is the hand changing to the next
 * skill (the way it changes, player or computer), or a skill fired. */
type Step = { take: Pig['holding']; computer: boolean } | { fire: Pig['holding'] }

const play = (steps: readonly Step[]): HandRow => {
  let row = TURN_ROW
  let holding: Pig['holding'] = null
  for (const step of steps) {
    if ('fire' in step) {
      row = firedRow(step.fire, row)
      continue
    }
    row = switchedRow(holding, step.take, step.computer, row)
    holding = step.take
  }
  return row
}

test('the rows: blade 1500 under 800 (19.7°), thrown 3500 under 692 (29.2°)', { tag: '@nodata' }, () => {
  // exe: weapons/fire/weapon-in-hand-stamp.md, 0x49F6FE..0x49F714 — 0 writes
  // 1500 and 800 into mode 4's row 0x4D9540 / 0x4D9542.
  expect(HAND_ROWS[HandRow.Blade].distance).toBe(1500)
  expect(HAND_ROWS[HandRow.Blade].column).toBe(800)
  // exe: 0x49F71D..0x49F72F — anything else writes 3500 and 692.
  expect(HAND_ROWS[HandRow.Thrown].distance).toBe(3500)
  expect(HAND_ROWS[HandRow.Thrown].column).toBe(692)
  // exe: weapons/fire/weapon-in-hand-camera.md, 0x4A0908..0x4A0942 — the
  // column is the elevation spring's ceiling, 0x400 being level: about 19.7°
  // and 29.2° above it.
  expect(elevationOfColumn(800) / DEG).toBeCloseTo(19.69, 1)
  expect(elevationOfColumn(692) / DEG).toBeCloseTo(29.18, 1)
})

test('R1 a player who draws 19 GRENADE and then chooses 16 rides the blade row', { tag: '@nodata' }, () => {
  // exe: 0x493C89 — taking a grenade in hand stamps the thrown row…
  expect(play([{ take: GRENADE, computer: PLAYER }])).toBe(HandRow.Thrown)
  // exe: 0x492A6E — …opening the menu puts it away, 0x493D2A stamping the
  // blade row; 16 taken in hand stamps nothing (0x493C9D), and nothing
  // stamps between that and the launch (0x47ABF3).
  expect(
    play([
      { take: GRENADE, computer: PLAYER },
      { take: GUIDED_MISSILE, computer: PLAYER },
      { fire: GUIDED_MISSILE }
    ])
  ).toBe(HandRow.Blade)
})

test('R1 a blade and then 16 rides the blade row', { tag: '@nodata' }, () => {
  // exe: 0x493C25 — a blade stamps the blade row; 0x493C9D — 16 nothing.
  expect(
    play([
      { take: BAYONET, computer: PLAYER },
      { take: GUIDED_MISSILE, computer: PLAYER },
      { fire: GUIDED_MISSILE }
    ])
  ).toBe(HandRow.Blade)
  // …and the same for the computer, whose switch skips the put-away: the
  // blade's own stamp is the blade row.
  expect(
    play([
      { take: BAYONET, computer: COMPUTER },
      { take: GUIDED_MISSILE, computer: COMPUTER },
      { fire: GUIDED_MISSILE }
    ])
  ).toBe(HandRow.Blade)
})

test('16 chosen straight from an empty hand rides the blade row: the turn starts on it', { tag: '@nodata' }, () => {
  // exe: 0x48FB2E — `Game::NextTurn` stamps 0 at every handover.
  expect(TURN_ROW).toBe(HandRow.Blade)
  expect(play([{ take: GUIDED_MISSILE, computer: PLAYER }, { fire: GUIDED_MISSILE }])).toBe(HandRow.Blade)
})

test('R3 a computer pig that draws a grenade and then switches to 16 rides the thrown row', { tag: '@nodata' }, () => {
  // exe: 0x49064F, 0x490654 — the computer holsters the grenade itself, no
  // put-away; 0x49067D — and only takes 16 out, which stamps nothing.
  expect(
    play([
      { take: GRENADE, computer: COMPUTER },
      { take: GUIDED_MISSILE, computer: COMPUTER },
      { fire: GUIDED_MISSILE }
    ])
  ).toBe(HandRow.Thrown)
})

test('a mine or a charge laid leaves the blade row for a 16 chosen after it', { tag: '@nodata' }, () => {
  // exe: 0x493C89 — the mine in hand stamps the thrown row; the lay then
  // stamps the blade row at the clip's end (0x494773) or through the wait
  // (0x494614), the count `[pig+0x181]` being zeroed for every pig at every
  // turn's end (0x497713 → 0x467ED2). The hands are empty after it, so the
  // menu's opening puts nothing away (0x493BBC).
  for (const computer of [PLAYER, COMPUTER]) {
    const laid: Step[] = [{ take: MINE, computer }, { fire: MINE }, { take: null, computer }]
    expect(play(laid)).toBe(HandRow.Blade)
    expect(play([...laid, { take: GUIDED_MISSILE, computer }, { fire: GUIDED_MISSILE }])).toBe(HandRow.Blade)
  }
  // exe: 0x494614 — a charge's wait.
  expect(firedRow(TNT, HandRow.Thrown)).toBe(HandRow.Blade)
})

test('the take-in-hand arms: blades blade, thrown thrown, the rest stamp nothing', { tag: '@nodata' }, () => {
  // exe: weapons/fire/weapon-in-hand-camera.md, the switch at 0x493C0A.
  // 0x493C25: 1..5, 51, 52, 54.
  for (const skill of [1, 2, 3, 4, 5, 51, 52, 54]) expect(drawnRow(skill, HandRow.Thrown)).toBe(HandRow.Blade)
  // 0x493C82: 14, 19..33, 35..50; and past 64, 65 SKIP TURN (`ja`, 0x493C14).
  for (const skill of [14, 19, 25, 33, 35, 38, 50, 65]) expect(drawnRow(skill, HandRow.Blade)).toBe(HandRow.Thrown)
  // 0x493C9D: the guns, 16 among them, 62, 64; 0x493C29: 34, 57..59 (mode 9);
  // record +0x08 0 (0x493BD0): 53, 55, 56, 60, 61, 63, 66.
  for (const skill of [6, 13, 15, GUIDED_MISSILE, 18, 34, 57, 59, 62, 64, 53, 55, 56, 60, 61, 63, 66]) {
    expect(drawnRow(skill, HandRow.Thrown)).toBe(HandRow.Thrown)
    expect(drawnRow(skill, HandRow.Blade)).toBe(HandRow.Blade)
  }
})

test('the put-away: every drawn skill stamps the blade row but 62 and the ones out of the switch', { tag: '@nodata' }, () => {
  // exe: 0x493D2A (the default arm) and 0x493D0F (34, 57..59).
  for (const skill of [GRENADE, 7, 34, 57, 65]) expect(putAwayRow(skill, HandRow.Thrown)).toBe(HandRow.Blade)
  // exe: 0x493D3D — 62 goes straight to the tail; 0x493BD0 — record +0x08 0;
  // 0x493BBC — nothing in hand.
  for (const skill of [EJECT_PIG, 53, 56, 63, null]) expect(putAwayRow(skill, HandRow.Thrown)).toBe(HandRow.Thrown)
})

test('56 SHOCKWAVE fired stamps the thrown row', { tag: '@nodata' }, () => {
  // exe: 0x493F66 — the fire routine's arm for 56 alone.
  expect(firedRow(56, HandRow.Blade)).toBe(HandRow.Thrown)
  // …and nothing else fired touches it but the mines and charges.
  expect(firedRow(GRENADE, HandRow.Thrown)).toBe(HandRow.Thrown)
  expect(firedRow(GUIDED_MISSILE, HandRow.Blade)).toBe(HandRow.Blade)
})
