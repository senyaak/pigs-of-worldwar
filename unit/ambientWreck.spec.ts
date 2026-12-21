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
// lib/game/wreckCrates.ts, lib/game/ambientAirships.ts and the scenery's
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
import { seeded } from '../src/lib/game/random'
import { createScenery } from '../src/lib/game/scenery'
import type { Scenery } from '../src/lib/game/scenery'
import { SKILL } from '../src/lib/game/skills'
import { createWrecks } from '../src/lib/game/wreck'
import { CRATE_SINK, SINK_FRAMES, createWreckCrates } from '../src/lib/game/wreckCrates'
import type { WreckCrates } from '../src/lib/game/wreckCrates'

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
    mounts: () => [],
    evict: () => [],
    setDown: () => {},
    hulls: createHulls({ objects: [], mounts: () => [] }, emit),
    ambient: { standing: () => [], blasted: () => {} }
  }),
  alive: () => 0,
  rand: () => 0,
  fall: () => {},
  ...over
})

/** A crate field with nothing on it but what the battle makes, its ground at
 * `ground` everywhere. */
const field = (heard: BattleEvent[], ground = 0): Scenery =>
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
    () => ground,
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

/** The scenery and a wreck-crate list over it, wired as the engine wires them. */
const fallen = (
  heard: BattleEvent[],
  { ground = 0, water = false }: { ground?: number; water?: boolean } = {}
): { scenery: Scenery; crates: WreckCrates } => {
  const scenery = field(heard, ground)
  const crates = createWreckCrates(
    {
      restingY: (id) => scenery.restingY(id),
      isWater: () => water,
      landed: (id) => scenery.land(id),
      sank: (id) => scenery.lose(id)
    },
    (event) => heard.push(event)
  )
  return { scenery, crates }
}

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
  water = false
): { heard: BattleEvent[]; scenery: Scenery; crates: WreckCrates; id: number; steps: number } => {
  const heard: BattleEvent[] = []
  const { scenery, crates } = fallen(heard, { water })
  const hull = { x: 512, y: -0x1200, z: -256 }
  const at = { x: hull.x, y: hull.y + crateDrop(skill), z: hull.z }
  const id = scenery.fallFrom(skill, 1, at)
  crates.drop(id, at)
  let steps = 0
  while (crates.falling() > 0 && steps < 200) {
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
  // exe: 0x466407 — velocity zeroed at its first touch: on the ground, its box's
  // bottom on it, where it was born over (no velocity on x or z, 0x49AFD5).
  expect(crates.live()).toEqual([])
  expect(scenery.at(id)).toEqual({ x: 512, y: -HALF, z: -256 })
  // exe: no sound and no dust — the thud and the puff are the parachute arm's
  // (0x4663CD, 0x4663F2); its landing is the one event.
  const after = heard.filter((one) => one.kind !== 'crateMade')
  expect(after).toEqual([{ kind: 'wreckCrateLanded', id, at: { x: 512, y: -HALF, z: -256 } }])
})

test('#672 R2: its first step down is the frame after the wreck, and the turn waits while it falls', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const { scenery, crates } = fallen(heard)
  const at = { x: 0, y: -3000, z: 0 }
  const id = scenery.fallFrom(SKILL.AIR_STRIKE, 1, at)
  crates.drop(id, at)
  // exe: 0x4A97CE — on the awake list from its wake; the wait's 0x415428 holds
  // on that list (objects/airship-crate-fall.md § While it falls).
  expect(crates.falling()).toBe(1)
  const parts = { wreckCrates: crates } as unknown as AwakeParts
  expect(awakeCount({ ...emptyAwake(), ...parts })).toBe(1)
  // exe: 0x4A8930 runs the physics before the object walk the wreck is made in
  // (effects/child-first-update.md): nothing moves it until a whole frame more.
  crates.update(FRAME_SECONDS / 2)
  expect(crates.live()[0].y).toBe(-3000)
  crates.update(FRAME_SECONDS / 2 + 1e-9)
  // exe: 0x410DF3, 0x410EAD — the drag on a speed of 0, then the move: the first
  // step moves it nothing, gravity going into the speed after (0x410F12).
  expect(crates.live()[0]).toMatchObject({ y: -3000, fall: 10 })
  crates.update(FRAME)
  expect(crates.live()[0]).toMatchObject({ y: -3000 + 10 * (127 / 128) })
  expect(crates.sinking()).toBe(false)
  // …and the battle's waits ask the same list (lib/game/battle/waits.ts).
  expect(settling(stillCore({ wreckCrates: crates }))).toBe(true)
  while (crates.falling() > 0) crates.update(FRAME)
  expect(settling(stillCore({ wreckCrates: crates }))).toBe(false)
})

