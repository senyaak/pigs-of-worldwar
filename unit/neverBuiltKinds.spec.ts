// The projectile kinds the exe dispatches but never builds. Pure, no Electron.
//
// exe: weapons/fire/projectile-builders.md — the kind is the constructor's id
// less 388 (0x431F8A), and none of the 58 calls of 0x431F00 hands it 408, 410
// or 431, nor does any skill record: kinds 20, 22 and 43 are never built.

import { test, expect } from '@playwright/test'
import { BLAST_PROOF } from '../src/lib/game/blastSweep'
import { ENDS_ON_A_MINE } from '../src/lib/game/bodyTouch'
import { DROPLET_KIND, UNDRAWN_KINDS } from '../src/lib/game/droplet'
import { DROPLET, lobOf } from '../src/lib/game/grenade'
import { projectileOf } from '../src/lib/game/projectile'
import { projectileCollider } from '../src/lib/game/projectileCollider'
import { FUSED_KINDS } from '../src/lib/game/projectileMark'

/** Every row the remake builds a projectile from: a skill's, and past 0x100
 * the pseudo-skills' that a destructor or the airship lets go. */
const ROWS = Array.from({ length: 0x200 }, (_, skill) => [lobOf(skill), projectileOf(skill)])
  .flat()
  .filter((row) => row !== null)

test('R1 no row of the remake builds kind 20, 22 or 43, as no call of the exe does', { tag: '@nodata' }, () => {
  // The droplet's row is among them, so the pseudo-skills were read.
  expect(ROWS).toContain(lobOf(DROPLET))
  // exe: 0x431F00 — ids 408, 410 and 431, kinds 20, 22 and 43.
  expect(ROWS.filter((row) => [20, 22, 43].includes(row.kind) || [408, 410, 431].includes(row.id))).toEqual([])
  // exe: 0x43437D, 0x43445D, 0x4346DB, 0x4347BB — the fire-rain droplet is id
  // 409, kind 21, and it alone.
  expect(DROPLET_KIND).toBe(21)
  expect(ROWS.filter((row) => row.kind === 21)).toEqual([lobOf(DROPLET)])
})

test('R1 kind 22 stays in every set the exe dispatches it in', { tag: '@nodata' }, () => {
  // exe: 0x4322D3..0x432302 — the compares that make a body blast-proof.
  expect(BLAST_PROOF.has(22)).toBe(true)
  // exe: 0x438429 — the arm that ends a projectile on a mine or a charge.
  expect(ENDS_ON_A_MINE.has(22)).toBe(true)
  // exe: `[0x4326E9]` = 0, the constructor's arm 0x4324BB: drawn as nothing.
  expect(UNDRAWN_KINDS.has(22)).toBe(true)
  // exe: 0x4C23A0, its row — +0x1C's low byte 2, the fuse
  // (weapons/fire/mark-over-projectile.md).
  expect(FUSED_KINDS.has(22)).toBe(true)
  // exe: 0x432232 — a sphere of 128 (weapons/fire/collider-by-kind.md).
  expect(projectileCollider(22)).toEqual({ sphere: 128 })
})
