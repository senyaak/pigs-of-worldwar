// PHASE 002 (domain) — the price list. Pure, no Electron.
//
// priceKit is a function: world in, best (item × target) out
// (lib/game/evaluate.ts). The worlds below are tiny and the prices are the
// engine's own tables — rifle 20, sniper 40, grenade 30 at the core — so
// nothing here asserts a number the tables do not carry.

import { test, expect } from '@playwright/test'

import {
  priceKit,
  crateErrand,
  crateFallback,
  BLOW_SPARE,
  CRATE_APPETITE,
  FAR_FLOOR,
  TURN_DISCOUNT
} from '../src/lib/game/evaluate'
import { walkSpeed } from '../src/lib/game/movement'
import { GRUNT_WALK_GRANT } from '../src/lib/game/walkGrant'
import type { AiWorld, Seen } from '../src/lib/game/ai'
import { SKILL } from '../src/lib/game/skills'
import { UNLIMITED } from '../src/lib/game/inventory'
import { damageOf } from '../src/lib/game/projectile'
import { blastRange, lobOf } from '../src/lib/game/grenade'
import { NO_FALLBACK } from '../src/lib/game/fallbackSpot'
import { cornerOf } from '../src/lib/game/mapCells'
import type { MapCells } from '../src/lib/game/mapCells'

/** The pig under test is a grunt: its record grants 13 (lib/game/walkGrant.ts). */
const WALK_SPEED = walkSpeed(GRUNT_WALK_GRANT)

const foe = (over: Partial<Seen> = {}): Seen => ({ x: 0, y: 0, z: 800, health: 50, ...over })

/** The spec's stand-in for the battle's FLOOD (lib/game/pathfind.ts): the
 * walk's own length measured along whatever route the world hands out, from
 * the acting pig at the origin. So a world with a bending route costs the
 * bend, exactly as the real one does. */
const legsFrom = (
  at: { x: number; z: number },
  route: (to: { x: number; z: number }) => { x: number; z: number }[] | null
): AiWorld['reach'] =>
  () => ({
    walk: (to) => {
      const corners = route(to)
      // `route`'s own contract: EMPTY is "as close as the ground allows",
      // so a goal still far off is one the legs do not reach at all.
      if (corners === null) return Infinity
      if (corners.length === 0 && Math.hypot(to.x - at.x, to.z - at.z) > 128) return Infinity
      let length = 0
      let from = at
      for (const corner of corners) {
        length += Math.hypot(corner.x - from.x, corner.z - from.z)
        from = corner
      }
      return length + Math.hypot(to.x - from.x, to.z - from.z)
    },
    cells: 0
  })

/** The map's cells of a ground given in our space, as `cellsOf` reads a
 * terrain (lib/game/mapCells.ts): open, dry tiles whose stored height is the
 * ground's elevation at the tile's low-x, high-z corner. */
const cellsFrom = (groundAt: AiWorld['groundAt']): MapCells => ({
  flags: () => 0,
  height: (tx, tz) => -groundAt(cornerOf(tx), cornerOf(tz + 1))
})

