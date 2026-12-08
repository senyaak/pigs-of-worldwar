// PHASE 002 (headless) — WHICH SHIPPED RECORDS DROP A MEDAL OR TAKE ONE BACK.
//
// A record of opcode 2 or 14 makes a PROPOINT when its object is finished, and
// one of opcode 4 or 16 takes field 15's high byte off the acting pig's medal
// tally (`script/notes.md`, 0x4AA2E0, 0x4AA3FB, 0x4AA3B0). The arms one by one
// are unit/medalTally.spec.ts; this pins what the 61 shipped maps carry, which
// docs/facts/objectives.md cites, and the record a made medal copies.

import path from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import { MEDAL_RECORD } from '../../src/lib/game/scriptDrop'

const pogsOf = (): { map: string; file: string }[] => {
  const maps = path.join(GAME_DIR, 'Maps')
  const pogs = readdirSync(maps).filter((name) => /\.pog$/i.test(name))
  expect(pogs.length).toBe(61)
  return pogs.map((name) => ({ map: name.replace(/\.pog$/i, '').toUpperCase(), file: path.join(maps, name) }))
}

test('every PROPOINT a map places is one record — the one a made medal copies', () => {
  // [measured] over all 61 shipped POGs: the type and the box counts a made
  // medal is given (lib/game/scriptDrop.ts, MEDAL_RECORD).
  const seen = new Set<string>()
  let count = 0
  for (const { file } of pogsOf()) {
    for (const one of parsePog(readFileSync(file))) {
      if (one.name.toUpperCase() !== MEDAL_RECORD.name) continue
      count++
      seen.add(JSON.stringify([one.type, one.fields[8], one.fields[9], one.fields[10], one.shape]))
    }
  }
  expect(count).toBe(11)
  expect([...seen]).toEqual([JSON.stringify([MEDAL_RECORD.type, ...MEDAL_RECORD.box, 0])])
})

test('which shipped records carry opcode 2, 4, 14 or 16 — and the value each takes', () => {
  // [measured] over all 61 shipped POGs, every record whose field 14 is 2, 4,
  // 14 or 16: map, opcode, model, field 15's high byte (the value) and how many.
  const counted = new Map<string, number>()
  for (const { map, file } of pogsOf()) {
    for (const one of parsePog(readFileSync(file))) {
      const opcode = one.fields[14]
      if (![2, 4, 14, 16].includes(opcode)) continue
      const key = `${map} ${opcode} ${one.name.toUpperCase()} value ${(one.fields[15] >> 8) & 0xff}`
      counted.set(key, (counted.get(key) ?? 0) + 1)
    }
  }
  const found = [...counted].map(([key, n]) => `${key} x${n}`).sort()
  expect(found).toEqual(
    [
      // opcode 2 — a medal, straight away
      'KEEP 2 BIG_GUN value 1 x2',
      'KEEP 2 LE_ME value 1 x1',
      'MEDIX 2 BIG_GUN value 1 x2',
      'SNAKE 2 HV_ME value 1 x1',
      'SUPLINE 2 BOG value 1 x3',
      'TESTER 2 LE_ME value 1 x4',
      // opcode 14 — a medal once its group is down
      'BRIDGE 14 M_TENT1 value 1 x4',
      'OASIS 14 TANK value 1 x3',
      'SNAKE 14 CARRY value 1 x2',
      // opcode 4 — one medal taken back; no shipped record carries 16
      'BAY 4 W1R06PPP value 1 x1'
    ].sort()
  )
})
