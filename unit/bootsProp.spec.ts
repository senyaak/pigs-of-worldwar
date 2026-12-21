// PHASE 002 (domain) — a dead pig's BOOTS are a breakable prop (#591). Pure,
// no Electron, no installation.
//
// `[exe]` `damage/remains.md` § Kind 0 only: the death dispatcher builds the
// boots with the breakable class's own constructor, 0x48D000(0x1D, …) at
// 0x468634, so they are an ordinary piece of scenery, with the health of row 1
// of the table at 0x4D6D18, 200 points (0x4D6D1C), and the breakable's
// heal-back once (`objects/breakable-wake.md` § The heal-back, "the boots"
// named; lib/game/pieceDamage.ts). § The boots' body: their
// shape arm, 0x48D2EA, sets bit 1 of `[body+0x44]` (0x48D2FE), which hides a
// body from a blast's sweep and from nothing else (`movement/pairing.md` § The
// bits a body carries, 0x406A44, 0x40A11B): no blast meets them, but a round
// does. Where they stand is #546's (unit/corpses.spec.ts); what the computer's
// path grid makes of them is unit/pathField.spec.ts and unit/searchField.spec.ts.

import { test, expect } from '@playwright/test'

import { burst } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import { createStrikes } from '../src/lib/game/strikes'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { die } from '../src/lib/game/health'
import { ObstacleField } from '../src/lib/game/obstacles'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { bootsTarget } from '../src/lib/game/targets'
import type { Target } from '../src/lib/game/targets'
import { fromExeY } from '../src/lib/game/terrain'
import { terrain, terrainBlocks } from './fixture'
import { standInBox } from './standInBox'

const BAYONET = 3
const RIFLE = 7

/** The boots' health: row 1 of the table at 0x4D6D18, 0x6400 in 128ths
 * (`damage/remains.md`, 0x4D6D1C). */
const BOOTS_POINTS = 0x6400 / 128

/** Where boots on flat ground at height 0 stand: their box's centre 64 exe
 * units over it (`damage/remains.md` § The boots' body, 0x46864E..0x4686AA). */
const ON_FLAT = -fromExeY(64)

test('R1: a land death leaves its boots in the battle as a prop of 200 points', { tag: '@nodata' }, () => {
  // Two pigs a side on flat ground in a whole headless engine.
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [
      { x: 0, z: 0, body: NO_BODY },
      { x: 1024, z: 0, body: NO_BODY },
      { x: 4096, z: 4096, body: NO_BODY },
      { x: 5120, z: 4096, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  engine.update(STEP_SECONDS)
  const before = engine.targets.length
  const [able] = game.players[0].pigs
  const [charlie] = game.players[1].pigs
  die(charlie)
  bus.emit({ kind: 'killed', pig: charlie.id, by: able.id })
  // Marked as the turn-end pass marks it (exe: damage/dying-body.md, 0x49778A).
  engine.corpses.mark(charlie)
  for (let step = 0; step < 600 && !events.some((one) => one.kind === 'remains'); step++) engine.update(STEP_SECONDS)
  const remains = events.find((one) => one.kind === 'remains')
  if (remains === undefined || remains.kind !== 'remains') throw new Error('the death never played out')
  if (remains.boots === null) throw new Error('a land death inside ±0x3000 left no boots')
  // exe: damage/remains.md, 0x468634 — the boots are a breakable built by
  // 0x48D000, so they join the one target list the barrel, the blade and the
  // blast share; 0x4D6D1C — 200 points.
  expect(engine.targets).toHaveLength(before + 1)
  const boots = engine.targets.find((one) => one.id === remains.boots?.id)
  expect(boots, 'the boots are a target, by the id the remains carry').toMatchObject({
    x: 4096,
    y: ON_FLAT,
    z: 4096,
    health: BOOTS_POINTS,
    built: 'BOOTS'
  })
})

/** What one rifle round does to the boots: the points it took, the health
 * before and after, and whether it broke them. */
interface RoundOnBoots {
  before: number
  amount: number
  after: number
  broke: boolean
}

/** A rifleman at the origin facing +z, his rounds flying level into the boots
 * a tile down +z at the muzzle's height. */
function rifleAt(boots: Target): { targets: Target[]; events: BattleEvent[]; shoot: () => RoundOnBoots } {
  const events: BattleEvent[] = []
  const targets: Target[] = [boots]
  const shooter = { id: 99, holding: RIFLE, carrying: [], position: { x: 0, y: 0, z: 0 }, body: NO_BODY, heading: 0, gone: false } as unknown as Pig
  const bullets = createBullets(
    {
      pigs: () => [],
      targets,
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: ON_FLAT, z: 0 }) },
      random: () => 0.5,
      knock: { moving: () => ({ vx: 0, vy: 0, vz: 0 }), fling: () => {} }
    },
    (event) => events.push(event)
  )
  const shoot = (): RoundOnBoots => {
    const before = boots.health
    const landed = events.filter((one) => one.kind === 'damaged').length
    expect(bullets.fire(shooter, 0)).toBe(true)
    for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(1 / 60)
    const hit = events.filter((one) => one.kind === 'damaged')
    expect(hit, 'every round lands on the boots').toHaveLength(landed + 1)
    const last = hit[hit.length - 1]
    if (last.kind !== 'damaged') throw new Error('not a damaged event')
    return { before, amount: last.amount, after: boots.health, broke: events.some((one) => one.kind === 'broke') }
  }
  return { targets, events, shoot }
}