const world = (over: {
  carrying?: { skill: number; amount: number }[]
  foes?: Seen[]
  friends?: Seen[]
  health?: number
  maxHealth?: number
  walkSpeed?: number
  crates?: AiWorld['crates']
  wits?: number
  wet?: AiWorld['wet']
  groundAt?: AiWorld['groundAt']
  timeLeft?: number
  turnSeconds?: number
}): AiWorld => ({
  timeLeft: over.timeLeft ?? 45,
  turnSeconds: over.turnSeconds ?? 45,
  wits: over.wits ?? 0,
  mapId: 0,
  // Neutral: the price list is tested on its own arithmetic — the
  // misjudgment is the BRAIN's and pinned in unit/grunt.spec.ts.
  roll: () => 0.5,
  previous: null,
  acting: {
    id: 0,
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    aim: 0,
    health: over.health ?? 50,
    // Room to heal: what a health crate is worth is what it PUTS BACK.
    maxHealth: over.maxHealth ?? 500,
    walkSpeed: over.walkSpeed ?? WALK_SPEED,
    walkStep: 52,
    rank: 0,
    inside: null,
    holding: null,
    carrying: over.carrying ?? [{ skill: SKILL.RIFLE, amount: UNLIMITED }],
    fallback: NO_FALLBACK
  },
  handovers: 0,
  foes: over.foes ?? [foe()],
  friends: over.friends ?? [],
  // The price list never reads the pig list: the target pick does
  // (lib/game/targetPick.ts, unit/targetPick.spec.ts).
  field: [],
  route: (to) => [to],
  reach: legsFrom({ x: 0, z: 0 }, (to) => [to]),
  // Flat ground at zero: the dry-run throw lands when it falls back to it.
  groundAt: over.groundAt ?? (() => 0),
  wet: over.wet ?? (() => false),
  swimming: false,
  swims: false,
  players: 1,
  // The price list never walks: the walk to shoot is the brain's
  // (lib/game/shotWalk.ts, unit/grunt.spec.ts).
  pathObject: () => {
    throw new Error('the price list asked for a path')
  },
  // The cells of the same ground, the way `cellsOf` reads a terrain: a gun's
  // test flight samples them (lib/game/gunLine.ts, `Map::SampleHeight`).
  cells: () => cellsFrom(over.groundAt ?? (() => 0)),
  // Nothing standing on the field.
  solids: () => [],
  thrown: null,
  planted: null,
  crates: over.crates ?? [],
  pathField: { pigs: [], decoys: [], mines: [], loose: [] }
})

test('an empty kit, or an empty field, prices to nothing', { tag: '@nodata' }, () => {
  expect(priceKit(world({ carrying: [] }))).toBeNull()
  expect(priceKit(world({ foes: [] }))).toBeNull()
})

test('a lone gun prices as a gun at the best-paying foe', { tag: '@nodata' }, () => {
  const option = priceKit(world({}))!
  expect(option.kind).toBe('gun')
  expect(option.skill).toBe(SKILL.RIFLE)
})

test('against a LONE foe out of self-splash the grenade outbids the rifle', { tag: '@nodata' }, () => {
  const option = priceKit(
    world({
      carrying: [
        { skill: SKILL.RIFLE, amount: UNLIMITED },
        { skill: SKILL.GRENADE, amount: 3 }
      ],
      foes: [foe({ z: 1500 })]
    })
  )!
  expect(option.kind).toBe('lob')
  expect(option.skill).toBe(SKILL.GRENADE)
  // In the arc, so the gauge is SOLVED: a real charge, not a default.
  expect(option.charge).toBeGreaterThan(0)
  expect(option.charge).toBeLessThanOrEqual(1)
})

test('a throw that comes down ON WATER is worth nothing — the engine douses it', { tag: '@nodata' }, () => {
  // The same foe the dry test above prices a grenade for, but he stands in
  // the shallows: the landing is wet, there is no blast to price, and a kit
  // with only the grenade passes rather than feeding the bay. This is the
  // machine-mission stall in miniature — two pigs once threw doused
  // grenades at each other for a simulated hour.
  const option = priceKit(
    world({
      carrying: [{ skill: SKILL.GRENADE, amount: 3 }],
      foes: [foe({ z: 1500 })],
      wet: (_x, z) => z > 800
    })
  )
  expect(option).toBeNull()
})

test('inside his own rim the DUMB pig still throws; the SMART one reads the burn', { tag: '@nodata' }, () => {
  // Play's correction, 2026-08-26: "самому попасть в свой взрыв можно если
  // тупой." The own-side of the ledger is weighed BY WITS (blastWorth): at
  // the bottom the thrower reads none of what the landing costs himself, so
  // at 800 — inside his own ~1100 rim — the grenade's 30 beats the rifle's
  // clean 20 and he throws from where he stands. At the top the burn is
  // read whole, and the same press walks him out first (the test below).
  const kit = [
    { skill: SKILL.RIFLE, amount: UNLIMITED },
    { skill: SKILL.GRENADE, amount: 3 }
  ]
  const dumb = priceKit(world({ carrying: kit, foes: [foe({ z: 800 })], wits: 0 }))!
  expect(dumb.kind).toBe('lob')
  expect(dumb.walk).toBe(0)
})

