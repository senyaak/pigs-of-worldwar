// PHASE 002 (domain) — SUICIDE, skill 51. Pure.
//
// Read out of the exe 2026-09-01, arm 0x47CBA0: the pig is taken out of the
// world FIRST (0x4A8BA0 / 0x4A9EE0 / 0x4A9E50) and only then is the blast
// spawned (0x47CC3D, weapons/suicide.md): effect 0x56, fifty points over a
// field of 2048. So it does not take its own fifty; it is off the field, and
// everybody standing near it pays. lib/game/suicide.ts. What follows from its
// being off the field is unit/suicideRemoved.spec.ts.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import { SACRIFICE_BLAST, SACRIFICE_DAMAGE, createSacrifice } from '../src/lib/game/suicide'
import { SUICIDE_EFFECT_ID } from '../src/lib/game/blast'
import { blastReach } from '../src/lib/game/grenade'
import { isDead } from '../src/lib/game/health'
import { amountOf, give } from '../src/lib/game/inventory'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import { weaponOf } from '../src/lib/game/weapons'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'

/** An ENGINEER at the origin and whoever else the spec stands up beside it. */
const squad = (spawns: { x: number; z: number; pigClass?: number }[]): Pig[] => {
  const others = spawns.slice(1).map((_, i) => `other${i}`)
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['sapper'] },
      // A side with nobody on it is refused, so a lone pig is a one-sided
      // battle — which is all these specs need.
      ...(others.length > 0 ? [{ name: 'B', pigNames: others }] : [])
    ],
    spawns: spawns.map((one) => ({ ...one, heading: 0 }))
  })
  return game.players.flatMap((player) => player.pigs)
}

const field = (
  pigs: Pig[],
  training = false
): {
  go: ReturnType<typeof createSacrifice>
  events: BattleEvent[]
  /** Each call of the camera: the pig, and how many events had been said by then. */
  blasts: { pig: Pig; after: number }[]
} => {
  const events: BattleEvent[] = []
  const blasts: { pig: Pig; after: number }[] = []
  const go = createSacrifice(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training,
      // No clip timings: it lands at the end of the fuse, which is what a
      // bare spec wants. The exe lands it at the clip's end —
      // unit/pressFuse.spec.ts.
      clips: [],
      camera: { blast: (pig) => blasts.push({ pig, after: events.length }) }
    },
    (event) => events.push(event)
  )
  return { go, events, blasts }
}

test('the numbers are the arm literals: fifty over 2048, effect 0x56', { tag: '@nodata' }, () => {
  expect(SACRIFICE_DAMAGE).toBe(6400)
  expect(SACRIFICE_BLAST).toBe(2048)
  expect(SUICIDE_EFFECT_ID).toBe(0x56)
  // The gesture is clip 81, "Hari Kiri" — the record's own attack clip.
  expect(weaponOf(SKILL.SUICIDE).attackClip).toBe(81)
  // …and using it spends the turn, which the general rule already gives.
  expect(endsTurn(SKILL.SUICIDE)).toBe(true)
})

test('the pig is REMOVED, and it does not take its own blast', { tag: '@nodata' }, () => {
  const pigs = squad([{ x: 0, z: 0, pigClass: 6 }])
  const { go, events } = field(pigs)
  // Class 6 ENGINEER carries exactly one out of its own kit (lib/game/kits.ts)
  // — nothing is handed to it here.
  expect(amountOf(pigs[0].carrying, SKILL.SUICIDE)).toBe(1)
  expect(go.begin(pigs[0])).toBe(true)
  go.update(FIRE_FUSE)
  expect(isDead(pigs[0])).toBe(true)
  // exe: weapons/suicide.md § State 8 — state 8, REMOVED (0x47CBDE), not drawn
  // (0x47CBE4), with no `TakeDamage` and no kill handler: its going is all that
  // is said of it, and the burst it stood in adds nothing.
  expect(pigs[0].gone).toBe(true)
  const mine = events.filter((one) => 'pig' in one && one.pig === pigs[0].id && !['muttered', 'clip'].includes(one.kind))
  expect(mine).toEqual([{ kind: 'pigRemoved', pig: pigs[0].id }])
  expect(events.some((one) => one.kind === 'blasted' && one.effect === SUICIDE_EFFECT_ID)).toBe(true)
  // …and the charge went with it.
  expect(amountOf(pigs[0].carrying, SKILL.SUICIDE)).toBe(0)
})