/** The boots' heal-back line, `trunc(2·0x6400/3)` in 128ths — 133⅓ points
 * (`objects/breakable-wake.md` § The heal-back, 0x48DBB7..0x48DBD6). */
const BOOTS_HEAL_LINE = Math.trunc((2 * 0x6400) / 3) / 128

test('R1: rounds wear the boots down; the hit that first leaves them under 133⅓ points gives 50 back, once', { tag: '@nodata' }, () => {
  const at = { x: 0, y: ON_FLAT, z: 512 }
  const boots = bootsTarget(7, at)
  // exe: damage/remains.md, 0x4D6D1C — 200 points; objects/breakable-wake.md
  // § Its writers — the constructor leaves every breakable at rest, "the
  // boots" named (0x48D09B); § The heal-back — kind 1 is not one the
  // constructor gives [obj+0xB2] = 0 (0x48D260..0x48D2B9), so the line is two
  // thirds of the table's 200 and the gift a quarter of the maximum, 50
  // (0x48DBAE..0x48DBF8). No map record, so no fixed bit (field 13).
  expect(boots).toMatchObject({ health: BOOTS_POINTS, fixed: false, atRest: true, healBack: { below: BOOTS_HEAL_LINE, amount: 50 } })
  const { targets, events, shoot } = rifleAt(boots)
  const rounds: RoundOnBoots[] = []
  for (let shot = 0; shot < 100 && !events.some((one) => one.kind === 'broke'); shot++) rounds.push(shoot())
  const crossing = rounds.findIndex((one) => one.before - one.amount < BOOTS_HEAL_LINE)
  expect(crossing, 'a round crosses the line before the boots break').toBeGreaterThanOrEqual(0)
  expect(crossing).toBeLessThan(rounds.length - 1)
  rounds.forEach((one, index) => {
    if (index === crossing) {
      // exe: objects/breakable-wake.md § The heal-back — the first hit to
      // leave them under the line while at rest gives a quarter of the
      // maximum back, and clears the rest byte it tests (0x48DBE7).
      expect(one.after, 'the crossing round gives 50 back').toBe(one.before - one.amount + 50)
    } else if (index < rounds.length - 1) {
      // exe: the byte is cleared, so no later hit is given anything.
      expect(one.after, `round ${index + 1} only takes its points`).toBe(one.before - one.amount)
      expect(one.after).toBeGreaterThanOrEqual(1)
    }
  })
  // exe: objects/breakable-wake.md § The heal-back — a hit that leaves 0x7F
  // or less, under a point, breaks the piece (0x48DB23, 0x48DB2C..0x48DBAB).
  const last = rounds[rounds.length - 1]
  expect(last.before - last.amount).toBeLessThan(1)
  expect(last.broke).toBe(true)
  expect(events.filter((one) => one.kind === 'broke')).toEqual([{ kind: 'broke', target: 7, at, bog: false }])
  expect(targets, 'gone from the list once broken').toEqual([])
  expect(boots.atRest, 'the heal-back was spent').toBe(false)
})

