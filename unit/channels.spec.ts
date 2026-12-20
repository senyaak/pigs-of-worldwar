// PHASE 002 (domain) — THE CHANNELS: which of the exe's twenty-four a sound
// gets, what it may cut, and what is dropped (audio/channels.ts;
// `anim/audio-events.md` § Where the sound is).

import { test, expect } from '@playwright/test'

import { Pool, createChannels } from '../src/renderer/src/audio/channels'
import type { Channels } from '../src/renderer/src/audio/channels'

interface Sitting {
  over: boolean
  cut: boolean
  done(): boolean
  stop(): void
}

const sitting = (): Sitting => {
  const one: Sitting = { over: false, cut: false, done: () => one.over || one.cut, stop: () => void (one.cut = true) }
  return one
}

const play = (channels: Channels<Sitting>, pool: Pool, priority = 0): { channel: number; sitter: Sitting } | null =>
  channels.seat(pool, priority, sitting)

/** What a play that must have a channel got. */
const seated = (channels: Channels<Sitting>, pool: Pool, priority = 0): { channel: number; sitter: Sitting } => {
  const seat = play(channels, pool, priority)
  if (seat === null) throw new Error('dropped')
  return seat
}

test('R4 the positional channels: 4..11, the first idle one, and the ninth sound is dropped', { tag: '@nodata' }, () => {
  const channels = createChannels<Sitting>()
  // exe: 0x43AA4C..0x43AA59 — channels 4 to 11, taken in order (0x43AA64).
  const took = Array.from({ length: 8 }, () => seated(channels, Pool.World))
  expect(took.map((one) => one.channel)).toEqual([4, 5, 6, 7, 8, 9, 10, 11])
  // exe: 0x43AAF5 — none idle: the new one is dropped, whatever its priority,
  // and nothing sounding is touched.
  let made = 0
  expect(channels.seat(Pool.World, 255, () => (made++, sitting()))).toBeNull()
  expect(made, 'nothing is started').toBe(0)
  expect(took.some((one) => one.sitter.cut)).toBe(false)
  // …and one that has ended makes room.
  took[3].sitter.over = true
  expect(play(channels, Pool.World)?.channel).toBe(7)
})

test('R4 the four kept channels are their own', { tag: '@nodata' }, () => {
  const channels = createChannels<Sitting>()
  // exe: 0x43AA36..0x43AA45 — argument 5 at −1: channels 0 to 3.
  expect(Array.from({ length: 4 }, () => play(channels, Pool.Kept)?.channel)).toEqual([0, 1, 2, 3])
  expect(play(channels, Pool.Kept)).toBeNull()
  expect(play(channels, Pool.World)?.channel).toBe(4)
})

test('R4 the 2D ring: twelve at once, and the thirteenth takes the oldest\'s place', { tag: '@nodata' }, () => {
  const channels = createChannels<Sitting>()
  // exe: 0x43AA22..0x43AA30 — channels 12 to 23.
  const took = Array.from({ length: 12 }, () => seated(channels, Pool.Ring))
  expect(took.map((one) => one.channel)).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23])
  // exe: 0x43AB18 — what is there is stopped first; 0x43AEF2..0x43AF11 — the
  // cursor has stepped past the last and wrapped to 12.
  expect(seated(channels, Pool.Ring).channel).toBe(12)
  expect(took.map((one) => one.sitter.cut)).toEqual([true, ...Array.from({ length: 11 }, () => false)])
  // A positional sound never touches it.
  expect(play(channels, Pool.World)?.channel).toBe(4)
  expect(took[1].sitter.cut).toBe(false)
})

test('R4 the ring goes round: an idle channel behind the cursor waits its turn', { tag: '@nodata' }, () => {
  const channels = createChannels<Sitting>()
  const first = seated(channels, Pool.Ring)
  first.sitter.over = true
  // exe: 0x43AAB9 — the search starts at the cursor and not at 12.
  expect(seated(channels, Pool.Ring).channel).toBe(13)
})

test('R4 a sound of higher priority is passed over, and twelve of them drop the new one', { tag: '@nodata' }, () => {
  const channels = createChannels<Sitting>()
  const high = seated(channels, Pool.Ring, 1)
  for (let i = 0; i < 11; i++) seated(channels, Pool.Ring)
  // exe: 0x43AAA9..0x43AAEB — the priority on the channel above the new one's
  // own: the next is tried.
  expect(seated(channels, Pool.Ring).channel).toBe(13)
  expect(high.sitter.cut).toBe(false)
  // …an equal one is not above it.
  for (let i = 0; i < 10; i++) seated(channels, Pool.Ring)
  expect(seated(channels, Pool.Ring, 1).channel).toBe(12)
  expect(high.sitter.cut).toBe(true)
  const full = createChannels<Sitting>()
  const held = Array.from({ length: 12 }, () => seated(full, Pool.Ring, 1))
  // exe: 0x43AAF5 — twelve tries and no taker.
  expect(play(full, Pool.Ring)).toBeNull()
  expect(held.some((one) => one.sitter.cut)).toBe(false)
  // exe: 0x43C8E0 — a channel released holds priority 0 again.
  held[5].sitter.over = true
  expect(play(full, Pool.Ring)?.channel).toBe(17)
})