test('a lob at the trotters: the reflex throws from here, the veteran WALKS OUT', { tag: '@nodata' }, () => {
  // The gunner that stood point-blank and only ever knifed (play, mission 2:
  // "стоя в плотную не может придумать отбежать и стрельнуть чемто другим",
  // then the correction: "самому попасть в свой взрыв можно если тупой").
  // Both ends of the rule in one scene — a foe at the trotters and nothing
  // but a grenade in the kit. The option never dies outright any more; what
  // the wits buy is the walk out of the blast (standFor's `least`, which
  // grows with the scale).
  const near = foe({ z: 200 })
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  // The reflex end: throws from where it stands and takes the burn.
  const dumb = priceKit(world({ carrying: kit, foes: [near], wits: 0 }))
  expect(dumb).not.toBeNull()
  expect(dumb!.kind).toBe('lob')
  expect(dumb!.walk).toBe(0)
  // The thinking end: the mark is searched one whole blast radius out, and
  // the walk to it is what the throw costs.
  const sharp = priceKit(world({ carrying: kit, foes: [near], wits: 1 }))
  expect(sharp).not.toBeNull()
  expect(sharp!.kind).toBe('lob')
  expect(sharp!.walk).toBeGreaterThan(0)
  expect(Math.hypot(sharp!.stand.x - near.x, sharp!.stand.z - near.z)).toBeGreaterThanOrEqual(
    blastRange(lobOf(SKILL.GRENADE)!)
  )
})

test('the blade prices its walk off the FLOOD — a mark across a bay is no mark', { tag: '@nodata' }, () => {
  // GERARD on ROAD (telemetry, 2026-08-26): `elect` handed the route to the
  // guns and the lobs and not to the blade, so a bayonet ring across the
  // water priced as a crow-line stroll — the whim took it, the water refused
  // it twice, and a pig with a live grenade PASSED at the shore. The legs
  // are asked honestly now: an unreachable mark is Infinity, the option
  // dies, and the election falls to what reaches from the shore. (At the
  // neutral roll the two whims tie and the kit's first slot — the bayonet —
  // used to win exactly that tie.)
  const walked = (to: { x: number; z: number }): number =>
    to.z > 1000 ? Infinity : Math.hypot(to.x, to.z)
  const option = priceKit(
    world({
      carrying: [
        { skill: SKILL.BAYONET, amount: UNLIMITED },
        { skill: SKILL.GRENADE, amount: 3 }
      ],
      foes: [foe({ z: 1500 })]
    }),
    undefined,
    undefined,
    walked
  )!
  expect(option.kind).toBe('lob')
})

test('a spent slot is not priced: no grenades left means the rifle', { tag: '@nodata' }, () => {
  const option = priceKit(
    world({
      carrying: [
        { skill: SKILL.RIFLE, amount: UNLIMITED },
        { skill: SKILL.GRENADE, amount: 0 }
      ]
    })
  )!
  expect(option.skill).toBe(SKILL.RIFLE)
})

test('a FRIEND beside the target prices the grenade under the rifle — for the THINKER', { tag: '@nodata' }, () => {
  // The own-side of the ledger is weighed by wits (blastWorth, play's
  // 2026-08-26 correction: "союзников задеть если также тупой"). At the top
  // the blast catches the friend at full share — his 30 cancels their 30 and
  // the rifle's clean 20 wins, "не дамажить союзников" as arithmetic. At the
  // bottom the friend costs nothing the reflex can see, and the grenade
  // comes out anyway.
  const kit = [
    { skill: SKILL.RIFLE, amount: UNLIMITED },
    { skill: SKILL.GRENADE, amount: 3 }
  ]
  const friends = [foe({ x: 100 })]
  expect(priceKit(world({ carrying: kit, friends, wits: 1 }))!.kind).toBe('gun')
  expect(priceKit(world({ carrying: kit, friends, wits: 0 }))!.kind).toBe('lob')
})