test('#672 R2: the waits hold while it sinks, `[0x537FC0]` up each frame (0x4648F2)', { tag: '@nodata' }, () => {
  const { crates } = fallOver(SKILL.SPECIAL_OPS, true)
  expect(settling(stillCore({ wreckCrates: crates }))).toBe(true)
  for (let k = 0; k < SINK_FRAMES - 1; k++) crates.update(FRAME)
  expect(settling(stillCore({ wreckCrates: crates }))).toBe(false)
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
    woken: { awake: () => 0 },
    corpses: { awake: () => 0 },
    wreckCrates: { falling: () => 0 }
  }) as unknown as AwakeParts

test('#672 R2: nothing walks into it in the air; down, it is an ordinary crate a pig takes', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const { scenery, crates } = fallen(heard)
  const at = { x: 0, y: -2000, z: 0 }
  const id = scenery.fallFrom(SKILL.CLUSTER_AIR_STRIKE, 1, at)
  crates.drop(id, at)
  // exe: 0x464393 — the pickup's constructor counts it alive at once.
  expect(scenery.alive()).toBe(1)
  const pig = pigAt(0, 0)
  // Its body is up where the wreck made it: a pig under it meets nothing yet.
  expect(scenery.collect(pig)).toBeNull()
  expect(scenery.remaining()).toEqual([])
  while (crates.falling() > 0) crates.update(FRAME)
  // exe: down, it is a skill crate like any other (objects/airship-crate-fall.md
  // § What the player sees): the pig walks into it and takes its one 59.
  expect(scenery.remaining().map((one) => one.id)).toEqual([id])
  expect(scenery.collect(pig)).toBe(SKILL.CLUSTER_AIR_STRIKE)
  expect(pig.carrying).toEqual([expect.objectContaining({ skill: SKILL.CLUSTER_AIR_STRIKE, amount: 1 })])
  expect(scenery.alive()).toBe(0)
})

test('#672 R2: in water it splashes, sinks 48 a frame for 25 frames holding the turn, and is gone', { tag: '@nodata' }, () => {
  const { heard, scenery, crates, id } = fallOver(SKILL.AIR_STRIKE, true)
  // exe: 0x46642F..0x4664C6 — FT_WATER and effect 0x0E at the contact point,
  // `[obj+0xBC]` = 25; the update's first sink in the same frame (0x4648FC).
  expect(heard).toContainEqual({ kind: 'wreckCrateSplashed', id, at: { x: 512, y: -HALF, z: -256 } })
  expect(heard.some((one) => one.kind === 'wreckCrateLanded')).toBe(false)
  expect(CRATE_SINK).toBe(48)
  expect(SINK_FRAMES).toBe(25)
  expect(crates.live()).toEqual([expect.objectContaining({ id, y: -HALF + 48, sinking: 24 })])
  // exe: 0x4648F2 — `[0x537FC0]` raised every frame of it; mode 13's wait holds
  // on it (0x495288).
  expect(crates.sinking()).toBe(true)
  expect(crates.falling()).toBe(0)
  for (let k = 0; k < 23; k++) crates.update(FRAME)
  expect(crates.live()).toEqual([expect.objectContaining({ id, y: -HALF + 24 * 48, sinking: 1 })])
  expect(scenery.alive()).toBe(1)
  // exe: 0x46493E..0x464956 — the 25th sink brings the count to 0: gone.
  crates.update(FRAME)
  expect(crates.live()).toEqual([])
  expect(crates.sinking()).toBe(false)
  expect(heard.at(-1)).toEqual({ kind: 'taken', id })
  expect(scenery.alive()).toBe(0)
  expect(scenery.collect(pigAt(512, -256))).toBeNull()
})
