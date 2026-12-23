// PHASE 002 — what the dashboard paints of the name plates: at which strength,
// in which colours, and the arrow of a moved one. `scanner/plates-up.md`,
// `scanner/plate-spread.md`, `scanner/name-plate.md` and `library/shadow.md` in
// the disasm repo. Painted into a canvas that writes down what it is asked: no
// Electron.

import { test, expect } from '@playwright/test'

import type { PigPlate } from '../src/renderer/src/contracts/overlay'
import { createDashState } from '../src/renderer/src/ui/hud/dash'
import type { DashFrame, HudCore, TeamPaint } from '../src/renderer/src/ui/hud/frame'
import { LAYOUT } from '../src/renderer/src/ui/hud/layout'
import { drawPlates } from '../src/renderer/src/ui/hud/plates'
import type { Font } from '../src/renderer/src/ui/font'
import type { Sprite } from '../src/renderer/src/ui/sprites'

interface Stroke {
  what: string
  alpha: number
}

const TEAM: PigPlate['colour'] = [10, 20, 30]
const sprite = (name: string): Sprite => ({ name, width: 10, height: 11, image: { name } as unknown as ImageBitmap })

const plate = (over: Partial<PigPlate> = {}): PigPlate => ({
  x: 320,
  y: 240,
  depth: 4560,
  name: 'NOBBY',
  health: 50,
  colour: TEAM,
  poisoned: false,
  frozen: false,
  swimming: false,
  ...over
})

/** Everything painted for these plates, in order. */
const paint = (pigs: PigPlate[], plates: { level: number; spread: boolean }): Stroke[] => {
  const strokes: Stroke[] = []
  const context = {
    globalAlpha: 1,
    save: () => {},
    restore: () => {},
    scale: () => {},
    translate: () => {},
    drawImage: (image: { name: string }) => strokes.push({ what: image.name, alpha: context.globalAlpha })
  }
  const letters = (name: string): Font => ({
    name,
    height: 24,
    measure: (text) => text.length * 6,
    draw: (_, text) => strokes.push({ what: `${name} ${text}`, alpha: context.globalAlpha })
  })
  const team: TeamPaint = { font: letters('team'), pointer: sprite('arrow') }
  const dash = { ...createDashState(), sickHeart: sprite('poisoned heart'), coldHeart: sprite('frozen heart') }
  const core = { dash, teamPaint: new Map([[TEAM.join(','), team]]), teamLoads: new Set() } as unknown as HudCore
  const frame = {
    context,
    viewWidth: 640,
    viewHeight: 480,
    delta: 0,
    state: { pigs, plates, strings: Array.from({ length: 272 }, (_, at) => (at === 0x10f ? 'RIP' : '')) }
  } as unknown as DashFrame
  drawPlates(core, frame, letters('white'), sprite('heart'))
  return strokes
}

test('the plates are painted at the fade\'s strength, and not at all with it out', { tag: '@nodata' }, () => {
  // exe: 0x45A730..0x45A750 — the letters' alpha is the fade [HUD+0xC94].
  expect(paint([plate()], { level: 51, spread: true })).toEqual([
    { what: 'team NOBBY', alpha: 0.2 },
    { what: 'heart', alpha: 0.2 },
    { what: 'team 50', alpha: 0.2 }
  ])
  expect(paint([plate()], { level: 0, spread: true })).toEqual([])
})

test('a swimming pig\'s plate is painted at full strength with the others out', { tag: '@nodata' }, () => {
  // exe: 0x440D50 → 0x45A705..0x45A727 — the drawer called for one pig, alpha 0xFF.
  expect(paint([plate({ name: 'DRY' }), plate({ name: 'WET', swimming: true })], { level: 0, spread: true })).toEqual([
    { what: 'team WET', alpha: 1 },
    { what: 'heart', alpha: 1 },
    { what: 'team 50', alpha: 1 }
  ])
})

test('the heart is red, blue on a frozen pig and green on a poisoned one, blue over green', { tag: '@nodata' }, () => {
  const heart = (over: Partial<PigPlate>): string => paint([plate(over)], { level: 255, spread: true })[1].what
  expect(heart({})).toBe('heart')
  expect(heart({ poisoned: true })).toBe('poisoned heart')
  expect(heart({ frozen: true })).toBe('frozen heart')
  // exe: 0x45A6CC before 0x45A6D7.
  expect(heart({ frozen: true, poisoned: true })).toBe('frozen heart')
  // exe: 0x45A851, 0x4CF2A0 + 12 i — index 0, 2 and 3.
  expect(LAYOUT.plate.heart.colour).toEqual([255, 8, 100])
  expect(LAYOUT.plate.heart.frozen).toEqual([100, 100, 230])
  expect(LAYOUT.plate.heart.poisoned).toEqual([100, 230, 100])
})

test('at nought and under RIP stands for the heart and the number, and in BOOT CAMP nothing does', { tag: '@nodata' }, () => {
  const said = (health: number | null): string[] =>
    paint([plate({ health })], { level: 255, spread: true }).map((one) => one.what)
  // exe: 0x45A88E — gtext 0x10F.
  expect(said(0)).toEqual(['team NOBBY', 'team RIP'])
  // exe: 0x45A805..0x45A815 — the name stays.
  expect(said(null)).toEqual(['team NOBBY'])
})

test('a plate pushed aside has its arrow in the team\'s colour, and only once fully in', { tag: '@nodata' }, () => {
  const crowd = [plate({ name: 'LOW', y: 300 }), plate({ name: 'HIGH', y: 240, depth: 4561 })]
  const arrows = (level: number, spread = true): number =>
    paint(crowd, { level, spread }).filter((one) => one.what === 'arrow').length
  // exe: 0x45A8E9 — the fade exactly 0xFF; 0x45A937..0x45A950 the team's colour.
  expect(arrows(255)).toBe(1)
  expect(arrows(250)).toBe(0)
  // exe: 0x459DFD — none is moved in MAP VIEW.
  expect(arrows(255, false)).toBe(0)
})
