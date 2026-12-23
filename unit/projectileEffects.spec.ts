// PHASE 002 (domain) — WHAT HANGS ON A PROJECTILE (#807): who gets the fuse 0x1D, the
// fire-rain flame 0x23, the jetpack's exhaust 0x21 and 0x22 and the trails 0x14..0x17
// and 0x1B, on which frame, where it stands after that, and what ends it. The register over a list of its own; pure, no
// Electron. In a whole engine: unit/projectileEffectsBattle.spec.ts.
//
// Read in the disasm repo: `weapons/fire/constructor-other-switch.md`,
// `weapons/fire/rocket-trail.md`, `effects/fuse.md`, `effects/fire-rain-flame.md`,
// `effects/system.md`, `effects/child-first-update.md`, `effects/jetpack-exhaust.md`,
// `weapons/jetpack-doused.md`. What each lays is unit/trail.spec.ts, flameTrail, fuse,
// dropletFlame and jetpackScreen.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import { ARMING_FRAMES, HOMING_KIND } from '../src/lib/game/homing'
import { hungId, trailMotes } from '../src/lib/game/hungEffect'
import type { HungEffect } from '../src/lib/game/hungEffect'
import { PuffId } from '../src/lib/game/hurtPuff'
import { JETPACK_KIND } from '../src/lib/game/jetpack'
import type { Point } from '../src/lib/game/pose'
import { createProjectileEffects } from '../src/lib/game/projectileEffects'
import type { Carrier, ProjectileEffects } from '../src/lib/game/projectileEffects'
import { MINE_LAYER } from '../src/lib/game/grenade'
import { lobTrail, trailOf } from '../src/lib/game/trailMap'

/** A draw that shakes nothing (0x48A6D6). */
const STILL = (): number => 0.5

const ORIGIN: Point = { x: 0, y: 0, z: 0 }
const along = (x: number): Point => ({ x, y: 0, z: 0 })

interface Rig {
  field: EffectField
  hangs: ProjectileEffects
  /** One of the exe's frames: every projectile here has ended one more, and then the
   * walk (lib/game/engine.ts). `during` is what happens as they are updated. */
  frame: (carriers: Carrier[], during?: () => void) => void
  hung: () => HungEffect[]
  ids: () => number[]
  /** Where the puffs of the first trail in the list are. */
  puffs: () => number[][]
}

const rig = (): Rig => {
  const field = createEffectField(STILL)
  const hangs = createProjectileEffects(field, STILL)
  const ended = new Map<Carrier['key'], number>()
  const count = (one: Carrier): Carrier => {
    const frames = (ended.get(one.key) ?? 0) + 1
    ended.set(one.key, frames)
    return { ...one, frames }
  }
  const hung = (): HungEffect[] => field.all().flatMap((one) => (one.hung === null ? [] : [one.hung]))
  return {
    field,
    hangs,
    frame(carriers, during = () => {}) {
      field.owe(FRAME_SECONDS)
      during()
      hangs.update(carriers.map(count))
      field.walk()
    },
    hung,
    ids: () => hung().map((one) => hungId(one.art)),
    puffs: () => (hung().length === 0 ? [] : trailMotes(hung()[0].art).map((one) => [one.x, one.y, one.z]))
  }
}

/** A projectile of `kind` just made at `at`, one object as long as `key` is. */
const flying = (kind: number, at: Point, more: Partial<Carrier> = {}): Carrier => ({
  key: `kind ${kind}`,
  kind,
  trail: trailOf(kind),
  at,
  velocity: along(300),
  frames: 0,
  arming: 0,
  sinking: false,
  ...more
})

const close = (got: number[][], want: number[][]): void => {
  expect(got).toHaveLength(want.length)
  got.forEach((one, i) => one.forEach((v, axis) => expect(v).toBeCloseTo(want[i][axis], 9)))
}