test('the arm puts the camera on the blast, once, after the blast is made', { tag: '@nodata' }, () => {
  // exe: weapons/suicide.md, weapons/fire/follow-camera.md — 0x487AD0 makes
  // the effect (0x47CC3D), and only then `0x49EC20(effect)` and
  // `0x49F740(2, 0)` (0x47CC4D, 0x47CC67): camera mode 2 on the blast.
  const pigs = squad([{ x: 0, z: 0, pigClass: 6 }])
  const { go, events, blasts } = field(pigs)
  go.begin(pigs[0])
  go.update(FIRE_FUSE)
  expect(blasts).toHaveLength(1)
  expect(blasts[0].pig).toBe(pigs[0])
  const blasted = events.findIndex((one) => one.kind === 'blasted' && one.effect === SUICIDE_EFFECT_ID)
  expect(blasted).toBeGreaterThanOrEqual(0)
  expect(blasts[0].after).toBeGreaterThan(blasted)
})

test('whoever is standing next to it pays the fifty', { tag: '@nodata' }, () => {
  const pigs = squad([
    { x: 0, z: 0, pigClass: 6 },
    // Inside the core (512), so the full amount.
    { x: 0, z: 300 },
    // …and one well past the rim, which is nothing at all.
    { x: 0, z: blastReach(SACRIFICE_BLAST) + 4096 }
  ])
  const near = pigs[1].health
  const far = pigs[2].health
  const { go } = field(pigs)
  go.begin(pigs[0])
  go.update(FIRE_FUSE)
  expect(near - pigs[1].health).toBe(50)
  expect(pigs[2].health).toBe(far)
})

test('a second press while the gesture runs is refused', { tag: '@nodata' }, () => {
  const pigs = squad([{ x: 0, z: 0, pigClass: 6 }])
  const events: BattleEvent[] = []
  // A world WITH a clip to run, so the gesture is actually up for a moment.
  const go = createSacrifice(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      clips: Array.from({ length: 82 }, () => ({ frameCount: 25 }) as never),
      camera: { blast: () => undefined }
    },
    (event) => events.push(event)
  )
  // A second charge on top of the kit's one, so a refusal is about the
  // gesture running rather than about an empty slot.
  give(pigs[0].carrying, SKILL.SUICIDE, 1)
  expect(go.begin(pigs[0])).toBe(true)
  expect(go.running()).toBe(true)
  expect(go.begin(pigs[0])).toBe(false)
  // Still alive while the clip runs, and gone when it is spent — exe:
  // weapons/fire/press-camera.md § How long it lasts, 0x473600 → 0x479F60 —
  // the arm runs at the end of one pass of clip 81, not at the press.
  expect(isDead(pigs[0])).toBe(false)
  go.update(2)
  expect(isDead(pigs[0])).toBe(true)
  expect(go.running()).toBe(false)
})

test('the TRAINING floor holds whoever stands by, and not the pig itself', { tag: '@nodata' }, () => {
  const pigs = squad([
    { x: 0, z: 0, pigClass: 6 },
    { x: 0, z: 300 }
  ])
  const { go, events } = field(pigs, true)
  go.begin(pigs[0])
  go.update(FIRE_FUSE)
  // exe: weapons/suicide.md, arm 0x47CBA0..0x47CC9B — the floor is
  // `TakeDamage`'s, and the arm writes its own pig's health (0x47CBD7) without
  // asking for it…
  expect(pigs[0].gone).toBe(true)
  expect(pigs[0].health).toBe(0)
  // …while the blast reaches the others through `TakeDamage`, which keeps them
  // at a point (damage/notes.md).
  expect(pigs[1].health).toBe(1)
  expect(events.some((one) => one.kind === 'killed')).toBe(false)
})
