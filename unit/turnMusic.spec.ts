// PHASE 002 (domain) — WHOSE TURN steps the MUSIC: the computer's, never a
// human's. Pure: which set and which clip, no audio context and no install.
//
// The read is `speech/pigs.md` § The MUSIC with `army/team-kind.md`: each of
// the three start-of-turn sites (0x491240, 0x490DD5, 0x48FC43) plays only when
// the acting side answers 2 to `[vtbl+0x18]`, and 2 is the computer's kind
// (0 the local human, 1 a remote one).

import { test, expect } from '@playwright/test'

import { createMusic, turnMusic } from '../src/renderer/src/audio/music'

/** A pig's origin, by NATION index (lib/game/nations.ts). */
const BRITISH = 0
const AMERICAN = 2
const RUSSIAN = 3

test('#457 R2 the music steps only on the computer\'s turn', { tag: '@nodata' }, () => {
  // exe: speech/pigs.md § The MUSIC, 0x491208, 0x490D9D, 0x48FC12 — `cmp eax, 2`
  // on the acting side's kind; army/team-kind.md — 2 is the computer. A
  // human's turn (kind 0 or 1) asks for no music at all…
  expect(turnMusic({ player: 0, computer: false, origin: BRITISH })).toBeNull()
  expect(turnMusic({ player: 1, computer: false, origin: AMERICAN })).toBeNull()
  // …and the computer's steps its side's counter in the acting pig's own set.
  // exe: speech/pigs.md § The LANGUAGE is the SKIN — `Team::SkinOf` 0x4508E0
  // takes nation 2, American, to skin 1, whose set is clips 4..7.
  expect(turnMusic({ player: 1, computer: true, origin: AMERICAN })).toEqual({ side: 1, skin: 1 })
  expect(turnMusic({ player: 0, computer: true, origin: BRITISH })).toEqual({ side: 0, skin: 0 })
})

/** The clips these turns ask for. */
const clipsOf = (turns: Parameters<typeof turnMusic>[0][]): number[] => {
  // The track is fetched through the preload's `loadSound`. Here it never
  // arrives, so nothing is decoded or played and only what was asked is kept.
  const host = globalThis as unknown as { window?: unknown }
  host.window = { api: { loadSound: () => new Promise<never>(() => {}) } }
  try {
    const music = createMusic()
    for (const turn of turns) {
      const steps = turnMusic(turn)
      if (steps) music.turn(steps.side, steps.skin)
    }
    const played = music.played()
    music.dispose()
    return played
  } finally {
    delete host.window
  }
}

test('#457 R2 the computer\'s turns walk its four in order, one a turn', { tag: '@nodata' }, () => {
  // exe: speech/pigs.md § The MUSIC, 0x491227..0x49125B — clip counter +
  // 4·set, then the counter steps 0..3 with wrap: the American computer's
  // two turns are clips 4 and 5, and the human's two turns add nothing.
  const human = { player: 0, computer: false, origin: BRITISH }
  const american = { player: 1, computer: true, origin: AMERICAN }
  expect(clipsOf([human, american, human, american])).toEqual([4, 5])
})

test('#704 the set is the acting pig\'s own, the counter its side\'s', { tag: '@nodata' }, () => {
  // exe: 0x49122E — the set is `[pig+0x1E9]`, the skin of the nation the pig's
  // name comes from, so a side of mixed pigs changes set from turn to turn
  // (army/final-army.md § 4) while `[game+0x106]` of the side counts on
  // (0x491227). Russian is skin 4, clips 16..19; American skin 1, clips 4..7.
  const from = (origin: number) => ({ player: 1, computer: true, origin })
  expect(clipsOf([from(RUSSIAN), from(AMERICAN), from(RUSSIAN)])).toEqual([16, 5, 18])
})
