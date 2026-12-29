// PHASE 000 (formats) — the pickups with nothing written in them, over the 61 shipped maps:
// which there are, and that a pickup's name and its type say the same, since the exe's
// loader asks for the name (0x4A5B40..0x4A5B4C) and `isPickup` for the type. What they hand
// over is unit/emptyPickups.spec.ts, on these records.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { isDrum } from '../../src/lib/game/crateBlast'
import { isPickup } from '../../src/lib/game/obstacles'
import { pickupModelOf } from '../../src/lib/game/pickupModel'
import { UNWRITTEN_PICKUPS } from '../../unit/unwrittenPickups'

const shipped = (): { map: string; objects: MapObject[] }[] => {
  const dir = path.join(GAME_DIR, 'Maps')
  return readdirSync(dir)
    .filter((name) => name.toUpperCase().endsWith('.POG'))
    .sort()
    .map((name) => ({
      map: name.replace(/\.pog$/i, '').toUpperCase(),
      objects: parsePog(readFileSync(path.join(dir, name)))
    }))
}

test('#1669: sixteen shipped pickups have nothing written in them', () => {
  const found = shipped().flatMap(({ map, objects }) =>
    objects
      .filter((one) => isPickup(one) && one.contents === null)
      .map(({ name, fields }) => ({ map, name, fields: [...fields] }))
  )
  // The list stops at field 16; past it all are 0.
  expect(found).toEqual(UNWRITTEN_PICKUPS.map((one) => ({ ...one, fields: [...one.fields, ...Array(14).fill(0)] })))
})

test('#1669: a record is a crate or a point by its type exactly when it is by its name', () => {
  for (const { map, objects } of shipped()) {
    for (const one of objects) {
      const model = pickupModelOf(one.name)
      expect(isPickup(one), `${map} ${one.name} ${one.id}`).toBe(model !== null && !isDrum(model))
    }
  }
})
