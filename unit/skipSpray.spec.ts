// PHASE 002 (domain) — A PROJECTILE'S SKIP OFF WATER LEAVES 0x0D (#1696 R5): twenty grey
// droplets, and not the splash 0x0E. Pure, and off a whole headless battle; no Electron.
//
// exe: `weapons/fire/water-skip.md` § What the skip leaves: effect 0x0D (the disasm repo).
// What skips, and when it is told: unit/lobSkim.spec.ts, unit/rollerSkim.spec.ts,
// unit/dart.spec.ts.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import { liveMotes } from '../src/lib/game/particleSlots'
import { seeded } from '../src/lib/game/random'
import { scene } from './waterScene'

const AT = { x: 700, y: -128, z: -300 }

test('#1696 R5: a skip makes one entry of twenty droplets at the contact, and no splash', { tag: '@nodata' }, () => {
  const { engine, bus } = scene(3000)
  // exe: 0x437EA8, 0x437ED1 — one call, at the contact; 0x0D's Init moves no y.
  bus.emit({ kind: 'skimmed', at: AT })
  const [one, ...rest] = engine.effects.all()
  expect(rest).toEqual([])
  expect(one.row, 'no parameter row').toBeNull()
  expect(one.lit).toHaveLength(20)
  for (const { x, y, z } of one.lit) expect({ x, y, z }).toEqual(AT)
  // exe: type 0x0F's setter, 0x486E47.
  expect(one.lit[0].kind).toEqual({
    type: 0x0f,
    size: 1,
    growth: 0,
    ageStep: 0x14,
    jitter: 5,
    gravity: 10,
    colour: [16, 16, 16],
    brightness: 16
  })
  expect(engine.effects.busy(), 'no wait counts it').toBe(false)
})

test('#1696 R5: each droplet rolls z, up and x, and goes up 20 to 49 and −10 to 9 aside', { tag: '@nodata' }, () => {
  // exe: 0x488BB2..0x488BF1 — the pushes run from the last argument to the first, and each
  // roll is made for its own: z of 20, up of 30, x of 20.
  const rolls = [0, 0, 0, 0.9999, 0.9999, 0.9999, 0.5, 0, 0.25]
  let drawn = 0
  const field = createEffectField(() => rolls[drawn++] ?? 0)
  field.spray(AT)
  const [one] = field.all()
  expect(drawn).toBe(60)
  const speeds = one.particles.slots.map(({ dx, dy, dz }) => [dx, dy, dz])
  expect(speeds.slice(0, 3)).toEqual([
    [-10, -20, -10],
    [9, -49, 9],
    [-5, -20, 0]
  ])
})

test('#1696 R5: the droplets arc, and go together on their fifth update', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(5))
  field.spray(AT)
  const launched = field.all()[0].particles.slots.map(({ dy }) => dy)
  // The contact is answered ahead of the walk (0x4A8955), so the first step is this one's.
  for (let frame = 1; frame <= 4; frame++) {
    field.walk()
    const [one] = field.all()
    expect(one.frame).toBe(frame)
    expect(liveMotes(one.particles.slots)).toHaveLength(20)
    one.particles.slots.forEach(({ y }, i) => {
      // exe: 0x48A747, 0x48A756 — the gravity before the move: k·vy − 5k(k+1) up, and the
      // jitter's 5 a frame either way.
      const arc = AT.y + frame * launched[i] + 5 * frame * (frame + 1)
      expect(Math.abs(y - arc)).toBeLessThanOrEqual(5 * frame)
    })
    field.owe(FRAME_SECONDS)
  }
  // exe: 0x48A783 — the age step 0x14 gets to 100.
  field.walk()
  expect(field.all()).toEqual([])
})
