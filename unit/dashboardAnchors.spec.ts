// PHASE 002 (drawing) — the dashboard at 800x600 and 1024x768 (issue #873): every
// piece as big as at 640x480, and each keeping its place against its own corner,
// edge or middle. Not here: the black of the sights, which reaches the screen's
// edges at each size (docs/facts/hud.md).
//
// `library/dashboard-anchors.md` in the disasm repo, the addresses beside each
// piece below. The whole dashboard is drawn (unit/dashboardRecorder.ts), so a
// piece that is scaled or placed off the wrong edge anywhere on its way shows.

import { test, expect } from '@playwright/test'

import { DialPlace } from '../src/lib/game/aimDial'
import type { DisplayMode } from '../src/lib/game/launchSettings'
import { DISPLAY_MODES, FRONT_END_MODE } from '../src/lib/game/launchSettings'
import { newPause } from '../src/lib/game/pauseMenu'
import { SKILL } from '../src/lib/game/skills'
import type { FloatingNumber, PigPlate } from '../src/renderer/src/contracts/overlay'
import type { Hud, HudState } from '../src/renderer/src/ui/hud'
import { SightsOverlay } from '../src/renderer/src/ui/hud/sights'
import { dashboardAt, standInForTheBrowser } from './dashboardRecorder'
import type { Drawn } from './dashboardRecorder'

let putBack = (): void => undefined
test.beforeAll(() => {
  putBack = standInForTheBrowser()
})
test.afterAll(() => putBack())

const LARGER = DISPLAY_MODES.filter((mode) => mode !== FRONT_END_MODE)

/** How far a piece stands from its place at 640x480. */
type Moved = (mode: DisplayMode) => readonly [number, number]

// The five ways `library/dashboard-anchors.md` § The anchors moves a piece.
const topRight: Moved = ({ width }) => [width - 640, 0]
const bottomRight: Moved = ({ width, height }) => [width - 640, height - 480]
const bottomMiddle: Moved = ({ width, height }) => [width / 2 - 320, height - 480]
const middle: Moved = ({ width, height }) => [width / 2 - 320, height / 2 - 240]
// …and the ones of the pieces it does not move itself.
const topMiddle: Moved = ({ width }) => [width / 2 - 320, 0]
const bottomLeft: Moved = ({ height }) => [0, height - 480]
const rightMiddle: Moved = ({ width, height }) => [width - 640, height / 2 - 240]
const nowhere: Moved = () => [0, 0]

interface Piece {
  name: string
  /** Its art on the dashboard, and what of it must be up for the look to count. */
  art: RegExp
  up: string[]
  moved: Moved
  /** What puts it on the screen, at each mode. */
  show?: (mode: DisplayMode) => Partial<HudState>
  open?: (hud: Hud) => void
}

const pig = (x: number, y: number, depth: number): PigPlate => ({
  x,
  y,
  depth,
  name: 'NOBBY',
  health: 50,
  colour: [10, 20, 30],
  poisoned: false,
  frozen: false,
  swimming: false
})
const number = ({ width, height }: DisplayMode, style: FloatingNumber['style']): FloatingNumber => ({
  x: width / 2,
  y: height / 2,
  value: 25,
  age: 0,
  style
})

