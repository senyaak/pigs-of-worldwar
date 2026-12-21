// A NETWORK BATTLE'S RECORDS (#718 R2, R5): one record a frame, every third
// sent with the last fifteen, the flush at the end of a turn, and the
// receiver's reckoning of what it missed.
//
// Sources, in the disasm repo: `frontend/network-messages.md` § The send and
// `frontend/network-battle-sync.md` § The acting side's input (the sender
// 0x4611B9..0x46122B, the flush 0x461169..0x461195, the receiver 0x4614F0 read
// whole to 0x461636, the ring 0x48CE70 / 0x48CE00).

import { test, expect } from '@playwright/test'

import {
  Acting,
  FIRST_SEQUENCE,
  RECORDS_A_MESSAGE,
  RECORD_SLOTS,
  flushRecords,
  freshSender,
  putRecord,
  takeRecords
} from '../src/lib/game/network/records'
import type { RecordBlock, RecordSender } from '../src/lib/game/network/records'
import { RING_ENTRIES, freshRing, ringEmpty, ringPut, ringTake } from '../src/lib/game/network/ring'

/** The sender's place in the players. */
const SENDER = 1

/** Every block a sender sends for `entries`, in order. */
const sendAll = (sender: RecordSender<number>, entries: number[]): RecordBlock<number>[] =>
  entries.flatMap((entry) => {
    const block = putRecord(sender, SENDER, entry)
    return block === null ? [] : [block]
  })

/** What a receiver that hears `blocks` in order puts in its ring, from `last`. */
const receiveAll = (blocks: RecordBlock<number>[], last: number, acting: Acting): { pushed: number[]; last: number; departed: boolean } => {
  const pushed: number[] = []
  let departed = false
  for (const block of blocks) {
    const taken = takeRecords(block, last, acting)
    pushed.push(...taken.push.map((record) => record.entry))
    last = taken.last
    departed ||= taken.departed
  }
  return { pushed, last, departed }
}

test.describe('the sender', () => {
  test('R2: a battle\'s first record is number 1, and one message in three goes out', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    // exe: 0x461980 — `[net+0x4A4]` = 1 for every battle (0x461920).
    expect(FIRST_SEQUENCE).toBe(1)
    // exe: 0x4611B9..0x4611CB — the count runs 0, 1, 2 and wraps; the record
    // that brings it back to 0 sends (0x461283..0x4612A3).
    expect(RECORDS_A_MESSAGE).toBe(3)
    expect(putRecord(sender, SENDER, 10)).toBeNull()
    expect(putRecord(sender, SENDER, 11)).toBeNull()
    const block = putRecord(sender, SENDER, 12)
    expect(block).not.toBeNull()
    if (block === null) return
    // exe: 0x4611D5 — the block names the newest slot; 0x4611E0..0x4611FB
    // numbers each record and counts the number up; 0x461201 the position.
    expect(block.newest).toBe(2)
    expect(block.slots.slice(0, 3)).toEqual([
      { sequence: 1, position: SENDER, entry: 10 },
      { sequence: 2, position: SENDER, entry: 11 },
      { sequence: 3, position: SENDER, entry: 12 }
    ])
  })

  test('R2: the slots are fifteen and wrap', { tag: '@nodata' }, () => {
    // exe: 0x461211..0x461229 — `[0x51D7A0]` counts to 0xF and goes back to 0.
    expect(RECORD_SLOTS).toBe(15)
    const sender = freshSender<number>()
    const blocks = sendAll(sender, Array.from({ length: 18 }, (_, at) => at))
    const last = blocks[blocks.length - 1]
    expect(last.newest).toBe(2)
    expect(last.slots[2]).toEqual({ sequence: 18, position: SENDER, entry: 17 })
    expect(last.slots[3]).toEqual({ sequence: 4, position: SENDER, entry: 3 })
  })

  test('R5: the flush sends what is held and restarts the slot index while the numbers run on', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    sendAll(sender, [0, 1, 2, 3])
    const flushed = flushRecords(sender, false)
    // exe: 0x461169..0x46118C — records held: the block goes out, the newest
    // still named.
    expect(flushed).not.toBeNull()
    if (flushed === null) return
    expect(flushed.slots[flushed.newest]).toEqual({ sequence: 4, position: SENDER, entry: 3 })
    // exe: 0x46118F..0x461195 — the count and the slot index both to 0;
    // 0x4611FB — the number counts on.
    expect(sender.count).toBe(0)
    expect(sender.slot).toBe(0)
    expect(sender.sequence).toBe(5)
    // …and with nothing held, nothing goes out, the slot still restarted.
    sendAll(sender, [4, 5, 6])
    expect(flushRecords(sender, false)).toBeNull()
  })

  test('R5: the patch keeps the slot index going', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    sendAll(sender, [0, 1, 2, 3])
    flushRecords(sender, true)
    // exe-fix: the count to 0 (0x46118F) and the slot index left alone.
    expect(sender.count).toBe(0)
    expect(sender.slot).toBe(4)
  })
})

