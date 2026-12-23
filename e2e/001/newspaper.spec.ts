// PHASE 001 (frame) — THE NEWSPAPER as it lands on the canvas.
//
// What the exe does to the page (`pigmap/notes.md` § The NEWSPAPER, 0x45C700):
// the OWN nation's front page blitted opaque (flags 0, 0x45CAA6), then the
// story and the photo blitted with DDBLT_KEYSRC (flags 0x8000, 0x45CACD and
// 0x45CAF3). Both were loaded by 0x44D9C0 with its second argument 1
// (0x45C8E3, 0x45C902), which sets the source key through 0x44B170 with the
// colour -1 — and 0x44B070 handed -1 sets no pixel and reads the surface's
// FIRST pixel back as the key. So each block keys out its own top-left
// texel's colour: the red field both ship on (252,3,15 behind the stories,
// 255,0,0 behind the photos and text26 — measured). No tint anywhere: no
// nation colour reaches the page.
//
// Play saw the field instead: "газеты кстати както странно красятся - у меня
// красныйм хотя я за синим" — two red blocks on a BLUE player's page, because
// the blocks were punched on magenta, which neither carries.

import { expect } from '@playwright/test'

import { test } from '../app'
import { expectPaper } from '../paper'
import { FRONT_PAGES, paperFor } from '../../src/lib/game/newspaper'
import { skinOf } from '../../src/lib/game/nations'

type Pow = {
  paper?: {
    open(nation: number, lost: number, points: number, position: number, mapId: number): void
  }
}

// The two BLUE nations of the map's colours (0x4D34E0 in ART order: American
// 8FACD4, French 6E7DC3; `pigmap/notes.md`) — as SELECT TEAM numbers them
// (docs/facts/nations.md): 1 French, 2 American.
for (const [nation, label] of [
  [1, 'French'],
  [2, 'American']
] as const) {
  test(`the ${label} (blue) player's paper is the page untinted, its blocks keyed on their corner`, async ({
    app
  }) => {
    const { page } = app
    // A flawless win at position 2 on a map with no special page: photo 1,
    // story 1 + 2 mod 4 (lib/game/newspaper.ts, 0x45CB68).
    const win = { lost: 0, points: 2, position: 2, mapId: 25 }
    const sheet = paperFor(win.lost, win.points, win.position, win.mapId)
    const story = `text${sheet.story}`
    const photo = `pic${String(sheet.photo).padStart(2, '0')}`
    const front = FRONT_PAGES[skinOf(nation)]
    expect(front).toBe(label.toLowerCase())

    await page.evaluate(
      ({ nation, win }) => {
        const pow = (window as unknown as { pow: Pow }).pow
        if (!pow.paper) throw new Error('no pow.paper')
        pow.paper.open(nation, win.lost, win.points, win.position, win.mapId)
      },
      { nation, win }
    )
    await expectPaper(page, front, sheet)

    expect(app.errors()).toEqual([])
  })
}
