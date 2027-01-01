// PHASE 002 (domain) — HIDE: the pig becomes a bush. Pure, no Electron.
//
// The exe's shape (`weapons/espionage.md` in the disasm repo): the disguise
// is a decoy prop — the nearest disguisable model within 8192, CRATE4 when
// nothing is near — the pig stops being drawn and targeted, the cover lasts
// exactly until the pig's own next turn, and damage or a fling sheds it
// early (those reveals ride the engine's bus subscription; the module's own
// `reveal` is what they call). What a hit on the decoy does is
// `weapons/hidden-pig-hit.md` (#683).

import { test, expect } from '@playwright/test'

import {
  DECOY_FALLBACK,
  DECOY_REACH,
  DecoyGoes,
  createHide,
  nearestDisguise,
  startsHidden
} from '../src/lib/game/hide'
import type { Hides } from '../src/lib/game/hide'
import { burst } from '../src/lib/game/blast'
import { createBullets } from '../src/lib/game/bullets'
import { scorch } from '../src/lib/game/droplet'
import { DROPLET, blastReach, lobOf } from '../src/lib/game/grenade'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { createFreeze } from '../src/lib/game/freeze'
import { ObstacleField } from '../src/lib/game/obstacles'
import { pigBoxOn } from '../src/lib/game/pigBox'
import { UNLIMITED } from '../src/lib/game/inventory'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { SKILL } from '../src/lib/game/skills'
import { NO_BODY } from '../src/lib/game/body'
import { NO_POSE } from '../src/lib/game/pose'
import type { MapObject } from '../src/lib/formats/pog'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { terrain } from './fixture'

const pigAt = (x: number, z: number, id = 1): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 1.2,
    pigClass: 8,
    record: 8,
    gone: false,
    hidden: false,
    exertion: 0,
    drop: null
  }) as unknown as Pig

const prop = (name: string, x: number, z: number): MapObject =>
  ({ name, id: 1, type: 0, x, y: 0, z, yaw: 0 }) as unknown as MapObject

/** A scout hidden at `z` beside `near` (nothing: the crate), and what is heard. */
const hiddenBy = (near: string | null, z = 0): { scout: Pig; hides: Hides; heard: BattleEvent[] } => {
  const scout = pigAt(0, z)
  const heard: BattleEvent[] = []
  const objects = near === null ? [] : [prop(near, 10, 0)]
  const hides = createHide(
    { pigs: () => [scout], objects, pickups: () => [], clips: [], claimId: () => 1, pose: NO_POSE, random: () => 0, training: false },
    (event) => heard.push(event)
  )
  hides.begin(scout)
  hides.update(FIRE_FUSE)
  return { scout, hides, heard }
}

test('the disguise is the nearest disguisable prop — and the crate when nothing is near', { tag: '@nodata' }, () => {
  const objects = [
    prop('BUSH2', 1000, 0),
    prop('TREEG', 400, 0),
    // A dummy is not a disguise however close it stands.
    prop('TARGET', 50, 0)
  ]
  expect(nearestDisguise(objects, [], { x: 0, y: 0, z: 0 })).toBe('TREEG')
  // Past the reach, nothing counts: the exe's own fallback.
  expect(nearestDisguise(objects, [], { x: DECOY_REACH + 2000, y: 0, z: 0 })).toBe(DECOY_FALLBACK)
  expect(nearestDisguise([], [], { x: 0, y: 0, z: 0 })).toBe(DECOY_FALLBACK)
})

test('taking it hides the pig and stands the decoy; shedding it does the reverse', { tag: '@nodata' }, () => {
  const scout = pigAt(100, 200)
  scout.carrying.push({ skill: SKILL.HIDE, amount: UNLIMITED })
  const heard: BattleEvent[] = []
  // No clips to time: the disguise lands at the end of the fuse, which is what
  // a bare spec wants.
  const hides = createHide({ pigs: () => [scout], objects: [prop('BUSH1', 150, 200)], pickups: () => [], clips: [], claimId: () => 1, pose: NO_POSE, random: () => 0, training: false }, (event) =>
    heard.push(event)
  )
  expect(hides.begin(scout)).toBe(true)
  hides.update(FIRE_FUSE)
  expect(scout.hidden).toBe(true)
  expect(hides.decoys()).toHaveLength(1)
  expect(hides.decoys()[0]).toMatchObject({ pig: scout.id, model: 'BUSH1', x: 100, z: 200, yaw: 1.2 })
  expect(heard.some((one) => one.kind === 'hid')).toBe(true)
  // exe: 0x47D0BB..0x47D0C3 — `Pig::SetHidden(1)` on a hidden pig does nothing:
  // the use goes off, and the disguise stays the one it was.
  expect(hides.begin(scout)).toBe(true)
  hides.update(FIRE_FUSE)
  expect(hides.decoys()).toHaveLength(1)
  expect(heard.filter((one) => one.kind === 'hid')).toHaveLength(1)
  hides.reveal(scout.id)
  expect(scout.hidden).toBe(false)
  expect(hides.decoys()).toHaveLength(0)
  expect(heard.some((one) => one.kind === 'revealed')).toBe(true)
  // …and revealing a pig that was not hiding says nothing.
  const before = heard.length
  hides.reveal(scout.id)
  expect(heard.length).toBe(before)
})