test('R2 a trail of the update map is made on the second counted frame', { tag: '@nodata' }, () => {
  const { frame, ids, puffs } = rig()
  frame([flying(10, ORIGIN)])
  expect(ids()).toEqual([])
  frame([flying(10, along(500))])
  // exe: constructor-other-switch.md — the dispatch taken the update the age reaches 2
  // (0x43674D); 0x488CCC — Init's one particle where it is made, at the bazooka's
  // rocket itself (0x43676D, offset zero).
  expect(ids()).toEqual([0x14])
  // exe: effects/child-first-update.md § The two cases — nothing stood behind the
  // rocket in the list, so the walk ended with it: not stepped yet.
  expect(puffs()).toEqual([[500, 0, 0]])
  frame([flying(10, along(1000))])
  expect(puffs()).toEqual([
    [500, 0, 0],
    [750, 0, 0],
    [1000, 0, 0]
  ])
})

test('#807: a trail is stepped in the frame that makes it when anything stands behind its projectile', { tag: '@nodata' }, () => {
  // exe: effects/child-first-update.md, 0x4A896B — the next is saved before the update,
  // so with one the walk goes on to the end, the new effect at it.
  const stepped = [
    [500, 0, 0],
    [500, 0, 0],
    [500, 0, 0]
  ]
  // A projectile made after it…
  const pair = rig()
  const other = flying(4, ORIGIN, { key: 'later' })
  pair.frame([flying(10, ORIGIN), other])
  pair.frame([flying(10, along(500)), other])
  expect(pair.puffs()).toEqual(stepped)
  // …or an effect made after it, but not one from before.
  const after = rig()
  after.frame([flying(10, ORIGIN)])
  after.field.puff(PuffId.Hurt, ORIGIN, ORIGIN)
  after.frame([flying(10, along(500))])
  expect(after.puffs()).toEqual(stepped)
  const before = rig()
  before.field.puff(PuffId.Hurt, ORIGIN, ORIGIN)
  before.frame([flying(10, ORIGIN)])
  before.frame([flying(10, along(500))])
  expect(before.puffs()).toEqual([[500, 0, 0]])
})

test('R2 a carrier that arms counts no age until it is out of state 0', { tag: '@nodata' }, () => {
  // exe: weapons/fire/past-its-life.md — the age is counted only in states 2, 4 and 5
  // (0x436727..0x436738), ahead of the state machine, and state 0 is left the frame its
  // timer, one a frame, is PAST the row's count (0x436961, `jbe`). The homing missile's
  // is twelve (lib/game/homing.ts, `ARMING_FRAMES`): out of state 0 on its thirteenth
  // frame, so its fifteenth is its second of seeking, when the trail is made
  // (`weapons/fire/rocket-trail.md` § What the player sees).
  const { frame, ids } = rig()
  for (let k = 1; k <= 14; k++) {
    frame([flying(HOMING_KIND, along(k * 100), { arming: ARMING_FRAMES })])
    expect([k, ids()]).toEqual([k, []])
  }
  frame([flying(HOMING_KIND, along(1500), { arming: ARMING_FRAMES })])
  expect(ids()).toEqual([0x14])
})

test('R2 the constructor hangs a grenade\'s 0x15, a charge\'s fuse and a droplet\'s flame, and nothing on a gas shell', { tag: '@nodata' }, () => {
  // exe: constructor-other-switch.md, 0x4323F3 — kinds 24..33 and 37 to 0x43247B, 52
  // and 53 to 0x432414, 21 to 0x4324BB; kind 4 to none.
  const { hangs, ids, hung } = rig()
  for (const kind of [24, 33, 37, 52, 53, 21, 4]) hangs.made(flying(kind, along(kind)))
  expect(ids()).toEqual([0x15, 0x15, 0x15, 0x1d, 0x1d, 0x23])
  // exe: effects/fuse.md, 0x432447 — the fuse 0x3C up, the others at the projectile.
  expect(hung().map((one) => one.seat?.at)).toEqual([
    along(24),
    along(33),
    along(37),
    { x: 52, y: -60, z: 0 },
    { x: 53, y: -60, z: 0 },
    along(21)
  ])
})