test('TWO foes clumped make the grenade worth more than the sniper: 60 beats 40', { tag: '@nodata' }, () => {
  const option = priceKit(
    world({
      carrying: [
        { skill: SKILL.SNIPER_RIFLE, amount: UNLIMITED },
        { skill: SKILL.GRENADE, amount: 3 }
      ],
      foes: [foe({ z: 1500 }), foe({ x: 150, z: 1500 })]
    })
  )!
  expect(option.kind).toBe('lob')
})

test('a blade prices like everything else and wins when it is all there is', { tag: '@nodata' }, () => {
  const option = priceKit(
    world({ carrying: [{ skill: SKILL.BAYONET, amount: UNLIMITED }], foes: [foe({ z: 100 })] })
  )!
  expect(option.kind).toBe('melee')
  expect(option.skill).toBe(SKILL.BAYONET)
})

test('an ARMED pig barely feels a crate: the greed knob', { tag: '@nodata' }, () => {
  // A sniper upgrade two tiles away: (40−20) × appetite 0.25 = 5, against
  // the rifle already in hand at 20 — the gun keeps winning. "Самый тупой
  // комп очень редко берёт ящики."
  const option = priceKit(
    world({ crates: [{ x: 0, z: 1000, skill: SKILL.SNIPER_RIFLE, amount: 2 }] })
  )!
  expect(option.kind).toBe('gun')
  expect(option.skill).toBe(SKILL.RIFLE)
})

test('an UNARMED pig fetches a weapon crate at full worth: necessity is not greed', { tag: '@nodata' }, () => {
  // A crate is no longer a CANDIDATE in the election (see the header): it is
  // an errand on the way to the fight, or the whole job when there is no
  // fight to be had. An unarmed pig is the second case and the appetite does
  // not apply to it — the errand wants it outright.
  const scene = world({ carrying: [], crates: [{ x: 0, z: 2000, skill: SKILL.RIFLE, amount: 2 }] })
  const option = priceKit(scene)!
  expect(option.kind).toBe('crate')
  expect(option.worth).toBeCloseTo(damageOf(SKILL.RIFLE), 5)
})

test('with nobody left to shoot, a health crate is worth the stroll', { tag: '@nodata' }, () => {
  const scene = world({ foes: [], crates: [{ x: 0, z: 1000, skill: null, amount: 50 }] })
  expect(priceKit(scene)!.kind).toBe('crate')
  expect(crateFallback(scene)!.kind).toBe('crate')
})

test('TNT is PLANTED when a foe stands in its blast, never thrown', { tag: '@nodata' }, () => {
  const option = priceKit(
    world({ carrying: [{ skill: SKILL.TNT, amount: 1 }], foes: [foe({ z: 300 })] })
  )!
  expect(option.kind).toBe('plant')
  expect(option.skill).toBe(SKILL.TNT)
})

test('TNT stays in the kit when nobody is near: no walking about with a lit bomb', { tag: '@nodata' }, () => {
  // The plant is priced where the pig STANDS; a far foe gives it nothing,
  // and the only other option is the pass.
  expect(
    priceKit(world({ carrying: [{ skill: SKILL.TNT, amount: 1 }], foes: [foe({ z: 3000 })] }))
  ).toBeNull()
})

