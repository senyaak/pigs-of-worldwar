// Where a frontend screen's title lands at rest (ui/titleBox.ts): the
// per-KIND tables, the printer's own box on kind 0, and each kind's origin
// (`frontend/title-origin.md`, in the disasm repo).
import { test, expect } from '@playwright/test'

import { TitledKind, titleBox } from '../src/renderer/src/ui/titleBox'

test('the main menu keeps its −25: the one kind whose origin is the entrance less 40', { tag: '@nodata' }, () => {
  // exe: frontend/title-origin.md — kind 1's table (518, 227) 210 + 80, and
  // its update takes half the stretch, 25 pixels, off the origin (0x423EB2).
  expect(titleBox(TitledKind.Machine)).toEqual({ x: 298, y: 132, width: 181 })
})

test('NAME ENTRY is printed in its arm’s own box, not the table’s', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § The title — (208, 36) 600 × 60 at the origin
  // (0, [0x51296C]), 0x428754..0x428772: x 130, y 21, 375 wide, centred on
  // 317.5. Not record 15's (370, 94) 400, which is KIND 15's row.
  expect(titleBox(TitledKind.NameEntry)).toEqual({ x: 130, y: 21, width: 375 })
})

test('SELECT TEAM, MULTI-PLAYER and the confirm box carry −50, not −25', { tag: '@nodata' }, () => {
  // exe: frontend/title-origin.md — the updates of kinds 2 and 12 give the
  // title a fixed origin 80 units (50 pixels) left (0x424175, 0x4247C4);
  // kind 2's table (201, 65) 600 + 80, kind 12's (299, 77) 400 + 80. Both
  // centre on the band between the arms at 55 and 460.
  expect(titleBox(TitledKind.Team)).toEqual({ x: 75, y: 38, width: 425 })
  expect(titleBox(TitledKind.Confirm)).toEqual({ x: 136, y: 45, width: 300 })
})

test('the PLAYER screen prints the team’s name in KIND 5’s box, with no −25', { tag: '@nodata' }, () => {
  // exe: frontend/title-origin.md — the printer's kind-5 arm prints the
  // team's name in (323, 52) 320 + 80 (0x4287CB); the update gives the title
  // an origin of x 0 (0x424D38). Not (299, 77) 400, which is kind 12's.
  expect(titleBox(TitledKind.Player)).toEqual({ x: 201, y: 30, width: 250 })
})

test('LOAD GAME, CAREER PATH and CONTROLLER SETUP have no −25 either', { tag: '@nodata' }, () => {
  // exe: frontend/title-origin.md — kind 8 takes off a share of a slide that
  // is used up at rest (0x42529E); kinds 13 and 15 take off nothing (the
  // update's head, 0x423E97), so each origin is the screen's x, 0 at rest.
  // Tables (214, 96) 250, (335, 580) 300, (370, 94) 400, each + 80.
  expect(titleBox(TitledKind.Load)).toEqual({ x: 133, y: 56, width: 206 })
  expect(titleBox(TitledKind.Career)).toEqual({ x: 209, y: 339, width: 237 })
  expect(titleBox(TitledKind.Controls)).toEqual({ x: 231, y: 55, width: 300 })
})

test('MULTI-PLAYER SELECT LEVEL has SELECT TEAM s box and no −50', { tag: '@nodata' }, () => {
  // exe: frontend/level-select-drawing.md — kind 20's row of the table is
  // (201, 65) 600 + 80, kind 2's own; its update gives the title an origin of
  // x 0 (0x4252D8), so it centres on 337.5.
  expect(titleBox(TitledKind.LevelSelect)).toEqual({ x: 125, y: 38, width: 425 })
})

test('the NETWORK screens: kind 18 at (265, 105) and kind 22 at (274, 111), 400 wide', { tag: '@nodata' }, () => {
  // exe: frontend/network-connect.md § What the five screens share — the title
  // tables give kind 18 (265, 105) and kind 22 (274, 111), w 400 + 80, with
  // nothing off at rest: x·640/1024, trunc(y·480/820), 480·640/1024 wide.
  expect(titleBox(TitledKind.Network)).toEqual({ x: 165, y: 61, width: 300 })
  expect(titleBox(TitledKind.Lobby)).toEqual({ x: 171, y: 64, width: 300 })
})