test('#807: what the constructor hung is stepped in the frame that fired the projectile, where it then is', { tag: '@nodata' }, () => {
  const { hangs, frame, puffs } = rig()
  hangs.made(flying(24, ORIGIN))
  // exe: effects/child-first-update.md — a pig always has something behind it, and the
  // projectile is updated before what hangs on it; 0x48A62D re-places it first. Init's
  // particle (0x488D87) and six along the way.
  // The place is the remake's own: one move out at its first update, where the exe's
  // stands where it was born (docs/facts/weapons/trails.md, the trail's [gap]).
  frame([flying(24, along(60))])
  expect(puffs().map(([x]) => x)).toEqual([0, 10, 20, 30, 40, 50, 60])
})

test('R2 the missiles\' 0x14 hangs 200 behind along the way they moved, and swings with it', { tag: '@nodata' }, () => {
  // exe: weapons/fire/rocket-trail.md — 0x4367AD's offset (0, −200, 0) turned by the
  // matrix whose +y is the frame's movement over its length (0x436163..0x436297;
  // 0x48A428..0x48A488): −200 along the way it moved.
  const { frame, puffs } = rig()
  for (const x of [0, 300, 600]) frame([flying(46, along(x))])
  // Flying along +x: the effect stands at 600 − 200.
  close(puffs().slice(-1), [[400, 0, 0]])
  // Turned onto +z: it swings round behind, at z − 200.
  frame([flying(46, { x: 600, y: 0, z: 300 })])
  close(puffs().slice(-1), [[600, 0, 100]])
  // A frame it does not move keeps the last frame's matrix.
  frame([flying(46, { x: 600, y: 0, z: 300 })])
  close(puffs().slice(-1), [[600, 0, 100]])
})

test('R2 exe defect: the trail\'s first position stands on a stale rotate byte, 200 below the missile in a fresh slot', { tag: '@nodata' }, () => {
  // exe: weapons/fire/rocket-trail.md — 0x487620 takes the first position at 0x487756
  // before 0x4878DB writes `[+0xD0]`; a fresh slot holds 0 there (effects/pool.md), so
  // the offset (0, −200, 0) is taken unturned: 200 straight below, up-positive in the
  // exe. Init's particle is laid there, and the first update's halfway particle
  // measured from it.
  const { frame, puffs } = rig()
  const at = (x: number): Point => ({ x, y: -1000, z: 0 })
  frame([flying(34, at(0))])
  frame([flying(34, at(300))])
  const below = -1000 + 200
  close(puffs(), [[300, below, 0]])
  frame([flying(34, at(600))])
  // From the first update on the byte is 1: 200 behind, and halfway between there and
  // the stale first position.
  close(puffs(), [
    [300, below, 0],
    [(300 + 400) / 2, (below - 1000) / 2, 0],
    [400, -1000, 0]
  ])
})

test('R2 the flame throwers\' 0x1B is made on the flame\'s second frame and lays its line along the way it was sent', { tag: '@nodata' }, () => {
  // exe: weapons/fire/flame-trail.md — the update's map hangs 0x1B on kinds 23 and 45
  // (slots 5 and 10, 0x4368A2), made the update the age reaches 2 with no arming (row
  // +0x14 is 0); Init 0x488E77 lays five from the flame forward along its pitch and yaw
  // at birth, 25, 51, 76 and 102 for a level shot (the direction (128, 0, 0)).
  for (const kind of [23, 45]) {
    const { hangs, frame, ids, puffs } = rig()
    const sent = along(149)
    hangs.made(flying(kind, ORIGIN, { velocity: sent }))
    frame([flying(kind, ORIGIN, { velocity: sent })])
    expect(ids()).toEqual([])
    // A blast's shove after birth turns the flight, not the line: the direction is the
    // pitch and yaw the flame was made with (0x4368BF, 0x4368C6).
    frame([flying(kind, along(149), { velocity: { x: 0, y: 0, z: 149 } })])
    expect(ids()).toEqual([0x1b])
    expect(puffs().map(([x]) => x)).toEqual([149, 174, 200, 225, 251])
    // exe: 0x48B19D — and five a frame from the next, from where it is now.
    frame([flying(kind, along(298), { velocity: sent })])
    expect(puffs().slice(5).map(([x]) => x)).toEqual([298, 323, 349, 374, 400])
  }
})

