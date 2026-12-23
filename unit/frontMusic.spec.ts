// PHASE 002 (domain) — THE FRONT END'S MUSIC: Track02 on the menus and the
// debrief, and the keeper that brings it back. Pure: which cue each arrival
// and each menu frame asks for, no audio context and no install.
//
// The read is `anim/cd-music.md` § Every play and § The level, with the
// keeper's count in `scale/frontend-frame-rate.md` and its frame in
// `library/window-focus.md` § 0x4274D5.

import { test, expect } from '@playwright/test'

import {
  DEBRIEF_LEVEL,
  FRONT_LEVEL,
  FRONT_TRACK,
  KEEPER_RESTART,
  MusicAct,
  MusicStage,
  cueOnArrival,
  keeperPass
} from '../src/lib/game/frontMusic'
import type { MusicCue } from '../src/lib/game/frontMusic'
import { trackFile } from '../src/renderer/src/audio/cdPlayer'

// exe: anim/cd-music.md § Every play — every front-end site asks 0x43C5F0(2, 3),
// and an MCI play stops at the start of `to` (0x45FB10): Track02 alone.
const TRACK02 = { act: MusicAct.Play, track: 2, level: 60 } as const
// exe: § The level — the front end's main plays on the engine it built just
// before (0x426D1E, 0x426D36), the keeper on the one in use (0x427588).
const OPENING = { ...TRACK02, newEngine: true } as const
const KEPT = { ...TRACK02, newEngine: false } as const

/** Run the keeper `passes` menu frames from `count`, every one with the same
 * `quiet`; the cues it asked for, by the pass (1-based) that asked. */
function run(count: number, passes: number, quiet: (pass: number) => boolean): { count: number; cues: [number, MusicCue][] } {
  const cues: [number, MusicCue][] = []
  let at = count
  for (let pass = 1; pass <= passes; pass++) {
    const step = keeperPass(at, quiet(pass))
    at = step.count
    if (step.cue.act !== MusicAct.None) cues.push([pass, step.cue])
  }
  return { count: at, cues }
}

test('#692 the front end\'s track is Track02', { tag: '@nodata' }, () => {
  // exe: anim/cd-music.md § Every play — `push 2` at 0x426D30, 0x427586 and
  // 0x48491D; the shim's `%s\Track%02d.ogg` (§ The Steam build's winmm.dll).
  expect(FRONT_TRACK).toBe(2)
  expect(trackFile(FRONT_TRACK)).toBe('MUSIC/Track02.ogg')
})

test('#692 R1 the front end opening plays Track02 at 60', { tag: '@nodata' }, () => {
  // exe: anim/cd-music.md § Every play — 0x426D36 in the front end's main
  // 0x426CE0, then 0x43C720(0x3C) at 0x426D43: level 60.
  expect(FRONT_LEVEL).toBe(60)
  // At the launch the main opens on the title screen (0x427299,
  // frontend/title-screen.md), after the play: the piece is under the title.
  expect(cueOnArrival(null, MusicStage.Title)).toEqual(OPENING)
  expect(cueOnArrival(MusicStage.Elsewhere, MusicStage.Title)).toEqual(OPENING)
  // A spec's launch, with no cold start, opens straight on a record.
  expect(cueOnArrival(null, MusicStage.Record)).toEqual(OPENING)
  // Back from every battle: the main is entered again at 0x47E82E, after the
  // load picture — from the load screen, a film or a results page.
  expect(cueOnArrival(MusicStage.Elsewhere, MusicStage.Record)).toEqual(OPENING)
  // Moving between records, or off the title onto the main menu, is inside
  // the one call of 0x426CE0: no new play, the piece runs on.
  expect(cueOnArrival(MusicStage.Record, MusicStage.Record)).toEqual({ act: MusicAct.None })
  expect(cueOnArrival(MusicStage.Title, MusicStage.Record)).toEqual({ act: MusicAct.None })
})

