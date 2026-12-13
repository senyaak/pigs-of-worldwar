// PHASE 002 (domain) — the BOX round a projectile: 0x437650, from the tail of
// every projectile's update and from `Projectile::Detonate` (`anim/idle.md`
// § The box, in the disasm repo). Pure, no Electron.

import { test, expect } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { COWER_REACH, createCowerBox } from '../src/lib/game/cowerBox'
import type { InFlight } from '../src/lib/game/cowerBox'
import type { Pig } from '../src/lib/game/game'

const pigAt = (id: number, x: number, y: number, z: number): Pig =>
  ({ id, position: { x, y, z }, body: NO_BODY, gone: false, hidden: false }) as unknown as Pig

const shell = (x: number, y: number, z: number, sinking = false): InFlight => ({ key: {}, x, y, z, sinking })

test('R3: a projectile boxes every pig but the acting one within 0x400 on all three axes', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 0, 0, 0)
  const inside = pigAt(2, 0x3ff, -0x3ff, 0x3ff)
  const onX = pigAt(3, 0x400, 0, 0)
  const onY = pigAt(4, 0, 0x400, 0)
  const onZ = pigAt(5, 0, 0, -0x400)
  const pigs = [acting, inside, onX, onY, onZ]
  const box = createCowerBox()
  box.update([shell(0, 0, 0)], pigs, acting)
  // exe: anim/idle.md, 0x437775 / 0x43778B / 0x4377A1 — `cmp eax, 0x400; jge`
  // on |dx|, |dy| and |dz|, each a word; 0x4376F8 skips the acting pig, the
  // controller's `[[game+0x4FC]+0x10]`.
  expect(COWER_REACH).toBe(0x400)
  expect(pigs.map((pig) => box.boxed(pig))).toEqual([false, true, false, false, false])
})

test('R3: a pig stays boxed after the projectile has passed, until one goes off', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 5000, 0, 5000)
  const pig = pigAt(2, 0, 0, 0)
  const far = pigAt(3, 3000, 0, 0)
  const box = createCowerBox()
  const one = shell(100, -200, 0)
  box.update([one], [acting, pig, far], acting)
  expect(box.boxed(pig)).toBe(true)
  // exe: 0x4377B8 — a pig outside the box is left as it was: the shell flies
  // on, and the pig it passed stays boxed.
  one.x = 3000
  box.update([one], [acting, pig, far], acting)
  expect([box.boxed(pig), box.boxed(far)]).toEqual([true, true])
  // exe: 0x432822 → 0x4377B1 — the shell gone off (`Projectile::Detonate`)
  // clears every pig.
  box.update([], [acting, pig, far], acting)
  expect([box.boxed(pig), box.boxed(far)]).toEqual([false, false])
})

test('R3: a projectile the water has put out boxes nobody, and its end clears', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 5000, 0, 5000)
  const pig = pigAt(2, 0, 0, 0)
  const box = createCowerBox()
  const sinking = shell(0, 0, 0, true)
  // exe: weapons/fire/grenade-state-machine.md, the update 0x435F10 — the
  // sinking countdown `[proj+0x86]` returns at 0x43600C, before the box at
  // 0x436933.
  box.update([sinking], [acting, pig], acting)
  expect(box.boxed(pig)).toBe(false)
  const flying = shell(0, 0, 0)
  box.update([sinking, flying], [acting, pig], acting)
  expect(box.boxed(pig)).toBe(true)
  // …and when the sunk one is removed, its `Detonate` clears the box all the
  // same (0x4A8985..0x4A8990, 0x432822); the one still flying raises it again
  // on the same step.
  flying.x = 3000
  box.update([flying], [acting, pig], acting)
  expect(box.boxed(pig)).toBe(false)
})
