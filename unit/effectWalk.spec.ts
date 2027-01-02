// PHASE 002 (domain) — the effects as the world's list has them: every child a stage
// makes is an entry of its own, made in the order of the exe's twelve stages, rolled
// off the stream in that order, and stepped by one walk of the list. Pure, no Electron.
//
// exe: effects/child-first-update.md — a child is appended to the world's list (the
// constructor 0x4A7DB0), the walk 0x4A8930 saves an object's next before its update
// (0x4A896B) and deletes an ended one straight after it (0x4A8985..0x4A899F).

import { expect, test } from '@playwright/test'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import type { Effect } from '../src/lib/game/effects'
import { GasCloud } from '../src/lib/game/gasCloud'
import { seeded } from '../src/lib/game/random'

/** exe: weapons/round-arms.md — 17 MEDIC DART's kind, whose end is effect 0x3F. */
const MEDIC_DART_KIND = 36

const AT = { x: 100, y: -50, z: 200 }

/** High over the map, so the exe's floor at y −5000 (0x48A75A) is out of reach. */
const HIGH = { x: 0, y: -100_000, z: 0 }

/** What an entry is, by what it carries: a parent draws nothing of its own. */
const kindOf = (one: Effect): string => {
  const carried = [
    ...one.clouds.map((cloud) => `cloud ${cloud.colours[0].join(',')}`),
    ...one.jets.map(() => 'jet'),
    ...one.rings.map((ring) => `ring ${ring.colour.join(',')}`),
    ...(one.smoke.length > 0 ? [`burst ${one.smoke.length}`] : []),
    ...one.streamers.map(() => 'streamer')
  ]
  return carried.length > 0 ? carried.join(' + ') : 'parent'
}

const kinds = (field: EffectField): string[] => field.all().map(kindOf)

const frames = (field: EffectField, n: number): void => {
  for (let i = 0; i < n; i++) field.update(FRAME_SECONDS)
}

/** A stream that remembers what it gave. */
const recorded = (seed: number): { random: () => number; drawn: number[] } => {
  const stream = seeded(seed)
  const drawn: number[] = []
  return {
    drawn,
    random: () => {
      const next = stream()
      drawn.push(next)
      return next
    }
  }
}

test('#807: each child a stage makes is an entry of its own, in the order of the stages', { tag: '@nodata' }, () => {
  const tnt = createEffectField(seeded(1))
  tnt.blast(HIGH, 0x59)
  expect(kinds(tnt)).toEqual(['parent'])
  frames(tnt, 1)
  // exe: the stage tail 0x48BC72..0x48BF1B builds A and B, D and E, F, G and H, then
  // I, J, K and L; effects/rows.md, § Row 15 — A, F and I are on when 0.
  expect(kinds(tnt)).toEqual(['parent', 'cloud 5,2,0', 'ring 15,13,7', 'burst 5'])
  frames(tnt, 2)
  // …K (2) is on when 2, J (4) on when 3 and G on when 4: each is appended as it is made.
  expect(kinds(tnt).slice(4)).toEqual(['burst 2'])
  frames(tnt, 2)
  expect(kinds(tnt).slice(4)).toEqual(['burst 2', 'burst 4', 'ring 15,13,7'])

  const bazooka = createEffectField(seeded(1))
  bazooka.blast(HIGH, 0x53)
  frames(bazooka, 3)
  // exe: effects/rows.md, § Row 1 — A and K on when 0; D's five jets (0x48BD92) and
  // I's four puffs (0x48BE76) on when 2, the jets first and one child each (0x48C466).
  expect(kinds(bazooka)).toEqual(['parent', 'cloud 3,2,0', 'burst 10', 'jet', 'jet', 'jet', 'jet', 'jet', 'burst 4'])
})

test('#807: two bursts of one frame are made I before K', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(1))
  field.blast(HIGH, 0x4c)
  frames(field, 1)
  // exe: 0x48BE76 (I) stands before 0x48BECC (K); effects/rows.md, § Row 14 — I ten
  // and K eight, both on when 0, after A's cloud and F's ring.
  expect(kinds(field)).toEqual(['parent', 'cloud 5,2,0', 'ring 13,10,4', 'burst 10', 'burst 8'])
})

