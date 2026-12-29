// PHASE 002 (audio) — what comes down at the top of a turn is heard as: the
// aeroplane alone for a crate, one of the four event stings for a pig from off the
// field (#1666). The battle's own sound domain on a bus, over a stand-in context.
//
// `[exe]` `objects/pickup-turn.md`, `anim/cd-music.md` § Every play: of the callers
// of the clip player 0x43B4C0 one is in the walk that brings things down, 0x49742F,
// in its half over the pigs; the crate's release 0x466010 plays the plane (0x46606B).

import { expect, test } from '@playwright/test'

// The stand-in context, before anything that plays.
import './standInAudio'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { createBattleSound } from '../src/renderer/src/audio/battleSound'

interface MusicConsole {
  now(): { played: number[] }
  started(): Promise<void>
}

/** The clips the music is asked for on `event`. */
const playedOn = async (event: BattleEvent): Promise<number[]> => {
  const host = globalThis as unknown as { window?: unknown }
  const pow: { music?: MusicConsole } = {}
  host.window = {
    pow,
    api: {
      loadSound: () => Promise.resolve({ ok: true, data: new ArrayBuffer(8) }),
      // The bank of effects never arrives: nothing here is about it.
      loadSoundBank: () => new Promise<never>(() => {})
    }
  }
  const bus = createBus()
  const sound = createBattleSound(bus, { instructor: () => false })
  try {
    if (pow.music === undefined) throw new Error('the battle put no music on the console')
    bus.emit(event)
    await pow.music.started()
    return pow.music.now().played
  } finally {
    sound.dispose()
    delete host.window
  }
}

test('R3 a crate coming down plays no music', { tag: '@nodata' }, async () => {
  expect(await playedOn({ kind: 'crateSent', id: 1 })).toEqual([])
})

test('R3 a pig coming in from off the field plays an event sting', { tag: '@nodata' }, async () => {
  const played = await playedOn({ kind: 'arrived', pig: 1 })
  expect(played).toHaveLength(1)
  // exe: 0x497428..0x49742B — `rand() & 3` and 0x18.
  expect([24, 25, 26, 27]).toContain(played[0])
})