test('R2 its projectile gone, an effect lays nothing more and leaves the list with its last puff', { tag: '@nodata' }, () => {
  const { frame, ids, puffs, hung } = rig()
  for (const x of [0, 300, 600]) frame([flying(12, along(x))])
  const laid = puffs().length
  frame([])
  // exe: 0x48A607, 0x48A9A4 — it parks, and the arm is passed by: 0x15's puffs, age
  // step 20, are out in five frames (0x48A783), the last laid having stepped one.
  expect(hung()[0].seat).toBeNull()
  expect(puffs().length).toBeLessThanOrEqual(laid)
  let frames = 1
  while (ids().length > 0) {
    frame([])
    frames++
  }
  expect(frames).toBe(4)
})

test('#807: water finishes what hangs on any projectile, puffs and all, in the step it douses it', { tag: '@nodata' }, () => {
  // exe: effects/fire-rain-flame.md § Its end, 0x437E0B..0x437E29 — on every kind the
  // douse arm finishes the first effect on the projectile's chain (0x48CC80); the walk
  // deletes it after its own update that step (0x4A8985).
  for (const kind of [10, 24, 34, 52, 21]) {
    const { hangs, frame, ids } = rig()
    hangs.made(flying(kind, ORIGIN))
    for (const x of [0, 300, 600]) frame([flying(kind, along(x))])
    expect(ids(), `kind ${kind}`).toHaveLength(1)
    frame([flying(kind, along(600), { sinking: true })])
    expect(ids(), `kind ${kind}`).toEqual([])
    for (let k = 0; k < 4; k++) frame([flying(kind, along(600), { sinking: true })])
    expect(ids(), `kind ${kind}, going down`).toEqual([])
  }
})

test('#807: a projectile doused before its second frame never gets its trail', { tag: '@nodata' }, () => {
  // exe: 0x435F8E..0x43600C — a sinking projectile's update goes no further than the
  // sink, and the map is not reached.
  const { frame, ids } = rig()
  frame([flying(10, ORIGIN)])
  for (let k = 0; k < 5; k++) {
    frame([flying(10, ORIGIN, { sinking: true })])
    expect(ids()).toEqual([])
  }
})

test('#807: a mine shell\'s child loses its trail as it lands, and a laid charge keeps its fuse', { tag: '@nodata' }, () => {
  // exe: 0x437F82..0x437FA0 on the ground and 0x43850A..0x438530 on a body — kinds
  // 38..41 alone; a charge's arm goes to 0x437FA5.
  const mine = rig()
  const child = (at: Point): Carrier => flying(38, at, { trail: lobTrail(MINE_LAYER, 38) })
  mine.hangs.made(child(ORIGIN))
  mine.frame([child(along(100))])
  expect(mine.ids()).toEqual([0x14])
  mine.frame([], () => mine.hangs.landed(child(along(200))))
  expect(mine.ids()).toEqual([])
  const charge = rig()
  charge.hangs.made(flying(53, ORIGIN))
  charge.frame([flying(53, ORIGIN)], () => charge.hangs.landed(flying(53, ORIGIN)))
  for (let k = 0; k < 30; k++) charge.frame([flying(53, ORIGIN)])
  expect(charge.ids()).toEqual([0x1d])
  expect(charge.hung()[0].seat?.at).toEqual({ x: 0, y: -60, z: 0 })
})