test('the WITS dial turns the appetite: the dull pig barely values the crate the sharp one prizes', { tag: '@nodata' }, () => {
  // Read through the ERRAND now, which is where a crate is weighed at all
  // (the election never sees one). What the dial turns is the VALUE: a
  // quarter of the gain at the bottom, all of it at the top.
  const upgrade = {
    foes: [] as Seen[],
    crates: [{ x: 0, z: 1000, skill: null, amount: 200 }]
  }
  const dull = crateErrand(world({ ...upgrade, wits: 0 }))!
  const sharp = crateErrand(world({ ...upgrade, wits: 1 }))!
  expect(dull.kind).toBe('crate')
  expect(sharp.kind).toBe('crate')
  expect(dull.score).toBeCloseTo(sharp.score * CRATE_APPETITE, 5)
  expect(sharp.score).toBeGreaterThan(dull.score * 3)
  // The first cut of the toll ran a lone rifle below zero across the map
  // and the brain passed forever; a sliver of the worth survives any walk
  // (FAR_FLOOR).
  // Across the map, and on it: the gun's test flight stops at the ±16384
  // cube (lib/game/gunLine.ts), so a mark off the map is no mark.
  const option = priceKit(world({ foes: [foe({ z: 12000 })] }))
  expect(option).not.toBeNull()
  expect(option!.kind).toBe('gun')
  expect(option!.score).toBeGreaterThan(0)
})
test('the solved charge GROWS with the throw', { tag: '@nodata' }, () => {
  // Both stand clear of the thrower's own rim (~1100) — closer throws are
  // rightly refused as self-harm and price to nothing.
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const near = priceKit(world({ carrying: kit, foes: [foe({ z: 1300 })] }))!
  const far = priceKit(world({ carrying: kit, foes: [foe({ z: 2000 })] }))!
  expect(near.charge).toBeDefined()
  expect(far.charge).toBeDefined()
  expect(far.charge!).toBeGreaterThan(near.charge!)
})


test('the walk is TOLLED: a near healthy foe outbids a far nearly-dead one at dumb wits', { tag: '@nodata' }, () => {
  // GINGER, telemetry 2026-08-24: with a flat tax the +2 wits-scaled finish
  // bonus bought a 23-tile march. The toll is per tile now, so the near foe
  // wins the dumb election - and at wits 1 the full KILL_BONUS still pays
  // for the same march, which is the sharp play.
  const near = foe({ z: 2000, health: 50 })
  const far = foe({ z: 12000, health: 10 })
  const kit = [{ skill: SKILL.RIFLE, amount: UNLIMITED }]
  const dumb = priceKit(world({ carrying: kit, foes: [near, far], wits: 0 }))!
  expect(dumb.target).toBe(near)
  const sharp = priceKit(world({ carrying: kit, foes: [near, far], wits: 1 }))!
  expect(sharp.target).toBe(far)
})

test('distance never argues the ONLY weapon out of existence', { tag: '@nodata' }, () => {
  // The first cut of the toll ran a lone rifle below zero across the map
  // and the brain passed forever; a sliver of the worth survives any walk
  // (FAR_FLOOR).
  // Across the map, and on it: the gun's test flight stops at the ±16384
  // cube (lib/game/gunLine.ts), so a mark off the map is no mark.
  const option = priceKit(world({ foes: [foe({ z: 12000 })] }))
  expect(option).not.toBeNull()
  expect(option!.kind).toBe('gun')
  expect(option!.score).toBeGreaterThan(0)
})

