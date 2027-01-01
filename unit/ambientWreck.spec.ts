// PHASE 002 (domain) — A DOWNED AMBIENT AIRSHIP'S WRECK: its bang, its blast of
// a point, its one streamer, and its crate of 57, 58 or 59 falling straight
// down to where it stops, or into the water. Pure.
//
// `[exe]` `objects/airship.md` § The wreck and `objects/airship-crate-fall.md`
// (the disasm repo): the wreck arm (0x49ABB9) plays E_1 (0x49AC56), raises a
// blast of id 0x43 for 0x80 (0x49ACC3) and effect 2 (0x49ACFD), and off the
// training ground with fewer than five pickups alive makes a skill crate by
// `rand() % 3` (0x49AD4A..0x49AFE0), at rest, under plain gravity, which stops
// dead at the ground (0x466200) or sinks in water (0x4648FC). The flight and
// the hit are unit/ambientHits.spec.ts. lib/game/ambientWreck.ts,
// lib/game/wokenCrates.ts, lib/game/ambientAirships.ts and the scenery's
// `fallFrom` (lib/game/scenery.ts).

import { expect, test } from '@playwright/test'

import { createAmbientAirships } from '../src/lib/game/ambientAirships'
import { AMBIENT_WRECK, PICKUPS_FULL, crateDrop, wreckAmbient } from '../src/lib/game/ambientWreck'
import type { AmbientWreckWorld } from '../src/lib/game/ambientWreck'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { awakeCount } from '../src/lib/game/battle/awake'
import type { AwakeParts } from '../src/lib/game/battle/awake'
import { settling } from '../src/lib/game/battle/waits'
import { stillCore } from './stillCore'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { createHulls } from '../src/lib/game/hullDamage'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { exeRand, seeded } from '../src/lib/game/random'
import type { Rand } from '../src/lib/game/random'
import { createScenery } from '../src/lib/game/scenery'
import type { Scenery } from '../src/lib/game/scenery'
import { SKILL } from '../src/lib/game/skills'
import { createWrecks } from '../src/lib/game/wreck'
import { crateWorldOf } from '../src/lib/game/crateWorld'
import { CRATE_SINK, SINK_FRAMES, createWokenCrates } from '../src/lib/game/wokenCrates'
import type { WokenCrates } from '../src/lib/game/wokenCrates'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'

/** A whole exe frame, and a hair over. */
const FRAME = FRAME_SECONDS + 1e-9
/** CRATE1's half-height: its box's bottom is 96 under its centre
 * (`objects/pickup-height.md`, 0x4643AF; the record's box, lib/game/scriptDrop.ts). */
const HALF = 96

/** A blast world with `pigs` in it and nothing else. */
const world = (
  pigs: Pig[],
  over: Partial<AmbientWreckWorld>,
  emit: (event: BattleEvent) => void
): AmbientWreckWorld => ({
  pigs: () => pigs,
  targets: [],
  present: () => true,
  training: false,
  buildings: createWrecks({
    objects: [],
    pigs: () => pigs,
    random: seeded(7),
    inside: () => false,
    firing: () => false,
    mounts: () => [],
    evict: () => [],
    setDown: () => {},
    hulls: createHulls({ objects: [], mounts: () => [] }, emit),
    ambient: { standing: () => [], blasted: () => {} },
    revive: () => {},
    patches: SHIPPED_PATCHES
  }, emit),
  alive: () => 0,
  rand: () => 0,
  fall: () => {},
  ...over
})

/** A crate field with nothing on it but what the battle makes, on `ground`. */
const field = (heard: BattleEvent[], ground: (x: number, z: number) => number = () => 0): Scenery =>
  createScenery(
    [],
    false,
    false,
    () => {
      throw new Error('no acting pig asked here')
    },
    () => {
      throw new Error('nothing drops in under a canopy here')
    },
    ground,
    () => 0,
    (event) => heard.push(event),
    () => false
  )