test('#692 R2 a piece that ended is played again within 200 menu frames', { tag: '@nodata' }, () => {
  // exe: anim/cd-music.md § Every play, 0x427502..0x427595 — one count a pass,
  // and at 200 (0x42753B) the count goes back to 0 (0x42754D) and, with no
  // track playing (0x43C770) and no line up (0x43BB10), 0x43C5F0(2, 3) between
  // two 0x43C720(0x3C) (0x427575..0x427595).
  expect(KEEPER_RESTART).toBe(200)
  // The piece still playing: 200 passes, and nothing but the count's wrap.
  const playing = run(0, 200, () => false)
  expect(playing).toEqual({ count: 0, cues: [] })
  // It ended at pass 150 of a count from 0: from 100 on a silent disc is
  // stopped and closed every pass (0x427508..0x427536, 0x43C680 — nothing
  // left to cut), and the 200th pass plays it again at 60.
  const ended = run(0, 200, (pass) => pass >= 150)
  expect(ended.cues.filter(([, cue]) => cue.act === MusicAct.Stop).map(([pass]) => pass)).toEqual(
    Array.from({ length: 50 }, (_, at) => 150 + at).filter((pass) => pass < 200)
  )
  expect(ended.cues.at(-1)).toEqual([200, KEPT])
  expect(ended.count).toBe(0)
  // The worst case: it ends right after a wrap and waits the full 200.
  const late = run(0, 200, (pass) => pass >= 1)
  expect(late.cues.filter(([, cue]) => cue.act === MusicAct.Play)).toEqual([[200, KEPT]])
  // Before 100 a silent disc is left alone: no stop on passes 1..99.
  expect(late.cues.filter(([pass, cue]) => cue.act === MusicAct.Stop && pass < 100)).toEqual([])
})

test('#692 R2 the count carries on where the last visit left it', { tag: '@nodata' }, () => {
  // exe: the count is `[0x51A5D0]`, a global only the keeper writes (`refs
  // 51A5D0`: 0x427503, 0x42750C, 0x42753D, 0x42754F) — nothing resets it when
  // the front end opens. From 190, the tenth pass is the restart.
  const resumed = run(190, 10, () => true)
  expect(resumed.cues.at(-1)).toEqual([10, KEPT])
})

test('#692 R3 a speech line holds the keeper off, and it comes back after the line', { tag: '@nodata' }, () => {
  // exe: frontend/help-box.md § The hint — the squad screen's promotion hint
  // stops the music (0x43C680 at 0x42CD4A) and speaks sergeant section 21
  // (0x42CD5E); the keeper's two arms both ask 0x43BB10, the line test, and do
  // nothing while it answers (0x42752E, 0x42756D). A line that outlasts the
  // 200th pass costs that restart; the next 200 brings the piece back.
  const speaking = (pass: number): boolean => pass < 250
  const withLine = run(0, 400, (pass) => !speaking(pass))
  expect(withLine.cues.filter(([, cue]) => cue.act === MusicAct.Play)).toEqual([[400, KEPT]])
  // Under the line nothing at all is asked: no stop either.
  expect(withLine.cues.filter(([pass]) => pass < 250)).toEqual([])
})

test('#692 R4 the debrief plays Track02 again at 100, won or lost', { tag: '@nodata' }, () => {
  // exe: anim/cd-music.md § Every play — 0x48491F in the debrief page
  // 0x4845E0 on every entry (no jump in 0x4845E0..0x484913 passes it), and no
  // level set after it: the play's own 100 (0x43C655..0x43C657). The page is
  // the same for a win and a loss, so the cue does not ask which.
  expect(DEBRIEF_LEVEL).toBe(100)
  // The page is before the battle's engine is freed (0x47E6DA), so it is the
  // battle's it plays on.
  const debrief = { act: MusicAct.Play, track: 2, level: 100, newEngine: false }
  expect(cueOnArrival(MusicStage.Elsewhere, MusicStage.Debrief)).toEqual(debrief)
  expect(cueOnArrival(MusicStage.Record, MusicStage.Debrief)).toEqual(debrief)
  // The newspaper comes before the battle's manager is freed (0x47E68E, then
  // 0x439A20 at 0x47E6DA): the piece plays on under it…
  expect(cueOnArrival(MusicStage.Debrief, MusicStage.Paper)).toEqual({ act: MusicAct.None })
  // …and the free stops it (0x439A25..0x439A33) before the films and the load
  // picture.
  expect(cueOnArrival(MusicStage.Paper, MusicStage.Elsewhere)).toEqual({ act: MusicAct.Stop })
  expect(cueOnArrival(MusicStage.Debrief, MusicStage.Elsewhere)).toEqual({ act: MusicAct.Stop })
})

test('#692 R5 leaving the front end for a battle stops its music', { tag: '@nodata' }, () => {
  // exe: anim/unbanked-sounds.md — the front end frees its manager on both its
  // exits (0x426CA0 at 0x42732C and 0x427350), and the destructor stops a
  // playing disc and closes it (anim/cd-music.md § The level, 0x439A25..
  // 0x439A33). The battle's own music (audio/music.ts) is a separate player.
  expect(cueOnArrival(MusicStage.Record, MusicStage.Elsewhere)).toEqual({ act: MusicAct.Stop })
  expect(cueOnArrival(MusicStage.Title, MusicStage.Elsewhere)).toEqual({ act: MusicAct.Stop })
})