test('R1: boots whose heal-back is spent break at 0x7F or less, and stand at 0x80', { tag: '@nodata' }, () => {
  const at = { x: 0, y: ON_FLAT, z: 512 }
  const probe = rifleAt(bootsTarget(7, at)).shoot()
  // A pair already given its 50: [obj+0x89] cleared (0x48DBE7).
  const standing = { ...bootsTarget(7, at), atRest: false, health: probe.amount + 0x80 / 128 }
  const one = rifleAt(standing)
  // exe: objects/breakable-wake.md § The heal-back — the break is 0x7F or
  // less left in 128ths (0x48DB23): 0x80, a whole point, stands.
  expect(one.shoot()).toMatchObject({ after: 1, broke: false })
  expect(one.targets).toHaveLength(1)
  const breaking = { ...bootsTarget(8, at), atRest: false, health: probe.amount + 0x7f / 128 }
  const two = rifleAt(breaking)
  // exe: …and 0x7F left breaks it (0x48DB2C..0x48DBAB).
  expect(two.shoot()).toMatchObject({ broke: true })
  expect(two.targets).toEqual([])
})

test('R1: no blast hurts the boots; one hurts the tree beside them', { tag: '@nodata' }, () => {
  const at = { x: 0, y: ON_FLAT, z: 0 }
  const boots = bootsTarget(7, at)
  // A map's breakable on the very same spot, 80 points: what the blast does to
  // a piece of scenery it meets.
  const tree: Target = { id: 8, ...at, health: 80, fixed: false, atRest: true, healBack: null, structure: false, metal: false, bog: false, bodiless: false, bladed: false, box: standInBox(at) }
  const events: BattleEvent[] = []
  burst(
    at,
    { damage: 50 * DAMAGE_UNIT, reach: blastReach(1024) },
    { pigs: () => [], targets: [boots, tree], present: () => true, training: false },
    (event) => events.push(event)
  )
  expect(tree.health, 'the blast reaches the spot').toBeLessThan(80)
  // exe: damage/remains.md § The boots' body — arm 0x48D2EA sets bit 1 of
  // [body+0x44] (0x48D2FE), which drops a body from a blast's sweep, its
  // candidates and its hits alike (0x406A44, 0x40A11B): no blast meets the
  // boots, so none hurts them.
  expect(boots.health).toBe(BOOTS_POINTS)
  expect(events.filter((one) => one.kind === 'damaged')).toHaveLength(1)
})

test('R1: the blade passes the boots by; it strikes the dummy beside them', { tag: '@nodata' }, () => {
  const at = { x: 0, y: ON_FLAT, z: 200 }
  const boots = bootsTarget(7, at)
  // A DUMMY on the very same spot, on the training ground: the one place and
  // the one kind the blade's scenery pass strikes (damage/dummy.md, 0x4762E0).
  const dummy: Target = { id: 8, ...at, health: 1, fixed: false, atRest: true, healBack: null, structure: false, metal: false, bog: false, bodiless: false, bladed: true, box: standInBox(at) }
  const events: BattleEvent[] = []
  const swinger = {
    id: 1,
    name: 'GRUNT',
    holding: BAYONET,
    carrying: [{ skill: BAYONET, amount: 99 }],
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    gone: false
  } as unknown as Pig
  const strikes = createStrikes(
    {
      pigs: () => [swinger],
      targets: [boots, dummy],
      present: () => true,
      training: true,
      // The blade sampled on the spot itself: whatever the pass answers, it
      // catches.
      pose: { boneToWorld: () => ({ ...at }) },
      clips: Array.from({ length: 128 }, () => ({ frameCount: 25 }))
    },
    (event) => events.push(event)
  )
  expect(strikes.begin(swinger)).toBe(true)
  for (let step = 0; step < 600 && strikes.running(); step++) strikes.update(1 / 60, swinger)
  expect(events.some((one) => one.kind === 'broke' && one.target === dummy.id), 'the swing lands on the spot').toBe(true)
  // exe: weapons/melee.md § The training dummy gets the same test — the
  // strike's pass over the breakable list answers only the kinds 0x43, 0x44,
  // 0x45 and 0x4B (0x4762FB..0x476313); the boots are kind 1, 0x1D − 0x1C
  // (damage/remains.md, 0x48D070): never struck.
  expect(boots.health).toBe(BOOTS_POINTS)
})
