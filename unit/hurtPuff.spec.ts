// EFFECT 0x26, THE PUFF A HURT PIG LETS GO (#332): five grey particles on five
// frames from one spot, each rising faster and faster, swelling from nothing and
// fading out in seven frames. Pure, no Electron.
//
// The reading is `effects/hurt-smoke.md` § What effect 0x26 is, in the disasm repo.
// When a puff goes and where is unit/hurtSmoke.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import { GasCloud } from '../src/lib/game/gasCloud'
import { HURT_PUFF_MOTE, HURT_PUFF_TICKS, NO_DRIFT, PUFF_MOTES, PuffId, beginHurtPuff } from '../src/lib/game/hurtPuff'
import type { HurtPuff } from '../src/lib/game/hurtPuff'
import { moteWidth } from '../src/lib/game/motes'
import { particleChannel } from '../src/lib/game/particleDraw'

/** No jitter: `rand() % 1024 · j >> 9 − j` at a draw of exactly half is 0. */
const STILL = (): number => 0.5

const AT = { x: 100, y: -300, z: 50 }

/** One puff in the battle's list, still, and the list it is in. */
const lone = (): { field: EffectField; puff: HurtPuff; step: () => void } => {
  const field = createEffectField(STILL)
  field.puff(PuffId.Hurt, AT, NO_DRIFT)
  const [{ puff }] = field.all()
  if (puff === null) throw new Error('no puff in the list')
  return { field, puff, step: () => field.update(FRAME_SECONDS) }
}

test('R1 the particle is type 0x12, read off its setter', { tag: '@nodata' }, () => {
  // exe: effects/hurt-smoke.md — the type table 0x4871D0 gives type 0x12 the
  // setter 0x486E9C, which calls 0x486B30 with a0 1 (ptp1), a1 0, a2 2, a3 0x0F,
  // a4 5, a5 −2, a9 0x4210 = (16, 16, 16) and a10 8.
  expect(HURT_PUFF_MOTE).toEqual({
    type: 0x12,
    size: 0,
    growth: 2,
    ageStep: 15,
    jitter: 5,
    gravity: -2,
    colour: [16, 16, 16],
    brightness: 8
  })
})

test('R1 five particles on five frames in a row, all from the one spot', { tag: '@nodata' }, () => {
  const { puff, step } = lone()
  // exe: effects/hurt-smoke.md — Init 0x488C57 lays one particle (0x488CA8)…
  const counts = [puff.motes.length]
  for (let frame = 0; frame < 4; frame++) {
    step()
    counts.push(puff.motes.length)
  }
  // …and the update arm 0x48AB3D one more on each of ticks 1..4, none from 5.
  expect(HURT_PUFF_TICKS).toBe(5)
  expect(counts).toEqual([1, 2, 3, 4, 5])
  step()
  expect(puff.motes).toHaveLength(5)
  // No velocity of their own (the words × 20/256 are 0) and no jitter on a still
  // draw: every particle stands over the spot, at its own height.
  for (const one of puff.motes) {
    expect(one.x).toBe(AT.x)
    expect(one.z).toBe(AT.z)
  }
})

test('R1 each rises 2, 6, 12, 20, 30, 42 and is retired on its seventh update', { tag: '@nodata' }, () => {
  const { puff, step } = lone()
  const first = puff.motes[0]
  const heights: number[] = []
  const ages: number[] = []
  for (let frame = 0; frame < 6; frame++) {
    step()
    heights.push(AT.y - first.y)
    ages.push(first.age)
  }
  // exe: effects/hurt-smoke.md, 0x48A743..0x48A747 — gravity −2 is `dy += 2` a
  // frame, +y up: 2, 6, 12, 20, 30 and 42 above the start after frames 1..6.
  expect(heights).toEqual([2, 6, 12, 20, 30, 42])
  // exe: 0x48A783 — age step 15, so 15..90, and at 105 it is gone.
  expect(ages).toEqual([15, 30, 45, 60, 75, 90])
  step()
  expect(puff.motes.includes(first)).toBe(false)
})