test('#807: an effect goes by its projectile\'s frames, and by the battle\'s once that is gone', { tag: '@nodata' }, () => {
  // exe: effects/system.md — one update a world step, after its projectile's. Here a
  // projectile's frames end on steps of its own (docs/facts/time.md).
  const { field, hangs, puffs } = rig()
  const step = (carriers: Carrier[]): number => {
    field.owe(FRAME_SECONDS / 2)
    hangs.update(carriers)
    field.walk()
    return puffs().length
  }
  hangs.made(flying(24, ORIGIN))
  // Init's particle, and six more on each frame's end.
  expect([0, 1, 1, 2, 2].map((frames) => step([flying(24, along(frames * 60), { frames })]))).toEqual([1, 7, 7, 13, 13])
  // Gone: that step is its third frame, and then every other one is a frame. At an age
  // step of 20 Init's one and the first frame's six are out on the fifth, the second
  // frame's on the sixth.
  expect([1, 2, 3, 4, 5, 6, 7].map(() => step([]))).toEqual([13, 13, 13, 13, 6, 6, 0])
})

/** 50's pack, 100 over the ground at `x`, launched along +z. */
const pack = (at: Point, more: Partial<Carrier> = {}): Carrier =>
  flying(JETPACK_KIND, at, { key: 'pack', velocity: { x: 0, y: -24, z: 24 }, ...more })
const up = (y: number): Point => ({ x: 0, y, z: 0 })

test('#807: the constructor hangs the exhaust on the pack, 0x21 and then the 0x22 its Init builds', { tag: '@nodata' }, () => {
  const { hangs, frame, ids, hung } = rig()
  hangs.made(pack(up(-1000)))
  // exe: 0x432515, 0x488D58 — both with the pack, at the same offset: 150 below and 100
  // behind the way it was launched (0x4324F7..0x432547). Kind 47 is in no trail map.
  expect(ids()).toEqual([0x21, 0x22])
  expect(hung().map((one) => one.seat?.at)).toEqual(Array(2).fill({ x: 0, y: -850, z: -100 }))
  // exe: 0x48A428..0x48A488 — not turned with it: the rotate byte is 0 (0x4878D5).
  frame([pack({ x: 0, y: -1024, z: 24 })])
  frame([pack({ x: 0, y: -1000, z: -76 }, { velocity: { x: 0, y: 24, z: -100 } })])
  expect(hung().map((one) => one.seat?.at)).toEqual(Array(2).fill({ x: 0, y: -850, z: -176 }))
  expect(ids()).toEqual([0x21, 0x22])
})

test('#807: the let-go ends the jet in the pack\'s next frame and hangs 0x14 behind the smoke, and the water takes the smoke', { tag: '@nodata' }, () => {
  const { hangs, frame, field, ids, puffs, hung } = rig()
  hangs.made(pack(up(-1000)))
  for (let k = 0; k < 5; k++) frame([pack(up(-1000))])
  hangs.letGo(pack(up(-1356)))
  // exe: 0x435DF8..0x435E16 — the first on the pack's chain, 0x21, is finished ahead of
  // the world's step; 0x435E1B — then 0x14 is made, at the pack.
  expect(ids()).toEqual([0x21, 0x22, 0x14])
  expect(hung().map((one) => one.finished)).toEqual([true, false, false])
  expect(hung()[2].seat?.at).toEqual(up(-1356))
  // A step of the battle in which no frame of the pack ends changes nothing.
  field.owe(FRAME_SECONDS / 2)
  field.walk()
  expect(ids()).toEqual([0x21, 0x22, 0x14])
  frame([pack(up(-1400))])
  expect(ids()).toEqual([0x22, 0x14])
  // exe: 0x437E0B..0x437E29 — the douse finishes the first there is now: 0x22 goes, and
  // 0x14 rides the pack down (weapons/jetpack-doused.md § A pack let go, then doused).
  frame([pack(up(-1400), { sinking: true })])
  expect(ids()).toEqual([0x14])
  // exe: 0x435FCA, 0x48ACFE — two a frame down the way the sink takes it.
  frame([pack(up(-1368), { sinking: true })])
  expect(ids()).toEqual([0x14])
  expect(puffs().slice(-2)).toEqual([
    [0, -1384, 0],
    [0, -1368, 0]
  ])
  frame([])
  expect(puffs().length).toBeGreaterThan(0)
})