test.describe('#683 a hit on the decoy', () => {
  test('R1 every disguise holds 20 points: a crate, a bush or a tree', { tag: '@nodata' }, () => {
    for (const near of [null, 'BUSH1', 'TREEG', 'CACTUS']) {
      const { hides } = hiddenBy(near)
      // exe: weapons/espionage.md, 0x47D3D4 — `SetHidden` overwrites the
      // decoy's health with 0xA00 whatever the model's table value
      // (weapons/hidden-pig-hit.md § Its health is 20 points).
      expect(hides.decoys()[0].health, near ?? 'the crate').toBe(20)
    }
  })

  test('R2 a crate standing after its first hit gets 10 points back, once; a bush gets none', { tag: '@nodata' }, () => {
    const crate = hiddenBy(null)
    expect(crate.hides.decoys()[0].model).toBe('CRATE4')
    crate.hides.absorb(crate.scout, 15, undefined)
    // exe: weapons/hidden-pig-hit.md, 0x48DBAE..0x48DBF8 — 5 left, under two
    // thirds of the crate's table 40, `[obj+0x89]` set: += 0x1400 / 4.
    expect(crate.hides.decoys()[0].health).toBe(15)
    crate.hides.absorb(crate.scout, 10, undefined)
    // …and `[obj+0x89]` is cleared by the first (0x48DBE1): no second time.
    expect(crate.hides.decoys()[0].health).toBe(5)
    const bush = hiddenBy('BUSH1')
    bush.hides.absorb(bush.scout, 15, undefined)
    // exe: 0x48D2B9 — `[obj+0xB2]` is 0 for the bushes and trees.
    expect(bush.hides.decoys()[0].health).toBe(5)
  })

  test('R3 a hit bigger than what is left breaks it: the pig takes the left-over as plain damage, in a puff', { tag: '@nodata' }, () => {
    // The issue's repro: a bush, a hit of 30.
    const { scout, hides, heard } = hiddenBy('BUSH1')
    hides.absorb(scout, 30, undefined)
    // exe: weapons/hidden-pig-hit.md, 0x48DB4E — the left-over, 30 − 20,
    // through `Pig::TakeDamage(rest, 0)`; the pig revealed (0x48DB58).
    expect(scout.health).toBe(65)
    expect(scout.hidden).toBe(false)
    expect(hides.decoys()).toHaveLength(0)
    // exe: 0x48DAFB — the WHOLE hit's number floats over the decoy.
    expect(heard.find((one) => one.kind === 'damaged' && one.structure === true)).toMatchObject({ amount: 30 })
    // exe: 0x47D3F4..0x47D408 then 0x48D8D3 — the unhide marks the decoy, and
    // the break handler goes in effect 6, the small puff.
    const revealed = heard.find((one) => one.kind === 'revealed')
    expect(revealed).toMatchObject({ broke: { goes: DecoyGoes.Puff, at: { x: 0, y: 0, z: 0 } } })
    // exe: 0x467AC0 — `Pig::TakeDamage` is the damage alone: its number, and no
    // sound (the squeal is kept off), no face, no freeze, no smoke.
    const onPig = heard.filter((one) => one.kind === 'damaged' && one.pig === scout.id)
    expect(onPig).toEqual([expect.objectContaining({ amount: 10, ownSound: true })])
    expect(heard.some((one) => one.kind === 'hit' || one.kind === 'frozen' || one.kind === 'scorched')).toBe(false)
  })

  test('R3 a hit no bigger than what is left breaks it with the pig unhurt, in grey smoke', { tag: '@nodata' }, () => {
    for (const amount of [20, 20.5]) {
      const { scout, hides, heard } = hiddenBy('TREEG')
      hides.absorb(scout, amount, undefined)
      // exe: weapons/hidden-pig-hit.md, 0x48DB36..0x48DB48 — the left-over cut
      // to whole points toward zero is 0, so `TakeDamage` and the unhide are
      // skipped; the break handler's own unhide leaves `[decoy+0xB3]` at 0
      // and it goes in effect 0x3E (0x48D909).
      expect(scout.health, `a hit of ${amount}`).toBe(75)
      expect(scout.hidden).toBe(false)
      expect(heard.find((one) => one.kind === 'revealed')).toMatchObject({ broke: { goes: DecoyGoes.Smoke } })
      expect(heard.some((one) => one.kind === 'damaged' && one.pig === scout.id)).toBe(false)
    }
  })

  test('R3 a hit that leaves it a point or more: it stands, the pig unhurt and still hidden', { tag: '@nodata' }, () => {
    const { scout, hides, heard } = hiddenBy('BUSH1')
    hides.absorb(scout, 19, undefined)
    // exe: 0x48DB20 — `[obj+0x4C]` over 0x7F: it stands.
    expect(scout.hidden).toBe(true)
    expect(hides.decoys()[0].health).toBe(1)
    expect(scout.health).toBe(75)
    expect(heard.some((one) => one.kind === 'revealed')).toBe(false)
  })

  test('…and a pig that is not hiding has no decoy to hit', { tag: '@nodata' }, () => {
    const { scout, hides, heard } = hiddenBy('BUSH1')
    hides.reveal(scout.id)
    const before = heard.length
    hides.absorb(scout, 30, undefined)
    expect(heard.length).toBe(before)
    expect(scout.health).toBe(75)
  })
})

