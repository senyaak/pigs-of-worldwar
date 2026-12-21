// A NETWORK BATTLE'S WAITS (#718 R1, R3, R4): the start's handshake and its
// 61 seconds, a step's wait on a slow link, and the list of who has left.
//
// Sources, in the disasm repo: `frontend/network-battle-sync.md` § The start
// (0x47F986..0x47F9D9, 0x461640), § The remote clock (0x48CEF0 read whole to
// 0x48CFE7) and § A player who leaves (0x461850, 0x4618B0, 0x461800).

import { test, expect } from '@playwright/test'

import { START_WAIT_SECONDS, freshStartWait, heardFrom, startGivenUp } from '../src/lib/game/network/startWait'
import { DEPART_AFTER_MS, LEAVERS_AFTER_MS, StallStep, freshStall, stallStep } from '../src/lib/game/network/stall'
import { listLeaver, takeLeavers } from '../src/lib/game/network/leavers'
import { createNetBattle, heardHere, heardLeft, leavePortOf, sideOfId } from '../src/lib/game/network/netBattle'

test.describe('the start', () => {
  test('R1: the battle gives up at 61 whole seconds', { tag: '@nodata' }, () => {
    // exe: 0x47F9C9 — `(now − start) / 1000` toward zero, `cmp edx, 0x3C; jg`.
    expect(START_WAIT_SECONDS).toBe(60)
    expect(startGivenUp(0, 60_999)).toBe(false)
    expect(startGivenUp(0, 61_000)).toBe(true)
  })

  test('R1: everyone is in once every other machine has said HERE, the first of each counted', { tag: '@nodata' }, () => {
    const wait = freshStartWait(3)
    // exe: 0x460C68..0x460C74 — `[net+0x4B0]` = count − 1.
    expect(wait.left).toBe(2)
    heardFrom(wait, 1)
    // exe: 0x4610C1..0x4610DD — only the first type 2 from a position goes to
    // 0x461640.
    heardFrom(wait, 1)
    expect(wait.everyoneIn).toBe(false)
    heardFrom(wait, 2)
    // exe: 0x461654 — each heard player's byte +0x1B set; 0x46169C — at 0,
    // `[net+0x438]` = 1.
    expect(wait.heard.slice(0, 3)).toEqual([false, true, true])
    expect(wait.everyoneIn).toBe(true)
  })

  test('R1: a machine\'s own HERE is not counted', { tag: '@nodata' }, () => {
    // The relay hands every message to the others alone; a machine's own id
    // is passed over here too.
    const net = createNetBattle<number>([1, 2], 2)
    heardHere(net, 2)
    expect(net.start.everyoneIn).toBe(false)
    heardHere(net, 1)
    expect(net.start.everyoneIn).toBe(true)
  })
})

test.describe('a step with nothing to run on', () => {
  test('R3: past 5 seconds the leavers are handled once, and the wait starts again', { tag: '@nodata' }, () => {
    // exe: 0x48CF5F — `cmp eax, 0x1388; jbe`: 5000 is not past.
    expect(LEAVERS_AFTER_MS).toBe(5000)
    const stall = freshStall(1000)
    expect(stallStep(stall, 6000)).toBe(StallStep.Wait)
    // exe: 0x48CF6C..0x48CF75 — 0x4618B0, `t` = now, done.
    expect(stallStep(stall, 6001)).toBe(StallStep.Leavers)
    expect(stall).toEqual({ since: 6001, leaversDone: true })
    expect(stallStep(stall, 12_000)).toBe(StallStep.Wait)
  })

  test('R3: 10 seconds after that the acting side is taken as departed: 15 in all', { tag: '@nodata' }, () => {
    // exe: 0x48CF7B — `cmp eax, 0x2710; ja`: 10000 is not past.
    expect(DEPART_AFTER_MS).toBe(10_000)
    const stall = freshStall(0)
    stallStep(stall, 5001)
    expect(stallStep(stall, 15_001)).toBe(StallStep.Wait)
    // exe: 0x48CFBB — 0x4616B0 on the acting side.
    expect(stallStep(stall, 15_002)).toBe(StallStep.Depart)
  })
})

test.describe('who has left', () => {
  test('R4: an id is listed once, and not once the game is over', { tag: '@nodata' }, () => {
    const list: number[] = []
    listLeaver(list, 3, false)
    // exe: 0x461881..0x461890 — an id already there is not added again.
    listLeaver(list, 3, false)
    // exe: 0x461857..0x46186F — modes 2 and 18 add nothing.
    listLeaver(list, 4, true)
    expect(list).toEqual([3])
  })

  test('R4: the list is handled and emptied, and kept as it is once the game is over', { tag: '@nodata' }, () => {
    const list = [3, 4]
    // exe: 0x4618B3..0x4618D1 — modes 2 and 18 return before the loop.
    expect(takeLeavers(list, true)).toEqual([])
    expect(list).toEqual([3, 4])
    // exe: 0x4618D3..0x461905 — every listed id, then the count to 0.
    expect(takeLeavers(list, false)).toEqual([3, 4])
    expect(list).toEqual([])
  })

  test('R4: a leaver is listed only once everyone is in, and maps to its side by id', { tag: '@nodata' }, () => {
    const net = createNetBattle<number>([1, 2, 5], 1)
    // exe: 0x46107C, 0x4613B2 — both callers of 0x461850 test `[net+0x438]`.
    heardLeft(net, 5, false)
    expect(net.leavers).toEqual([])
    heardHere(net, 2)
    heardHere(net, 5)
    heardLeft(net, 5, false)
    expect(net.leavers).toEqual([5])
    // exe: 0x461800 — the side at the id's place; an id of 0 has none
    // (0x461807..0x46180E).
    expect(sideOfId(net, 5)).toBe(2)
    expect(sideOfId(net, 0)).toBeNull()
    expect(leavePortOf(net).takeLeavers(false)).toEqual([2])
  })

  test('R4: a side departs once, only if it was heard, and counts the machines down', { tag: '@nodata' }, () => {
    const net = createNetBattle<number>([1, 2, 5], 1)
    heardHere(net, 2)
    const port = leavePortOf(net)
    // exe: 0x461719..0x461720 — byte +0x1B clear: this machine's own side, or
    // one never heard, returns.
    expect(port.departs(0)).toBe(false)
    expect(port.departs(2)).toBe(false)
    // exe: 0x461726 — cleared; 0x46177E..0x461789 — `[net+0x300]` down by one.
    expect(port.departs(1)).toBe(true)
    expect(port.players()).toBe(2)
    expect(port.departs(1)).toBe(false)
  })
})