test("#807: a mine's first frame rolls the cloud, then I, then K, three draws a puff", { tag: '@nodata' }, () => {
  const { random, drawn } = recorded(807)
  const field = createEffectField(random)
  field.blast(HIGH, 0x4c)
  expect(drawn).toHaveLength(0)
  frames(field, 1)
  // exe: effects/cloud.md, 0x489890 — three draws a record, seventy records; a ring
  // rolls nothing (0x48C6D0). Each puff rolls three: % 30 (0x48C277, 0x48C98C), % 100
  // (0x48C2FD, 0x48CA12) and % 10 (0x48C3BD, 0x48CAFE). Nothing is stepped this frame
  // (the parent was the last object, 0x4A896B), so no jitter is rolled yet.
  expect(drawn).toHaveLength(70 * 3 + 10 * 3 + 8 * 3)
  const puffs = field.all().flatMap((one) => one.smoke)
  puffs.forEach((one, n) => {
    // exe: 0x48C2FD, 0x48CA12 — up is `rand % 100 × 60 × 3 / 100` in row 14's I and K,
    // the second of the puff's three draws.
    const up = drawn[70 * 3 + n * 3 + 1]
    expect(one.dy, `puff ${n}`).toBe(-((Math.floor(up * 100) * 60 * 3) / 100))
  })
})

test('#1108: a cloud, a burst and a jet are first drawn as they were made', { tag: '@nodata' }, () => {
  // exe: effects/child-first-update.md, § The two cases — the parent is the last object
  // when its update begins (0x4A896B), so the walk ends with it and what it built is
  // drawn unstepped, and stepped first in the next step.
  const prod = createEffectField(seeded(3))
  prod.hit(5, AT)
  frames(prod, 1)
  const puffs = prod.all().flatMap((one) => one.smoke)
  expect(puffs).toHaveLength(15)
  for (const one of puffs) expect(one).toMatchObject({ ...AT, age: 0 })
  frames(prod, 1)
  // exe: effects/melee-and-breaking.md, row 9's K — an age step of 6.
  for (const one of puffs) expect(one.age).toBe(6)

  const mine = createEffectField(seeded(3))
  mine.blast(AT, 0x4c)
  frames(mine, 1)
  const [cloud] = mine.all().flatMap((one) => one.clouds)
  expect(cloud.age).toBe(0)
  for (const blob of cloud.blobs) expect(blob).toMatchObject(AT)
  frames(mine, 1)
  // exe: effects/cloud.md, 0x48C118 — an age step of 5.
  expect(cloud.age).toBe(5)

  const missile = createEffectField(seeded(3))
  missile.blast(AT, 0x48)
  frames(missile, 1)
  const jets = missile.all().flatMap((one) => one.jets)
  expect(jets).toHaveLength(7)
  for (const one of jets) expect(one.lead).toMatchObject({ ...AT, age: 0 })
  frames(missile, 1)
  // exe: effects/smoke-jets.md, 0x48C647 — an age step of 2.
  for (const one of jets) expect(one.lead.age).toBe(2)
})

test('#1108: with a next object in the list a child is stepped the step it is made', { tag: '@nodata' }, () => {
  // exe: effects/child-first-update.md, § The two cases. Row 0's I (when 1) finds B's
  // cloud after its parent; both K and J (when 2) find more.
  const field = createEffectField(() => 0.5)
  field.broke(AT)
  frames(field, 2)
  const [red, black] = field.all().flatMap((one) => one.clouds)
  // exe: effects/cloud.md, 0x48C118 — five a step: B was made on frame 1 and waited for
  // frame 2, A was made on frame 2 and stepped in it.
  expect([red.age, black.age]).toEqual([5, 5])
  // …and I's four puffs, made on frame 2 as well, have taken one age step of their own.
  const puffs = field.all().flatMap((one) => one.smoke)
  expect(puffs).toHaveLength(4)
  for (const one of puffs) expect(one.age).toBe(one.kind.ageStep)
})

test("#807: an earlier effect's child stands after a later effect, and steps its child too", { tag: '@nodata' }, () => {
  const field = createEffectField(() => 0)
  field.hit(3, AT)
  field.hit(3, { x: 500, y: 0, z: 0 })
  frames(field, 1)
  // exe: 0x4A7DB0 appends, so the first hit's ring goes behind the second hit; the
  // second then has a next object when its update begins (0x4A896B), and the walk goes
  // on to both rings.
  expect(kinds(field)).toEqual(['parent', 'parent', 'ring 10,7,15', 'ring 10,7,15'])
  // exe: effects/melee-and-breaking.md, row 0x0A's F — 25, 5 and 14 a step.
  for (const { rings } of field.all().slice(2)) expect(rings[0]).toMatchObject({ radius: 25, width: 5, age: 14 })
})

test("#807: a row's parent stands in the list a hundred updates, and no wait counts it", { tag: '@nodata' }, () => {
  const field = createEffectField(() => 0)
  field.roundOver(MEDIC_DART_KIND, AT)
  frames(field, 8)
  // exe: effects/rows.md, § Row 17 — one ring at an age step of 16, seven steps after
  // the frame it is made on.
  expect(kinds(field)).toEqual(['parent'])
  expect(field.busy()).toBe(false)
  // exe: 0x48BF05..0x48BF17 — the stage tail ends the parent's one undrawn particle
  // when the counter reads 100, and the effect ends with it (0x48A796, 0x48CC80).
  frames(field, 91)
  expect(field.all()).toHaveLength(1)
  frames(field, 1)
  expect(field.all()).toHaveLength(0)
})