/** A gun at the origin firing `skill` down +z at a scout hidden 512 away, the
 * round's decoy wired the way the engine wires it (lib/game/engine.ts). */
function rangeOnHidden(skill: number): { scout: Pig; hides: Hides; heard: BattleEvent[]; soaked: number[]; frozen: () => boolean } {
  const { scout, hides, heard } = hiddenBy('BUSH1', 512)
  const freeze = createFreeze((event) => heard.push(event), () => 0, false)
  const shooter = pigAt(0, 0, 99)
  shooter.heading = 0
  shooter.holding = skill
  const soaked: number[] = []
  const bullets = createBullets(
    {
      pigs: () => [scout],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      // 0.5 rolls a jitter of zero: every pellet flies the sights' line.
      random: () => 0.5,
      freeze,
      disguises: {
        box: hides.box,
        absorb: (pig, amount, by) => {
          soaked.push(amount)
          hides.absorb(pig, amount, by)
        }
      }
    },
    (event) => heard.push(event)
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(1 / 60)
  return { scout, hides, heard, soaked, frozen: () => freeze.frozen(scout) }
}

test.describe('#683 a round on a hidden pig', () => {
  test('R4 the medic dart does nothing at all', { tag: '@nodata' }, () => {
    const { scout, hides, heard, soaked } = rangeOnHidden(17)
    // exe: weapons/hidden-pig-hit.md, 0x43832D — the dart meets the decoy with
    // its row's amount, 0 for kind 0x24.
    expect(soaked, 'the dart met the decoy').toEqual([0])
    // exe: weapons/hidden-pig-hit.md, 0x48D9AB — row 0 on the decoy returns at
    // once; `Pig::HitByProjectile` and its heal (0x4787F8) are not reached.
    expect(hides.decoys()[0].health).toBe(20)
    expect(scout.hidden).toBe(true)
    expect(heard.some((one) => one.kind === 'healed' || one.kind === 'damaged' || one.kind === 'hit')).toBe(false)
  })

  test('R4 the tranquilliser dart breaks a fresh decoy exactly: the pig revealed unhurt and awake', { tag: '@nodata' }, () => {
    const { scout, heard, soaked, frozen } = rangeOnHidden(18)
    expect(soaked, 'the dart met the decoy with its row\'s 20').toEqual([20])
    // exe: weapons/hidden-pig-hit.md § The rounds, one by one — kind 0x36's
    // 20 on a 20-point decoy: broken exactly, grey smoke; the freeze bit is
    // `HitByProjectile`'s (0x47893E), not reached.
    expect(scout.hidden).toBe(false)
    expect(scout.health).toBe(75)
    expect(frozen()).toBe(false)
    expect(heard.find((one) => one.kind === 'revealed')).toMatchObject({ broke: { goes: DecoyGoes.Smoke } })
    expect(heard.some((one) => one.kind === 'hit')).toBe(false)
  })

  test('R5 a shotgun pellet hits the decoy on its own, with no ×5', { tag: '@nodata' }, () => {
    const amounts: number[] = []
    const scout = pigAt(0, 512)
    scout.hidden = true
    const shooter = pigAt(0, 0, 99)
    shooter.heading = 0
    shooter.holding = 12
    const bullets = createBullets(
      {
        pigs: () => [scout],
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([]),
        mines: { tread: () => false },
        pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
        random: () => 0.5,
        disguises: { box: () => pigBoxOn(scout.position), absorb: (_pig, amount) => void amounts.push(amount) }
      },
      () => {}
    )
    expect(bullets.fire(shooter, 0)).toBe(true)
    for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(1 / 60)
    // exe: weapons/hidden-pig-hit.md, 0x43832D — `Projectile::OnHit` hands the
    // decoy the row's +0x0C whole: 384, 3 points a pellet, and the
    // multiplier is `HitByProjectile`'s (0x478B00), not reached.
    expect(amounts).toEqual(new Array(10).fill(3))
  })
})

test('#683 a blast on a hidden pig: the decoy takes the share, and the pig only the left-over', { tag: '@nodata' }, () => {
  const { scout, hides, heard } = hiddenBy('BUSH1')
  const flung: Pig[] = []
  burst(
    { x: 0, y: 0, z: 0 },
    { damage: 30 * DAMAGE_UNIT, reach: blastReach(1024) },
    { pigs: () => [scout], targets: [], present: () => true, training: false, fling: (pig) => void flung.push(pig), disguises: hides },
    (event) => heard.push(event)
  )
  // exe: weapons/fire/phantom-sweep.md, 0x406A3F — the pig's body is not a
  // candidate, so its blast arm (0x477C22) does not run: no throw, no smoke,
  // no winding; weapons/espionage.md, 0x48EB2E — the decoy takes the falloff
  // and hands the left-over on as plain damage (0x48DB4E).
  expect(scout.health).toBe(65)
  expect(scout.hidden).toBe(false)
  expect(flung).toHaveLength(0)
  expect(scout.exertion).toBe(0)
  expect(heard.some((one) => one.kind === 'scorched')).toBe(false)
  expect(heard.find((one) => one.kind === 'revealed')).toMatchObject({ broke: { goes: DecoyGoes.Puff } })
})

test('#683 a fire-rain droplet on a hidden pig: the decoy takes its 25, the pig 5, no smoke and no throw', { tag: '@nodata' }, () => {
  const { scout, hides, heard } = hiddenBy('BUSH1')
  const row = lobOf(DROPLET)
  if (row === null) throw new Error('the droplet has no row')
  const tossed: Pig[] = []
  scorch(scout, { x: 0, y: 0, z: 100 }, row, { training: false, toss: (pig) => void tossed.push(pig), disguises: hides }, (event) => heard.push(event), undefined)
  // exe: weapons/hidden-pig-hit.md § The rounds, one by one — a droplet's 25
  // on the 20-point decoy: broken, a puff, 5 points to the pig; the droplet's
  // own arm in `Pig::OnHit` (0x477DAD), its smoke and toss, is not reached.
  expect(scout.health).toBe(70)
  expect(scout.hidden).toBe(false)
  expect(tossed).toHaveLength(0)
  expect(heard.some((one) => one.kind === 'scorched')).toBe(false)
  expect(heard.find((one) => one.kind === 'revealed')).toMatchObject({ broke: { goes: DecoyGoes.Puff } })
})

test('the cover lasts one round: the pig\'s own turn starting drops it', { tag: '@nodata' }, () => {
  const scout = pigAt(0, 0)
  const hides = createHide({ pigs: () => [scout], objects: [], pickups: () => [], clips: [], claimId: () => 1, pose: NO_POSE, random: () => 0, training: false }, () => {})
  hides.begin(scout)
  hides.update(FIRE_FUSE)
  expect(scout.hidden).toBe(true)
  hides.turnStarted(scout)
  expect(scout.hidden).toBe(false)
  expect(hides.decoys()).toHaveLength(0)
})

test('the enemy\'s spies start the battle hidden — the player\'s do not', { tag: '@nodata' }, () => {
  const spy = pigAt(0, 0)
  spy.carrying.push({ skill: SKILL.HIDE, amount: UNLIMITED })
  const grunt = pigAt(0, 0, 2)
  expect(startsHidden(spy, true, false)).toBe(true)
  expect(startsHidden(spy, false, false)).toBe(false)
  expect(startsHidden(grunt, true, false)).toBe(false)
})