test('R1 it swells from nothing to 225 across and fades from grey 50 to 5', { tag: '@nodata' }, () => {
  const one = { ...beginHurtPuff(PuffId.Hurt, AT, NO_DRIFT).motes[0] }
  const widths = [0, 15, 30, 45, 60, 75, 90].map((age) => moteWidth({ ...one, age }))
  // exe: effects/hurt-smoke.md, 0x489CCB..0x489D16 — `(a1·10 + a2·age/10) × 6000`
  // over the focal 480: 0, 37.5, 75 … 225 world units, edge to edge.
  expect(widths).toEqual([0, 37.5, 75, 112.5, 150, 187.5, 225])
  // exe: 0x489CFE, 0x489D5E..0x489D90 — 16·8·(100−age)/256 on the 0..255 scale:
  // 50 at birth, 27 at age 45, 5 at age 90.
  expect(particleChannel(16, 8, 0)).toBe(50)
  expect(particleChannel(16, 8, 45)).toBe(27)
  expect(particleChannel(16, 8, 90)).toBe(5)
})

test('R1 the effect is gone with its last particle, ten updates after its birth', { tag: '@nodata' }, () => {
  const { field, step } = lone()
  let frames = 0
  while (field.all().length > 0) {
    step()
    frames++
    expect(frames).toBeLessThan(40)
  }
  // exe: effects/hurt-smoke.md — the fifth particle is laid on tick 4 and lives
  // seven updates; 0x48A796..0x48A7C6 removes the effect at a live count of 0.
  expect(frames).toBe(10)
})

/** What `throws` draws of the stream, an update at a time, until the list is empty. */
const rolls = (throws: (field: EffectField) => void): number[] => {
  let drawn = 0
  const field = createEffectField(() => {
    drawn++
    return 0.5
  })
  throws(field)
  const each = [drawn]
  while (field.all().length > 0) {
    const before = drawn
    field.update(FRAME_SECONDS)
    each.push(drawn - before)
  }
  return each
}

test('#807: a puff rolls nothing as it is made, then three a particle a frame, its last included', { tag: '@nodata' }, () => {
  // exe: 0x488C57..0x488CAD — Init lays its particle and draws nothing; the loop's
  // nudge, 0x48A6D6..0x48A735, is three draws a live particle and comes before the
  // age's test (0x48A783). Each is stepped seven times: Init's and tick 1's on
  // updates 1..7, the others from their own ticks 2, 3 and 4.
  const live = [2, 3, 4, 5, 5, 5, 5, 3, 2, 1]
  expect(rolls((field) => field.puff(PuffId.Hurt, AT, NO_DRIFT))).toEqual([0, ...live.map((n) => n * 3)])
})

test('#807: the breath is the same particle, and every particle of it sets off with the drift', { tag: '@nodata' }, () => {
  // exe: effects/coloured-puffs.md § One Init arm, one Update arm — 0x10 and 0x26
  // share 0x488C57 and 0x48AB3D.
  expect(PUFF_MOTES[PuffId.Breath]).toEqual(PUFF_MOTES[PuffId.Hurt])
  const field = createEffectField(STILL)
  field.puff(PuffId.Breath, AT, { x: 10, y: 0, z: 0 })
  for (let i = 0; i < 4; i++) field.update(FRAME_SECONDS)
  const [{ puff }] = field.all()
  if (puff === null) throw new Error('no puff in the list')
  // Laid on ticks 0..4 and stepped every update since, that of its own tick included.
  expect(puff.motes.map((one) => one.x - AT.x)).toEqual([40, 40, 30, 20, 10])
})

test('#807: nothing waits on a puff', { tag: '@nodata' }, () => {
  // The remake's own until #1189: a smoking pig held no turn before its puffs were
  // effects of the list.
  for (const id of [PuffId.Breath, PuffId.EarSteam, PuffId.Snort, PuffId.Fart, PuffId.Hurt]) {
    const { field } = lone()
    field.puff(id, AT, NO_DRIFT)
    expect(field.busy()).toBe(false)
    field.update(FRAME_SECONDS)
    expect(field.all()).toHaveLength(2)
    expect(field.busy()).toBe(false)
  }
})

test("#807: a gas stream's first cloud waits its frame with a pig's puffs in the list", { tag: '@nodata' }, () => {
  const { field } = lone()
  field.hoof(7, AT)
  field.gas(AT, GasCloud.Poison)
  // exe: effects/gas-cloud.md § Its first picture — Init's five puffs unstepped; what
  // steps a cloud at its birth is the stream's earlier one (lib/game/effectField.ts).
  const cloud = field.all().flatMap(({ gas }) => (gas === null ? [] : gas.motes))
  expect(cloud.map((one) => one.age)).toEqual([0, 0, 0, 0, 0])
})