test('DISTANCE is priced in TURNS, CONTINUOUSLY, and the price list has no opinion about wits', { tag: '@nodata' }, () => {
  // Play's correction, 2026-08-24: the cost used to be counted in WHOLE
  // turns, so any walk that fit inside the clock was free — and on the first
  // maps the clock is 99 seconds, which at WALK_SPEED is most of an island.
  // It is a FRACTION of a turn now: a walk that eats 80 % of one costs 0.8.
  const kit = [{ skill: SKILL.RIFLE, amount: UNLIMITED }]
  const worth = damageOf(SKILL.RIFLE)
  // In reach: no walk at all, and the whole worth, whoever is asking. The
  // foe is inside SHELTER_NEAR, so the smart pig's hugging rule has nothing
  // to add either — the mark it wants is where the pig already stands.
  const near = foe({ z: 200 })
  for (const wits of [0, 0.5, 1]) {
    const priced = priceKit(world({ carrying: kit, foes: [near], wits }))!
    expect(priced.walk).toBe(0)
    expect(priced.score).toBeCloseTo(worth, 5)
  }
  // A walk is charged the fraction of a turn it spends — the option carries
  // the walk the search actually found, so the arithmetic is checkable.
  const far = foe({ z: 12_000 })
  const priced = priceKit(world({ carrying: kit, foes: [far] }))!
  expect(priced.walk).toBeGreaterThan(0)
  const turns = (walk: number, seconds: number): number =>
    (walk / WALK_SPEED + BLOW_SPARE) / seconds
  expect(priced.score).toBeCloseTo(worth * TURN_DISCOUNT ** turns(priced.walk, 45), 5)
  // The CLOCK no longer speaks: what is left of this turn changes when a
  // blow lands, not what it is worth.
  const hurried = priceKit(world({ carrying: kit, foes: [far], timeLeft: 5 }))!
  expect(hurried.score).toBeCloseTo(priced.score, 5)
  // …but the turn's LENGTH does: the same walk is a smaller slice of a
  // longer turn.
  const roomy = priceKit(world({ carrying: kit, foes: [far], turnSeconds: 200 }))!
  expect(roomy.score).toBeGreaterThan(priced.score)
  expect(roomy.score).toBeCloseTo(worth * TURN_DISCOUNT ** turns(roomy.walk, 200), 5)
  // …and the wits change none of it.
  const sharp = priceKit(world({ carrying: kit, foes: [far], wits: 1 }))!
  expect(sharp.score).toBeCloseTo(priced.score, 5)
})

test('the turns a walk takes are counted in the ACTING pig’s own walk', { tag: '@nodata' }, () => {
  // #322: a pig walks at its record's grant, so a commando's 15 spends less of
  // a turn on the same ground than a grunt's 13 — the remake's estimate, in
  // the engine's own speed (lib/game/movement.ts, `walkSpeed`).
  const kit = [{ skill: SKILL.RIFLE, amount: UNLIMITED }]
  const worth = damageOf(SKILL.RIFLE)
  const far = foe({ z: 12_000 })
  const grunt = priceKit(world({ carrying: kit, foes: [far] }))!
  const commando = priceKit(world({ carrying: kit, foes: [far], walkSpeed: walkSpeed(15) }))!
  expect(commando.walk).toBeCloseTo(grunt.walk, 5)
  expect(commando.score).toBeGreaterThan(grunt.score)
  const turns = (walk: number, legs: number): number => (walk / legs + BLOW_SPARE) / 45
  expect(commando.score).toBeCloseTo(worth * TURN_DISCOUNT ** turns(commando.walk, walkSpeed(15)), 5)
})
test('a foe already in REACH is never charged for the clock', { tag: '@nodata' }, () => {
  // The turns are counted for the WALK. A pig standing in range with three
  // seconds left does what it can with them, and a brain that discounted
  // that would talk itself out of the only move on the board.
  const kit = [{ skill: SKILL.RIFLE, amount: UNLIMITED }]
  const near = foe({ z: 800 })
  const whole = priceKit(world({ carrying: kit, foes: [near], timeLeft: 90 }))!
  const hurried = priceKit(world({ carrying: kit, foes: [near], timeLeft: 3 }))!
  expect(hurried.score).toBeCloseTo(whole.score, 5)
})

test('a foe MANY turns off keeps a sliver, so a lone weapon is never argued away', { tag: '@nodata' }, () => {
  // The floor exists because the first cut let the toll run a lone rifle
  // below zero and the brain sat down for the rest of the battle.
  const kit = [{ skill: SKILL.RIFLE, amount: UNLIMITED }]
  const miles = foe({ z: 300_000 })
  const option = priceKit(world({ carrying: kit, foes: [miles], timeLeft: 5 }))!
  expect(option.score).toBeCloseTo(damageOf(SKILL.RIFLE) * FAR_FLOOR, 5)
  expect(option.score).toBeGreaterThan(0)
})