const PIECES: Piece[] = [
  {
    // exe: 0x45467C..0x4546C0 — x + (W − 640) on the twelve records. In a big
    // gun, whose range shows two of the stops, and on another side's turn, which
    // sets the range without the menu being shut first.
    name: 'the dial with its face, stops and needle',
    art: /^(ang\d|angpoint|wedge\d|divide\d)$/,
    up: ['ang1', 'ang5', 'angpoint', 'wedge1', 'wedge2', 'divide1', 'divide2'],
    moved: topRight,
    show: () => ({ dial: { skill: SKILL.BAZOOKA, place: DialPlace.BigGun, aim: 200, local: false } })
  },
  {
    // exe: 0x455F1A..0x456006 — off the dial's first record, once it is moved.
    name: 'the icon in the weapon slot',
    art: /^bazooka$/,
    up: ['bazooka'],
    moved: topRight,
    show: () => ({ holding: SKILL.BAZOOKA })
  },
  {
    // exe: 0x4546CC..0x454719.
    name: 'the clock and its digits',
    art: /^(clock\d+|timer\d)$/,
    up: ['clock01', 'clock04', 'timer4', 'timer2'],
    moved: bottomRight
  },
  {
    // exe: 0x454720..0x454785, and the slider's y at 0x45474A..0x45475D.
    name: 'the gauge, its pie and its slider',
    art: /^(newpow\d|powg1|pcpie4)$/,
    up: ['newpow1', 'newpow7', 'powg1', 'pcpie4'],
    moved: bottomMiddle,
    show: () => ({ charge: 0.5, lens: 1 })
  },
  {
    // exe: 0x454641..0x454675.
    name: 'the crosshair of the sights',
    art: /^target$/,
    up: ['target'],
    moved: middle,
    show: () => ({ sights: SightsOverlay.Bars })
  },
  {
    // exe: scanner/chain.md, 0x454597 and 0x4545AC — 110 from the left, 75 up
    // from the bottom.
    name: 'the map',
    art: /^icon(pig|prop)$/,
    up: ['iconpig', 'iconprop'],
    moved: bottomLeft,
    show: () => ({
      eye: { x: 0, z: 0, heading: 0 },
      blips: [
        { x: 0, z: 0, icon: 'iconpig', colour: [255, 255, 255] },
        { x: 4000, z: 4000, icon: 'iconprop', colour: [219, 136, 53] }
      ]
    })
  },
  {
    // exe: skills/menu-draw.md, 0x4592E0..0x459323 and 0x459670..0x4596D9 — off
    // the right edge and the half height.
    name: 'the skill menu',
    art: /^(wepn\d+|rifle|bazooka|select|SMALL|smlfont|smlhalft)$/,
    up: ['wepn01', 'wepn20', 'rifle', 'bazooka', 'select', 'SMALL', 'smlfont', 'smlhalft'],
    moved: rightMiddle,
    open: (hud) =>
      void hud.skills.toggle([
        { skill: SKILL.RIFLE, amount: 5 },
        { skill: SKILL.BAZOOKA, amount: 0 }
      ])
  },
  {
    // exe: 0x45E55C..0x45E596 — the half width −120..+122; its y has no height
    // in it.
    name: 'the briefing bar',
    art: /^(npro\d|BIG)$/,
    up: ['npro3', 'npro4', 'BIG'],
    moved: topMiddle,
    open: (hud) => hud.say('PRESS THE FIRE BUTTON TO BLOW UP THE TARGET ON THE FAR SIDE OF THE HILL '.repeat(3))
  },
  {
    // exe: 0x45EFB3..0x45F03E — off the bar's own left end.
    name: 'the strength strip',
    art: /^(npro\d|fill)$/,
    up: ['npro1', 'npro2', 'fill'],
    moved: topMiddle,
    open: (hud) =>
      hud.strip(() => ({
        sides: [
          { strength: 100, skin: 0 },
          { strength: 60, skin: 1 }
        ],
        scores: null,
        networkGame: false
      }))
  },
  {
    // exe: 0x45F700 — x 10, y 10 + 24 · rank, at every size.
    name: 'the score lines',
    art: /^SMALL$/,
    up: ['SMALL'],
    moved: nowhere,
    open: (hud) =>
      hud.strip(() => ({
        sides: [
          { strength: 100, skin: 0 },
          { strength: 60, skin: 1 }
        ],
        scores: [
          { name: 'TOMMY', score: 3, skin: 0 },
          { name: 'KROOTS', score: 1, skin: 1 }
        ],
        networkGame: false
      }))
  },
  {
    // exe: 0x45BB99 — the half width across, and 0xA0 down whatever the height.
    name: 'the opening card',
    art: /^BIG$/,
    up: ['BIG'],
    moved: topMiddle,
    show: () => ({ title: 'MISSION 01 : THE WAR FOUNDATION' })
  },
  {
    // exe: 0x45B838, 0x45B840 — the point (0x140, 0xF0) written outright, so it
    // stays where it is at 640x480 (docs/facts/exe-fixes.md).
    name: 'the chat line',
    art: /^BIG$/,
    up: ['BIG'],
    moved: nowhere,
    show: () => ({ chatLine: 'GO LEFT...' })
  },
  {
    // exe: 0x454850..0x4548A6 the panel, 0x45AA54 on its words.
    name: 'the pause menu',
    art: /^(pause\d|SMALL|fill)$/,
    up: ['pause1', 'pause8', 'SMALL', 'fill'],
    moved: middle,
    show: () => ({ pause: newPause(1) })
  },
  {
    // exe: 0x45AC5B, 0x45AC6B.
    name: 'ARE YOU SURE',
    art: /^(pause\d|SMALL|fill)$/,
    up: ['pause1', 'pause8', 'SMALL', 'fill'],
    moved: middle,
    show: () => ({ pause: { ...newPause(1), confirming: true } })
  },
  {
    // exe: scanner/plate-spread.md, 0x459D6D..0x459DCC — the box and the pig's
    // square are pixels round the point the pig is drawn at.
    name: 'a name plate, round its pig',
    art: /^(SMALL|iconhart)$/,
    up: ['SMALL', 'iconhart'],
    moved: middle,
    show: ({ width, height }) => ({ pigs: [pig(width / 2, height / 2, 4000)] })
  },
  {
    // exe: 0x45A4CC, 0x45A4E8 — a place over the screen's edge is told by W and H, so
    // the plates of two pigs by the corner part the same way at every size.
    name: 'two plates that would cover each other, by the bottom right corner',
    art: /^(SMALL|iconhart|arrow000)$/,
    up: ['SMALL', 'iconhart', 'arrow000'],
    moved: bottomRight,
    show: ({ width, height }) => ({
      pigs: [pig(width - 60, height - 60, 4000), pig(width - 60, height - 110, 4001)]
    })
  },
  {
    // exe: 0x489DAF..0x489E50 — a digit's size is worked out in pixels from the
    // depth, with neither W nor H in it.
    name: 'the damage and the heal over a pig',
    art: /^(BIG|iconhart)$/,
    up: ['BIG', 'iconhart'],
    moved: middle,
    show: (mode) => ({ numbers: [number(mode, 'damage'), number(mode, 'heal')] })
  }
]

for (const { name, art, up, moved, show, open } of PIECES) {
  test(`${name}: the size of 640x480, against its own anchor`, { tag: '@nodata' }, async () => {
    const at = async (mode: DisplayMode): Promise<Drawn[]> =>
      (await dashboardAt(mode, show ? show(mode) : {}, open)).filter((one) => art.test(one.art))
    const home = await at(FRONT_END_MODE)
    expect(home.map((one) => one.art), 'what is up at 640x480').toEqual(expect.arrayContaining(up))
    for (const mode of LARGER) {
      const [right, down] = moved(mode)
      const there = await at(mode)
      expect(there.map((one) => one.art)).toEqual(home.map((one) => one.art))
      there.forEach((one, index) => {
        const was = home[index]
        const where = `${one.art} at ${mode.width}x${mode.height}`
        // R1 exe: 0x4544E0 — only the place is moved; the size is the record's.
        expect([one.width, one.height].map(Math.round), `the size of ${where}`).toEqual(
          [was.width, was.height].map(Math.round)
        )
        // R2: the anchor beside the piece above.
        expect(one.x - was.x, `${where}, across`).toBeCloseTo(right, 6)
        expect(one.y - was.y, `${where}, down`).toBeCloseTo(down, 6)
      })
    }
  })
}