const pigAt = (x: number, z: number): Pig =>
  ({
    id: 1,
    name: 'P1',
    index: 0,
    health: 0,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/** Which way it was made facing, and still is: no turn (0x46444D). */
const LEVEL = { x: 0, y: 0, z: 0, w: 1 }

/** The scenery and the awake crates over it, wired as the engine wires them, the
 * ground `ground` under (x, z) (game Y-down; flat at 0 unless given). */
const fallen = (
  heard: BattleEvent[],
  {
    ground = () => 0,
    water = false,
    rand = () => 0
  }: { ground?: (x: number, z: number) => number; water?: boolean; rand?: Rand } = {}
): { scenery: Scenery; crates: WokenCrates } => {
  const scenery = field(heard, ground)
  const crates = createWokenCrates(
    crateWorldOf({
      scenery,
      airDrops: { live: () => [], taken: () => {}, touched: () => false },
      ground: { height: ground, normal: () => ({ x: 0, y: -1, z: 0 }), tileType: () => (water ? 4 : 0) },
      isWater: () => water,
      pigs: () => [],
      everyone: () => [],
      mounts: () => [],
      airship: () => null,
      metVehicle: () => false,
      tossed: () => false,
      loose: () => [],
      computer: () => false,
      blow: () => {},
      medals: () => ({ spin: () => {} }),
      rand
    }),
    (event) => heard.push(event)
  )
  return { scenery, crates }
}

/** How far each of the box's two lowest-corner heights is under the ground at
 * that corner, game units, for a crate whose centre is at (x, y, z) on
 * `ground`: the corners at x ∓ 96, z ∓ 128 (`objects/pickup-box.md`, 0x4643AF). */
const cornerDepths = (at: Point, ground: (x: number, z: number) => number): number[] =>
  [-1, 1].flatMap((sx) => [-1, 1].map((sz) => at.y + HALF - ground(at.x + sx * 96, at.z + sz * 128)))

test('#672 R1: the wreck plays E_1, then a blast of id 0x43 for one point, then effect 2, at its body', { tag: '@nodata' }, () => {
  // exe: 0x49ACC3 — 0x487AD0(xy, z, 0x43, 0x800, 1, 0x5DC, 0x80): 0x80 for
  // kinds 5 and 6 (objects/airship.md § The wreck; effects/streamers.md § A
  // broken building and a wrecked hull, 0x49AC5B..0x49ACC3).
  expect(AMBIENT_WRECK).toEqual({ damage: 0x80, reach: blastReach(0x800), effect: 0x43, force: 0x5dc, quiet: true })
  expect(AMBIENT_WRECK.damage).toBe(DAMAGE_UNIT)
  const events: BattleEvent[] = []
  const game = new Game({ players: [{ name: 'A', pigNames: ['near'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
  const [pig] = game.players[0].pigs
  pig.health = 100
  const at = { x: pig.position.x, y: pig.position.y, z: pig.position.z }
  wreckAmbient(at, world([pig], {}, (event) => events.push(event)), (event) => events.push(event))
  const kinds = events.map((one) => one.kind)
  // exe: the arm's order — Sound::Play(12 E_1, 100, 90) at 0x49AC56, the blast
  // at 0x49ACC3, effect 2 at 0x49ACFD.
  expect(events[0]).toEqual({ kind: 'ambientWrecked', at })
  expect(events).toContainEqual({ kind: 'blasted', at, effect: 0x43, radius: 0x800, force: 0x5dc, quiet: true })
  expect(events).toContainEqual({ kind: 'streamerThrown', at })
  expect(kinds.indexOf('blasted')).toBeLessThan(kinds.indexOf('streamerThrown'))
  // exe: 0x80 at the core — one point off a pig standing at it.
  expect(pig.health).toBe(99)
})

test('#672 R1: downed, the airship is off every list before its wreck goes off, so its own blast meets it not', { tag: '@nodata' }, () => {
  const field = new ObstacleField([])
  const draws = [0, 0, 0, 0, 1, 0x200, 0, 0]
  let n = 0
  const wrecks: { at: Point; standing: number; boxes: number }[] = []
  const ambient = createAmbientAirships(
    {
      ceiling: -300,
      networkGame: false,
      strikes: () => 0,
      random: () => (n < draws.length ? draws[n++] : 1) / 0x8000,
      boxes: field,
      wreck: (at) => wrecks.push({ at, standing: ambient.standing().length, boxes: field.live().length })
    },
    () => {}
  )
  ambient.pass(FRAME, false)
  const view = ambient.view()
  if (view === null) throw new Error('no ambient airship')
  ambient.shot(view.id, 7)
  expect(wrecks).toEqual([])
  ambient.update(FRAME)
  const flown = wrecks[0]
  // exe: 0x49ABB4 then 0x49ABB9 — its flight's frame first, then the arm, at
  // its body (0x49ABC6..0x49AC3A); the hull is deleted right after the update
  // (0x4A8985) and the blast sweeps on its own first update, so neither the
  // hull nor its box is there for it.
  expect(wrecks.length).toBe(1)
  expect(flown.at.y).toBe(view.y)
  expect(Math.hypot(flown.at.x - view.x, flown.at.z - view.z)).toBeGreaterThan(0)
  expect(flown.standing).toBe(0)
  expect(flown.boxes).toBe(0)
})

test('#672 R2: the crate holds 58, 59 or 57 by rand() % 3, one of it, born under the hull or at it', { tag: '@nodata' }, () => {
  const made = (draw: number): { skill: number; amount: number; at: Point } => {
    const out: { skill: number; amount: number; at: Point }[] = []
    const hull = { x: 100, y: -5000, z: 200 }
    wreckAmbient(hull, world([], { rand: () => draw, fall: (skill, amount, at) => out.push({ skill, amount, at }) }, () => {}), () => {})
    expect(out.length).toBe(1)
    return out[0]
  }
  // exe: 0x49AD7C — 0 → 0x49AF0A, `push 0x3A`; its centre the hull's y − 0x400
  // (0x49AF9F), game Y-down +1024.
  expect(made(0)).toEqual({ skill: SKILL.AIR_STRIKE, amount: 1, at: { x: 100, y: -5000 + 1024, z: 200 } })
  // exe: 1 → 0x49AE4A, `push 0x3B`, y − 0x400 at 0x49AEDF.
  expect(made(1)).toEqual({ skill: SKILL.CLUSTER_AIR_STRIKE, amount: 1, at: { x: 100, y: -5000 + 1024, z: 200 } })
  // exe: 2 → 0x49AD93, `push 0x39`, the hull's own centre — no `sub` (0x49AE11..0x49AE2A).
  expect(made(2)).toEqual({ skill: SKILL.SPECIAL_OPS, amount: 1, at: { x: 100, y: -5000, z: 200 } })
  // `rand` is 0..0x7FFF (0x4AE401..0x4AE404): 0x7FFF % 3 is 1.
  expect(made(0x7fff).skill).toBe(SKILL.CLUSTER_AIR_STRIKE)
  expect([crateDrop(SKILL.AIR_STRIKE), crateDrop(SKILL.CLUSTER_AIR_STRIKE), crateDrop(SKILL.SPECIAL_OPS)]).toEqual([
    0x400, 0x400, 0
  ])
})

test('#672 R3: no crate on the training ground, nor with five or more pickups alive', { tag: '@nodata' }, () => {
  const drops = (over: Partial<AmbientWreckWorld>): { crates: number; events: BattleEvent[] } => {
    let crates = 0
    const events: BattleEvent[] = []
    wreckAmbient({ x: 0, y: -5000, z: 0 }, world([], { ...over, fall: () => crates++ }, (e) => events.push(e)), (e) =>
      events.push(e)
    )
    return { crates, events }
  }
  // exe: 0x49AD4A — kind 5, not `[game+0x329]`, and `[0x51ED94] < 5`.
  expect(PICKUPS_FULL).toBe(5)
  expect(drops({}).crates).toBe(1)
  expect(drops({ alive: () => 4 }).crates).toBe(1)
  const full = drops({ alive: () => 5 })
  expect(full.crates).toBe(0)
  expect(drops({ alive: () => 9 }).crates).toBe(0)
  const camp = drops({ training: true })
  expect(camp.crates).toBe(0)
  // …the bang, the blast and the streamer all the same (0x49AC56..0x49ACFD come
  // before the gate).
  for (const one of [full, camp]) {
    expect(one.events.map((e) => e.kind).filter((k) => k !== 'blasted')).toEqual(['ambientWrecked', 'streamerThrown'])
  }
})

/** Fall one crate of `skill` from a hull 4608 over flat ground at 0, the
 * ceiling (game Y-down). Steps until it is down, counting them. */
const fallOver = (
  skill: number,
  water = false,
  rand: Rand = () => 0
): { heard: BattleEvent[]; scenery: Scenery; crates: WokenCrates; id: number; steps: number } => {
  const heard: BattleEvent[] = []
  const { scenery, crates } = fallen(heard, { water, rand })
  const hull = { x: 512, y: -0x1200, z: -256 }
  const at = { x: hull.x, y: hull.y + crateDrop(skill), z: hull.z }
  const id = scenery.fallFrom(skill, 1, at)
  crates.drop(id)
  let steps = 0
  while (crates.awake() > 0 && steps < 200) {
    crates.update(FRAME)
    steps++
  }
  return { heard, scenery, crates, id, steps }
}

test('#672 R2: it falls straight down from rest, under 10 a frame squared less a 128th, and stops dead at the ground', { tag: '@nodata' }, () => {
  // exe: objects/airship-crate-fall.md § The fall, its table off
  // airship-crate-fall.py — the ground under the ceiling by 0: 28 steps for
  // 58 and 59 (centre ceiling + 3584), 32 for 57 (ceiling + 4608).
  expect(fallOver(SKILL.AIR_STRIKE).steps).toBe(28)
  expect(fallOver(SKILL.CLUSTER_AIR_STRIKE).steps).toBe(28)
  const { heard, scenery, crates, id, steps } = fallOver(SKILL.SPECIAL_OPS)
  expect(steps).toBe(32)
  // exe: 0x466407 — velocity zeroed at its first touch, where it was born over
  // (no velocity on x or z, 0x49AFD5), and no position written: it stays
  // where the step's box test lifted it, its deepest corner 1 to 2 under the
  // ground (objects/pickup-height.md, 0x40E875..0x40E8C2;
  // movement/collision-box.md § Heightfield and box).
  expect(crates.live()).toEqual([])
  const place = scenery.at(id)
  if (place === null) throw new Error('the crate has no place')
  expect(place).toMatchObject({ x: 512, z: -256 })
  for (const depth of cornerDepths(place, () => 0)) {
    expect(depth).toBeGreaterThanOrEqual(1)
    expect(depth).toBeLessThan(2)
  }
  // exe: no sound and no dust — the thud and the puff are the parachute arm's
  // (0x4663CD, 0x4663F2); its landing is the one event.
  const after = heard.filter((one) => one.kind !== 'crateMade')
  expect(after).toEqual([{ kind: 'crateStopped', id, at: { ...place, turn: LEVEL } }])
})

test('#672 R2: on a slope it stops where the box test leaves it, on its highest corner\'s ground, level', { tag: '@nodata' }, () => {
  // A slope rising toward −x, 1 in 2 (game Y-down: the ground's y is x / 2).
  const slope = (x: number): number => x / 2
  const heard: BattleEvent[] = []
  const { scenery, crates } = fallen(heard, { ground: (x) => slope(x) })
  const at = { x: 512, y: -3000, z: -256 }
  const id = scenery.fallFrom(SKILL.AIR_STRIKE, 1, at)
  crates.drop(id)
  for (let n = 0; n < 200 && crates.awake() > 0; n++) crates.update(FRAME)
  expect(crates.awake()).toBe(0)
  const place = scenery.at(id)
  if (place === null) throw new Error('the crate has no place')
  // exe: objects/airship-crate-fall.md § The landing — the landing slot writes
  // no position (0x466407, 0x46640E); the step's heightfield box test 0x40E6D0
  // has lifted the box, unturned (angle 0, 0x46444D), until its deepest corner
  // is 1 to 2 under (0x40E875..0x40E8C2). Its deepest corners are the two
  // uphill ones, at x − 96 (objects/pickup-box.md, 0x4643AF: 96, 96, 128).
  const depths = cornerDepths(place, slope)
  const deepest = Math.max(...depths)
  expect(deepest).toBeGreaterThanOrEqual(1)
  expect(deepest).toBeLessThan(2)
  // …so its centre is 96 over the uphill corner's ground, less 1 to 2: 48 over
  // where its centre would stand on the ground under it, its downhill corners
  // 96 off the ground — not the record's place over the ground at its centre.
  expect(place.y).toBeGreaterThan(slope(512 - 96) - HALF)
  expect(place.y).toBeLessThanOrEqual(slope(512 - 96) - HALF + 2)
  expect(place.y).toBeLessThan(slope(512) - HALF - 40)
  expect(heard.at(-1)).toEqual({ kind: 'crateStopped', id, at: { ...place, turn: LEVEL } })
})

test('#672 R2: its first step down is the frame after the wreck, and the turn waits while it falls', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const { scenery, crates } = fallen(heard)
  const at = { x: 0, y: -3000, z: 0 }
  const id = scenery.fallFrom(SKILL.AIR_STRIKE, 1, at)
  crates.drop(id)
  // exe: 0x4A97CE — on the awake list from its wake; the wait's 0x415428 holds
  // on that list (objects/airship-crate-fall.md § While it falls).
  expect(crates.awake()).toBe(1)
  const parts = { wokenCrates: crates } as unknown as AwakeParts
  expect(awakeCount({ ...emptyAwake(), ...parts })).toBe(1)
  // exe: 0x4A8930 runs the physics before the object walk the wreck is made in
  // (effects/child-first-update.md): nothing moves it until a whole frame more.
  crates.update(FRAME_SECONDS / 2)
  expect(crates.live()[0].body.y).toBe(-3000)
  crates.update(FRAME_SECONDS / 2 + 1e-9)
  // exe: 0x410DF3, 0x410EAD — the drag on a speed of 0, then the move: the first
  // step moves it nothing, gravity going into the speed after (0x410F12).
  expect(crates.live()[0]).toMatchObject({ body: { y: -3000, velocity: { y: 10 } } })
  crates.update(FRAME)
  expect(crates.live()[0]).toMatchObject({ body: { y: -3000 + 10 * (127 / 128) } })
  expect(crates.sinking()).toBe(false)
  // …and the battle's waits ask the same list (lib/game/battle/waits.ts).
  expect(settling(stillCore({ wokenCrates: crates }))).toBe(true)
  while (crates.awake() > 0) crates.update(FRAME)
  expect(settling(stillCore({ wokenCrates: crates }))).toBe(false)
})

test('#672 R2: the waits hold while it sinks, `[0x537FC0]` up each frame (0x4648F2)', { tag: '@nodata' }, () => {
  const { crates } = fallOver(SKILL.SPECIAL_OPS, true)
  expect(settling(stillCore({ wokenCrates: crates }))).toBe(true)
  for (let k = 0; k < SINK_FRAMES - 1; k++) crates.update(FRAME)
  expect(settling(stillCore({ wokenCrates: crates }))).toBe(false)
})

/** Nothing else on the awake list. */
const emptyAwake = (): AwakeParts =>
  ({
    game: { currentPig: null },
    everyone: () => [],
    state: { loco: { airborne: null } },
    tumbles: { aloft: () => false },
    dropIn: { live: () => [] },
    jetpack: { state: () => ({ pilot: null, pack: null }) },
    shots: { live: () => [] },
    grenades: { all: () => [] },
    guided: { state: () => ({ missile: null }) },
    homing: { state: () => ({ missile: null }) },
    indoors: { all: () => [] },
    airDrops: { falling: () => 0 },
    pickupDamage: { counting: () => false },
    woken: { awake: () => 0, counting: () => false },
    corpses: { awake: () => 0, counting: () => false },
    wokenCrates: { awake: () => 0 }
  }) as unknown as AwakeParts

test('#672 R2: nothing walks into it in the air; down, it is an ordinary crate a pig takes', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const { scenery, crates } = fallen(heard)
  const at = { x: 0, y: -2000, z: 0 }
  const id = scenery.fallFrom(SKILL.CLUSTER_AIR_STRIKE, 1, at)
  crates.drop(id)
  // exe: 0x464393 — the pickup's constructor counts it alive at once.
  expect(scenery.alive()).toBe(1)
  const pig = pigAt(0, 0)
  // Its body is up where the wreck made it: a pig under it meets nothing yet.
  expect(scenery.collect(pig)).toBeNull()
  expect(scenery.remaining()).toEqual([])
  while (crates.awake() > 0) crates.update(FRAME)
  // exe: down, it is a skill crate like any other (objects/airship-crate-fall.md
  // § What the player sees): the pig walks into it and takes its one 59.
  expect(scenery.remaining().map((one) => one.id)).toEqual([id])
  expect(scenery.collect(pig)).toBe(SKILL.CLUSTER_AIR_STRIKE)
  expect(pig.carrying).toEqual([expect.objectContaining({ skill: SKILL.CLUSTER_AIR_STRIKE, amount: 1 })])
  expect(scenery.alive()).toBe(0)
})

test('#672 R2: in water it splashes, sinks 48 a frame for 25 frames holding the turn, and is gone', { tag: '@nodata' }, () => {
  const { heard, scenery, crates, id } = fallOver(SKILL.AIR_STRIKE, true, () => 0x1234)
  const splash = heard.find((one) => one.kind === 'crateSplashed')
  if (splash === undefined || splash.kind !== 'crateSplashed') throw new Error('no splash')
  // exe: 0x46642F..0x4664C6 — FT_WATER at 95 + (rand & 31) and effect 0x0E at
  // the contact point, cut to words (0x4662BB): the mean of the corners the
  // box test counted, its four bottom ones 1 to 2 under the water's ground
  // (0x40E8C7); `[obj+0xBC]` = 25; the update's first sink in the same frame
  // (0x4648FC).
  expect(splash).toEqual({ kind: 'crateSplashed', id, at: { x: 512, y: 1, z: -256 }, pitch: 95 + (0x1234 & 31) })
  expect(heard.some((one) => one.kind === 'crateStopped')).toBe(false)
  expect(CRATE_SINK).toBe(48)
  expect(SINK_FRAMES).toBe(25)
  const [first] = crates.live()
  // …from where the lift left it (0x4648FC lowers the body it has).
  const stop = first.body.y - 48
  expect(stop + HALF).toBeGreaterThanOrEqual(1)
  expect(stop + HALF).toBeLessThan(2)
  expect(first).toMatchObject({ id, sinking: 24 })
  // exe: 0x4648F2 — `[0x537FC0]` raised every frame of it; mode 13's wait holds
  // on it (0x495288).
  expect(crates.sinking()).toBe(true)
  expect(crates.awake()).toBe(0)
  for (let k = 0; k < 23; k++) crates.update(FRAME)
  expect(crates.live()).toMatchObject([{ id, body: { y: stop + 24 * 48 }, sinking: 1 }])
  expect(scenery.alive()).toBe(1)
  // exe: 0x46493E..0x464956 — the 25th sink brings the count to 0: gone.
  crates.update(FRAME)
  expect(crates.live()).toEqual([])
  expect(crates.sinking()).toBe(false)
  expect(heard.at(-1)).toEqual({ kind: 'taken', id })
  expect(scenery.alive()).toBe(0)
  expect(scenery.collect(pigAt(512, -256))).toBeNull()
})

test('#672 R2: the splash\'s pitch is the battle stream\'s one draw, at the landing; a dry landing draws none', { tag: '@nodata' }, () => {
  /** The battle's stream, each draw logged with the frame it was made on. */
  const stream = (seed: number): { rand: Rand; draws: number[]; frame: { n: number } } => {
    const next = exeRand(seeded(seed))
    const draws: number[] = []
    const frame = { n: 0 }
    return {
      rand: () => {
        draws.push(frame.n)
        return next()
      },
      draws,
      frame
    }
  }
  const run = (water: boolean, seed: number): { heard: BattleEvent[]; draws: number[]; landed: number } => {
    const heard: BattleEvent[] = []
    const { rand, draws, frame } = stream(seed)
    const { scenery, crates } = fallen(heard, { water, rand })
    const at = { x: 0, y: -3000, z: 0 }
    crates.drop(scenery.fallFrom(SKILL.AIR_STRIKE, 1, at))
    let landed = -1
    for (; frame.n < 100 && (crates.awake() > 0 || crates.sinking()); frame.n++) {
      crates.update(FRAME)
      if (landed < 0 && crates.awake() === 0) landed = frame.n
    }
    return { heard, draws, landed }
  }
  // exe: 0x46646E — the landing slot's `rand()` is 0x4AE3E0, the C runtime
  // stream every seeded draw of the battle comes off (effects/streamers.md
  // § The random stream): one draw, on the frame of the first contact, and
  // `95 + (rand & 31)` is the pitch (0x466482).
  const wet = run(true, 41)
  expect(wet.draws).toEqual([wet.landed])
  const first = exeRand(seeded(41))()
  expect(wet.heard).toContainEqual(expect.objectContaining({ kind: 'crateSplashed', pitch: 95 + (first & 31) }))
  // exe: 0x46642F — on dry ground the arm is skipped, and nothing else from
  // the wreck to the ground draws (objects/airship-crate-fall.md § While it falls).
  expect(run(false, 41).draws).toEqual([])
})

test('#672 R1: the wreck\'s blast sweeps after the streamer and the crate\'s roll, as its own first update does', { tag: '@nodata' }, () => {
  const log: string[] = []
  const game = new Game({ players: [{ name: 'A', pigNames: ['near'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
  const [pig] = game.players[0].pigs
  pig.health = 100
  const at = { x: pig.position.x, y: pig.position.y - 100, z: pig.position.z }
  const emit = (event: BattleEvent): void => {
    if (event.kind === 'blasted' || event.kind === 'streamerThrown') log.push(event.kind)
  }
  wreckAmbient(
    at,
    world(
      [pig],
      {
        fling: () => log.push('thrown'),
        spin: { coin: () => (log.push('spin coin'), 0), add: () => {} },
        rand: () => (log.push('crate roll'), 0),
        fall: () => log.push('crate made')
      },
      emit
    ),
    emit
  )
  // exe: objects/airship.md § The wreck — the arm makes the blast (0x49ACC3),
  // the streamer (0x49ACFD, its Init's draws) and the crate (`rand() % 3` at
  // 0x49AD6F); the blast sweeps on its own first update, after the walk has
  // deleted the hull (0x4A8985; effects/child-first-update.md), so its spin
  // coin comes after the crate's roll (lib/game/blast.ts, `goUp`'s order).
  expect(log).toEqual(['blasted', 'streamerThrown', 'crate roll', 'crate made', 'thrown', 'spin coin'])
})