test('a shot the ground would swallow is taken from SOMEWHERE ELSE', { tag: '@nodata' }, () => {
  // Play: "третий свин стрельнул через гору - пуля попала в землю". A hill
  // between the pigs (Y-DOWN: the ground ABOVE them is a smaller y) blanks
  // the straight line — and play's later correction says what to do about
  // it: the firing mark is SEARCHED FOR, so the answer is a different spot,
  // not a lower score. The grenade still wins the election, because it lobs
  // over the hill from where the pig already stands and costs no walk.
  const hill: AiWorld['groundAt'] = (_x, z) => (z > 500 && z < 1000 ? -800 : 0)
  const kit = [
    { skill: SKILL.RIFLE, amount: UNLIMITED },
    { skill: SKILL.GRENADE, amount: 3 }
  ]
  // Whatever the kit picks, it does NOT strike from where the pig stands:
  // the straight line is blocked and the 45° arc dies on the hill's near
  // face, so both families have to move first. (Before the search existed
  // the lob won here by pricing a throw AS IF it landed on the foe — an
  // optimism the walk was assumed to fix.)
  const option = priceKit(world({ carrying: kit, foes: [foe({ z: 1500 })], groundAt: hill }))!
  expect(option.walk).toBeGreaterThan(0)
  // …and with only the rifle the shot is still taken — from off the line,
  // at the price of the walk round.
  const rifled = priceKit(
    world({ carrying: [{ skill: SKILL.RIFLE, amount: UNLIMITED }], foes: [foe({ z: 1500 })], groundAt: hill })
  )!
  expect(rifled.kind).toBe('gun')
  expect(rifled.walk).toBeGreaterThan(0)
  // The mark is beside the hill, not on the crow line through it.
  expect(Math.abs(rifled.stand.x)).toBeGreaterThan(0)
  expect(rifled.score).toBeLessThan(damageOf(SKILL.RIFLE))
})
test('a RIDGE in the arc: the smart pig pitches over it, the dumb one WALKS round', { tag: '@nodata' }, () => {
  // Play's order (2026-08-24): pitch tuning for the smart alone. A
  // 1200-high ridge across z 1000..2000 kills the 45° arc on its near face,
  // so at wits 0 the foe at z 3000 is out of the throw's whole reach — and
  // the dumb pig now does the dumb thing that WORKS: it walks past the ridge
  // to a mark it can throw from, and throws from there with a solved charge.
  // At wits 1 the ladder finds a steeper come-up whose arc clears the ridge
  // from where the pig stands, so the sharp one never moves.
  const ridge: AiWorld['groundAt'] = (_x, z) => (z > 1000 && z < 2000 ? -1200 : 0)
  const kit = [{ skill: SKILL.GRENADE, amount: 3 }]
  const target = foe({ z: 3000 })
  const sharp = priceKit(world({ carrying: kit, foes: [target], wits: 1, groundAt: ridge }))!
  expect(sharp.kind).toBe('lob')
  expect(sharp.walk).toBe(0)
  expect(sharp.aim).toBeGreaterThan(512)
  expect(sharp.charge).toBeDefined()
  const dull = priceKit(world({ carrying: kit, foes: [target], wits: 0, groundAt: ridge }))!
  expect(dull.kind).toBe('lob')
  expect(dull.aim).toBeUndefined()
  expect(dull.walk).toBeGreaterThan(0)
  // Past the ridge, and near enough to the foe to throw at him.
  expect(dull.stand.z).toBeGreaterThan(2000)
  expect(dull.charge).toBeDefined()
})
test('flat ground needs no tuning: a smart lob keeps the 45° start', { tag: '@nodata' }, () => {
  // The ladder stops at the first rung that lands within the slack, so an
  // unobstructed throw never climbs and the option carries no aim at all.
  const sharp = priceKit(
    world({ carrying: [{ skill: SKILL.GRENADE, amount: 3 }], foes: [foe({ z: 1500 })], wits: 1 })
  )!
  expect(sharp.kind).toBe('lob')
  expect(sharp.aim).toBeUndefined()
  expect(sharp.charge).toBeDefined()
})