test('#807: the water takes the jet of a pack still ridden, and the smoke follows it down', { tag: '@nodata' }, () => {
  const { hangs, frame, ids } = rig()
  hangs.made(pack(up(-1000)))
  for (let k = 0; k < 5; k++) frame([pack(up(-1000))])
  // exe: 0x437E0B..0x437E29 — one effect, and once.
  for (let k = 0; k < 25; k++) {
    frame([pack(up(-900 + k * 32), { sinking: true })])
    expect(ids(), `S${k}`).toEqual([0x22])
  }
  // exe: weapons/jetpack-doused.md § When 0x22 is deleted — S43, the pack gone at S25.
  for (let k = 25; k < 43; k++) frame([])
  expect(ids()).toEqual([0x22])
  frame([])
  expect(ids()).toEqual([])
})

test('#807: a let-go and a douse in one frame both finish the jet, and the smoke rides down', { tag: '@nodata' }, () => {
  // exe: 0x435DF8 comes with the input and 0x437E0B with the contacts, both ahead of the
  // walk that deletes (0x4A8985): the jet still stands first for the second.
  const { hangs, frame, ids } = rig()
  hangs.made(pack(up(-1000)))
  frame([pack(up(-1000))])
  hangs.letGo(pack(up(-1000)))
  frame([pack(up(-900), { sinking: true })])
  expect(ids()).toEqual([0x22, 0x14])
})

test('#807: a pack that bursts before its next frame takes the finished jet with it', { tag: '@nodata' }, () => {
  // exe: 0x48A5FB — no parent is found, and the update is its last all the same.
  const { hangs, frame, ids } = rig()
  hangs.made(pack(up(-1000)))
  frame([pack(up(-1000))])
  hangs.letGo(pack(up(-1000)))
  frame([])
  expect(ids()).toEqual([0x22, 0x14])
})

test('#807: the pool keeps 0x1B, 0x21 and 0x23, and no other of these', { tag: '@nodata' }, () => {
  // exe: effects/pool.md — the ids the allocator passes by when it looks for the
  // oldest to take: 0x1B, 0x21, 0x23, 0x35, 0x3A and 0x3B.
  const { hangs, frame, field } = rig()
  const all = [23, 21, 24, 18, 48, 10, 53, JETPACK_KIND].map((kind) => flying(kind, ORIGIN))
  for (const one of all) hangs.made(one)
  for (let k = 0; k < 2; k++) frame(all)
  const kept = field.all().flatMap(({ hung, kept: keeps }) => (hung !== null && keeps ? [hungId(hung.art)] : []))
  // One each, and the pack's second.
  expect(field.all()).toHaveLength(all.length + 1)
  expect(kept.sort()).toEqual([0x1b, 0x21, 0x23])
})

test('#807: nothing that hangs on a projectile holds the turn', { tag: '@nodata' }, () => {
  // The remake's: the projectile itself is waited on, and what the exe waits on is
  // senyaak/pigs-of-worldwar#1189.
  const { hangs, frame, field, ids } = rig()
  for (const kind of [24, 53, 21, JETPACK_KIND]) hangs.made(flying(kind, ORIGIN))
  frame([])
  expect(ids()).toHaveLength(5)
  expect(field.busy()).toBe(false)
})