test.describe('the receiver', () => {
  test('R2: every record heard in order is put in, once, whoever the messages carry', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    const entries = Array.from({ length: 40 }, (_, at) => 100 + at)
    const blocks = sendAll(sender, entries.slice(0, 20))
    const flushed = flushRecords(sender, false)
    if (flushed !== null) blocks.push(flushed)
    blocks.push(...sendAll(sender, entries.slice(20)))
    // exe: 0x461544..0x4615DF — from the slot of the one expected,
    // `[net+0x30C + 4·pos]` + 1 (0x461517..0x461522), to the newest.
    const heard = receiveAll(blocks, 0, Acting.Remote)
    expect(heard.pushed).toEqual(entries.slice(0, 38))
    expect(heard.departed).toBe(false)
  })

  test('R2: the newest alone expected is put in only while another machine\'s side acts', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    sendAll(sender, [0, 1, 2])
    putRecord(sender, SENDER, 3)
    const flushed = flushRecords(sender, false)
    if (flushed === null) throw new Error('a record was held')
    // exe: 0x4615F8..0x46161C — expected == newest: pushed and kept with the
    // acting side of kind 1, dropped and not kept otherwise.
    expect(takeRecords(flushed, 3, Acting.Remote)).toEqual({ position: SENDER, push: [flushed.slots[3]], last: 4, departed: false })
    expect(takeRecords(flushed, 3, Acting.Other)).toEqual({ position: SENDER, push: [], last: 3, departed: false })
    // exe: 0x461523..0x461533 — with nobody acting, nothing.
    expect(takeRecords(flushed, 3, Acting.Nobody).push).toEqual([])
  })

  test('R2: a repeat is dropped', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    const [first] = sendAll(sender, [0, 1, 2])
    // exe: 0x461567 — the expected number past the newest's.
    expect(takeRecords(first, 3, Acting.Remote)).toEqual({ position: SENDER, push: [], last: 3, departed: false })
  })

  test('R2: more than fifteen missed takes the acting side as departed', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    const blocks = sendAll(sender, Array.from({ length: 33 }, (_, at) => at))
    // exe: 0x461544..0x46155A — the reckoned slot negative after adding 15,
    // 1 − 33 + 2 + 15: 0x4616B0 on the acting side.
    const taken = takeRecords(blocks[blocks.length - 1], 0, Acting.Remote)
    expect(taken.departed).toBe(true)
    expect(taken.push).toEqual([])
  })

  test('R5: a receiver that missed the flush replays stale records', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    // Twenty records: six messages, the last two records held.
    const before = sendAll(sender, Array.from({ length: 20 }, (_, at) => at))
    const heard = receiveAll(before, 0, Acting.Remote)
    expect(heard.last).toBe(18)
    // The flush is missed; the next turn's first message is heard.
    flushRecords(sender, false)
    const [next] = sendAll(sender, [20, 21, 22])
    const taken = takeRecords(next, heard.last, Acting.Remote)
    // exe: 0x461544..0x46154F — 19 − 23 + 2 + 15 = slot 13, which holds
    // record 14 of the turn before (written before the restart, 0x461195):
    // 14, 15 and then 21, 22, 23 by slot: 14 and 15 stale, 19 and 20 never.
    expect(taken.push.map((record) => record.sequence)).toEqual([14, 15, 21, 22, 23])
    expect(taken.departed).toBe(false)
  })

  test('R5: with the patch, the same miss replays nothing stale', { tag: '@nodata' }, () => {
    const sender = freshSender<number>()
    const before = sendAll(sender, Array.from({ length: 20 }, (_, at) => at))
    const heard = receiveAll(before, 0, Acting.Remote)
    flushRecords(sender, true)
    const [next] = sendAll(sender, [20, 21, 22])
    // exe-fix: consecutive numbers stay in consecutive slots, so the reckoning
    // finds 19 and 20 in the block, which carries the last fifteen.
    expect(takeRecords(next, heard.last, Acting.Remote).push.map((record) => record.sequence)).toEqual([19, 20, 21, 22, 23])
  })
})

test.describe('the ring', () => {
  test('R2: entries come out in order, and an empty ring answers nothing', { tag: '@nodata' }, () => {
    const ring = freshRing<number>()
    // exe: 0x48CE08..0x48CE1B — the pop of an empty ring.
    expect(ringTake(ring)).toBeNull()
    ringPut(ring, 1)
    ringPut(ring, 2)
    expect([ringTake(ring), ringTake(ring), ringTake(ring)]).toEqual([1, 2, null])
  })

  test('R2: the write wraps at 0x800 with no test against the read', { tag: '@nodata' }, () => {
    // exe: 0x48CED7 — the write index wraps at 0x800; 0x48CE70 never reads the
    // read index.
    expect(RING_ENTRIES).toBe(0x800)
    const ring = freshRing<number>()
    for (let at = 0; at < RING_ENTRIES; at++) ringPut(ring, at)
    // 0x800 entries ahead of the read: the write is on it, and the ring reads
    // as empty (0x48CE14).
    expect(ringEmpty(ring)).toBe(true)
  })
})
