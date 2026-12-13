// PHASE 002 (domain) — WHOSE TURN steps the MUSIC: the computer's, never a
// human's. Pure: which set and which clip, no audio context and no install.
//
// The read is `speech/pigs.md` § The MUSIC with `army/team-kind.md`: each of
// the three start-of-turn sites (0x491240, 0x490DD5, 0x48FC43) plays only when
// the acting side answers 2 to `[vtbl+0x18]`, and 2 is the computer's kind
// (0 the local human, 1 a remote one).

import { test, expect } from '@playwright/test'

import { createMusic, turnMusic } from '../src/renderer/src/audio/music'

/** Side 0 British, side 1 American, by NATION index (lib/game/nations.ts). */
const NATIONS = [0, 2]

test('#457 R2 the music steps only on the computer\'s turn', { tag: '@nodata' }, () => {
  // exe: speech/pigs.md § The MUSIC, 0x491208, 0x490D9D, 0x48FC12 — `cmp eax, 2`
  // on the acting side's kind; army/team-kind.md — 2 is the computer. A
  // human's turn (kind 0 or 1) asks for no music at all…
  expect(turnMusic({ player: 0, computer: false }, NATIONS)).toBeNull()
  expect(turnMusic({ player: 1, computer: false }, NATIONS)).toBeNull()
  // …and the computer's steps its own side's set. exe: speech/pigs.md § The
  // LANGUAGE is the SKIN — `Team::SkinOf` 0x4508E0 takes nation 2, American,
  // to skin 1, whose set is clips 4..7.
  expect(turnMusic({ player: 1, computer: true }, NATIONS)).toEqual({ side: 1, skin: 1 })
  expect(turnMusic({ player: 0, computer: true }, NATIONS)).toEqual({ side: 0, skin: 0 })
})

test('#457 R2 the computer\'s turns walk its four in order, one a turn', { tag: '@nodata' }, () => {
  // The track is fetched through the preload's `loadSound`. Here it never
  // arrives, so nothing is decoded or played and only what was asked is kept.
  const host = globalThis as unknown as { window?: unknown }
  host.window = { api: { loadSound: () => new Promise<never>(() => {}) } }
  try {
    const music = createMusic()
    const turns = [
      { player: 0, computer: false },
      { player: 1, computer: true },
      { player: 0, computer: false },
      { player: 1, computer: true }
    ]
    for (const turn of turns) {
      const steps = turnMusic(turn, NATIONS)
      if (steps) music.turn(steps.side, steps.skin)
    }
    // exe: speech/pigs.md § The MUSIC, 0x491227..0x49125B — clip counter +
    // 4·set, then the counter steps 0..3 with wrap: the American computer's
    // two turns are clips 4 and 5, and the human's two turns add nothing.
    expect(music.played()).toEqual([4, 5])
    music.dispose()
  } finally {
    delete host.window
  }
})