test('#807: effect 0x03 is gone on its first update, its streamers entries of their own', { tag: '@nodata' }, () => {
  const field = createEffectField(() => 0)
  field.streamers(HIGH)
  // exe: effects/streamers.md, § Effect 0x03 — Init builds the children behind it
  // (0x488330, 0x488361), three at the least.
  expect(kinds(field)).toEqual(['parent', 'streamer', 'streamer', 'streamer'])
  frames(field, 1)
  // exe: 0x48A5BB — an effect with `[+0xA0]` 2 ends at once, and the walk deletes it.
  expect(kinds(field)).toEqual(['streamer', 'streamer', 'streamer'])
})

/** How many frames `busy()` holds after what `throws` puts in an empty field. */
const waited = (throws: (field: EffectField) => void): number => {
  const field = createEffectField(seeded(5))
  throws(field)
  let n = 0
  while (field.busy()) {
    field.update(FRAME_SECONDS)
    n++
    if (n > 500) throw new Error('an effect that never ends')
  }
  return n
}

/** What a wait on one effect took before the children were entries of their own
 * (measured on a844599b). The remake's, not the exe's: what the exe waits on is
 * #1189, and until it is built the waits stay as long as they were. */
const WAITS: { name: string; throws: (field: EffectField) => void; frames: number }[] = [
  { name: 'a trotter', throws: (field) => field.hit(1, HIGH), frames: 18 },
  { name: 'a bayonet', throws: (field) => field.hit(3, HIGH), frames: 11 },
  { name: 'a sword', throws: (field) => field.hit(4, HIGH), frames: 53 },
  { name: 'a cattle prod', throws: (field) => field.hit(5, HIGH), frames: 39 },
  { name: 'a thing broken', throws: (field) => field.broke(HIGH), frames: 36 },
  { name: "a landing's dust", throws: (field) => field.landingDust(HIGH), frames: 6 },
  { name: 'a splash', throws: (field) => field.splash(HIGH), frames: 36 },
  // #1017: what a round leaves where it ends holds none, or every shot would end its turn
  // later. exe: turns/aftermath.md § After a death — no wait asks after an effect.
  { name: 'a dart', throws: (field) => field.roundOver(MEDIC_DART_KIND, HIGH), frames: 0 },
  { name: 'a gas cloud', throws: (field) => field.gas(HIGH, GasCloud.Poison, false), frames: 31 },
  { name: "a swamp death's streamers", throws: (field) => field.streamers(HIGH), frames: 58 },
  { name: "a wreck's streamer", throws: (field) => field.streamer(HIGH), frames: 58 },
  { name: 'a grenade', throws: (field) => field.blast(HIGH, 0x54), frames: 36 },
  { name: 'a mine', throws: (field) => field.blast(HIGH, 0x4c), frames: 20 },
  { name: 'a medicine ball', throws: (field) => field.blast(HIGH, 0x60), frames: 101 },
  { name: 'a bomblet', throws: (field) => field.blast(HIGH, 0x47), frames: 36 },
  { name: 'a mortar', throws: (field) => field.blast(HIGH, 0x58), frames: 29 },
  { name: 'a bazooka', throws: (field) => field.blast(HIGH, 0x53), frames: 60 },
  { name: 'a TNT', throws: (field) => field.blast(HIGH, 0x59), frames: 20 },
  { name: 'a missile', throws: (field) => field.blast(HIGH, 0x48), frames: 58 },
  { name: 'a rocket', throws: (field) => field.blast(HIGH, 0x4b), frames: 30 }
]

for (const { name, throws, frames: held } of WAITS) {
  test(`#807 UNCHANGED: the battle waits on ${name} as long as it did, ${held} frames`, { tag: '@nodata' }, () => {
    expect(waited(throws)).toBe(held)
  })
}

test("#807: a mine's cloud runs on one frame past the wait", { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(5))
  field.blast(HIGH, 0x4c)
  frames(field, 20)
  // exe: effects/cloud.md, 0x48C118 — twenty steps, and the first of them on frame 2
  // (effects/child-first-update.md), so it is still drawn on frame 20…
  expect(field.fire()).toBe(70)
  // …which the wait, the remake's own until #1189, does not hold for.
  expect(field.busy()).toBe(false)
  frames(field, 1)
  expect(field.fire()).toBe(0)
})

test('#807: two landings in one step are over a frame sooner than the second was', { tag: '@nodata' }, () => {
  // exe: 0x4A7DB0, 0x4A896B — the first one's ring stands behind the second, so the
  // second's is stepped the step it is made too: five frames at an age step of 20
  // (effects/parameters.md, row 5's F), where it waited one and made six.
  expect(
    waited((field) => {
      field.landingDust(HIGH)
      field.landingDust(HIGH)
    })
  ).toBe(5)
})
