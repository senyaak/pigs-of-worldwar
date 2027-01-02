// PHASE 002 (domain) — 50 JETPACK, its ride and its parachute. Pure.
//
// Read whole in `weapons/jetpack.md` (the disasm repo): the fire arm 0x47C70A,
// the pack's per-frame arm 0x436349, the destructor 0x434E48 and the hand-cut,
// kind 47's arm of 0x435B90. Every number asserted here says where it was
// read; the frame-by-frame ones are the exe's per-frame arithmetic, stepped
// once per `FRAME_SECONDS` (lib/game/jetpack.ts says why that clock).

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { burstPoint } from '../src/lib/game/burstPoint'
import type { AttackParts } from '../src/lib/game/attack'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { JETPACK_EFFECT_ID } from '../src/lib/game/blast'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import {
  ARMING_FRAMES,
  LAUNCH_CLEARANCE,
  LAUNCH_SPEED,
  LET_GO_JUMP,
  LET_GO_SPEED,
  PACK_BLAST,
  JETPACK_KIND,
  PACK_DAMAGE,
  PACK_FORCE,
  PilotPhase,
  RIDE_LIMIT,
  THROW_LIFT,
  THRUST,
  THRUST_FRAMES,
  createJetpack,
  packBody
} from '../src/lib/game/jetpack'
import type { JetpackWorld } from '../src/lib/game/jetpack'
import { SINK_FRAMES, SINK_STEP } from '../src/lib/game/waterSink'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { crateTouching, pigBox } from '../src/lib/game/bodyTouch'
import { UNTURNED, bodyOf } from '../src/lib/game/projectileBody'
import { meetsBox } from '../src/lib/game/projectileBody'
import { createAirDrops } from '../src/lib/game/airDrop'
import { LOB_STEP } from '../src/lib/game/lobs'
import type { Pickup } from '../src/lib/game/pickups'
import { ANIM } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import type { BattleEvent } from '../src/lib/game/events'
import type { Bullets } from '../src/lib/game/bullets'
import type { Lobs } from '../src/lib/game/lobs'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { DROP_HEIGHT } from '../src/lib/game/parachute'
import type { CanopyWorld } from '../src/lib/game/canopyLanding'
import { bodiesOf, canopyOver, standing } from './canopyFixture'
import { block, cratesOf, crateIn, fieldOf } from './roundWorld'
import type { Extent } from './roundWorld'
import { terrain } from './fixture'
import { waterSounds } from './listening'
import { colliderRadius } from '../src/lib/game/projectileCollider'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

/** 45° in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
const COMMANDO = 4

/** A COMMANDO — class 4 carries the jetpack (lib/game/kits.ts) — at (x, z). */
const commando = (x = 0, z = 0): { pig: Pig; pigs: Pig[] } => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot'] }],
    spawns: [{ x, z, heading: 0, pigClass: COMMANDO }]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  return { pig: pigs[0], pigs }
}

/** A jetpack over flat ground at height 0, recording what it says and whom
 * it knocks. */
const rig = (
  pigs: Pig[],
  bodies: Partial<Pick<JetpackWorld, 'obstacles' | 'crates'>> & { canopy?: Partial<CanopyWorld> } = {},
  query: TerrainQuery = terrain(() => 0)
) => {
  const events: BattleEvent[] = []
  const knocked: Pig[] = []
  const jetpack = createJetpack(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query,
      mines: { tread: () => false },
      knock: (pig) => knocked.push(pig),
      obstacles: bodies.obstacles ?? NO_OBSTACLES,
      crates: bodies.crates ?? { touching: () => null, touched: () => {} },
      canopy: canopyOver(query, bodies.canopy)
    },
    (event) => events.push(event)
  )
  /** One exe frame. */
  const frame = (): void => jetpack.update(FRAME_SECONDS)
  return { jetpack, events, knocked, frame }
}

test('the numbers are the row and the arms', { tag: '@nodata' }, () => {
  // exe: weapons/jetpack.md, row 47 at 0x4C2788 — speed 35, scaled by the
  // full charge 0xFFF out of 4096 that the fire routine hands it (0x493f25).
  expect(LAUNCH_SPEED).toBe(34)
  // exe: 0x43638C..0x43639F — a seventh of it, by a signed divide.
  expect(THRUST).toBe(4)
  // exe: kind 47 lives sixty frames (the constructor's lifetime switch), and
  // row 47's arming is 5 (0x4C2788).
  expect(THRUST_FRAMES).toBe(60)
  expect(ARMING_FRAMES).toBe(5)
  // exe: 0x434F91 — the burst: effect 0x52, radius 1024, force 2600, twenty
  // points (2560).
  expect([PACK_BLAST, PACK_FORCE, PACK_DAMAGE, JETPACK_EFFECT_ID]).toEqual([1024, 2600, 2560, 0x52])
  // exe: 0x435CFA and 0x435D96..0x435DA5 — 356 back, at 34 / 2.
  expect([LET_GO_JUMP, LET_GO_SPEED]).toEqual([356, 17])
  // exe: 0x436412..0x436498 — the box of ±12288 (0x3000).
  expect(RIDE_LIMIT).toBe(12288)
})

test('it takes off from at least the clearance over the ground', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const { jetpack } = rig(pigs)
  expect(jetpack.begin(pig, AIM_45)).toBe(true)
  // exe: 0x47C790..0x47C7C0 — the root bone, raised to ground + 0x100. The
  // pig's hip is its feet here (a body with no art), so it is raised.
  expect(jetpack.state().pack?.y).toBe(-256)
  expect(LAUNCH_CLEARANCE).toBe(256)
  // …and a second take-off while one is up is refused.
  expect(jetpack.begin(pig, AIM_45)).toBe(false)
})

test('SIXTY frames of thrust along a straight line, weightless', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const { jetpack, frame, events } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  // exe: 0x47C89C — clip 38, the FLYING pose, for the ride.
  expect(events).toContainEqual({ kind: 'clip', pig: pig.id, index: ANIM.EJECTED, once: false })
  let last = jetpack.state().pack!
  for (let k = 1; k <= THRUST_FRAMES; k++) {
    frame()
    const now = jetpack.state().pack!
    const dz = now.z - last.z
    const up = last.y - now.y
    // exe: 0x436382 — a seventh of the launch speed added every frame on
    // ages 1..59, and no gravity at birth (row 47 asks for none, 0x4A8E4B):
    // every frame covers four more than the last along the launch line, and
    // the line does not bend.
    const along = LAUNCH_SPEED + THRUST * Math.min(k, THRUST_FRAMES - 1)
    expect(Math.hypot(dz, up), `frame ${k}`).toBeCloseTo(along, 6)
    expect(up / dz, `frame ${k} bent`).toBeCloseTo(1, 9)
    expect(now.x).toBeCloseTo(0, 9)
    // …and the PILOT is where the pack is (0x43649B..0x436545).
    expect(pig.position).toEqual({ x: now.x, y: now.y + pig.body.footOffset, z: now.z })
    last = now
  }
  // exe: 0x436367 — at the sixtieth frame the attach-a-force routine puts
  // plain gravity on, ten a frame squared, and the thrust is over: the climb
  // now slows by ten a frame.
  frame()
  const after = jetpack.state().pack!
  const climbed = last.y - after.y
  const lastClimb = (LAUNCH_SPEED + THRUST * (THRUST_FRAMES - 1)) * Math.SQRT1_2
  expect(climbed).toBeCloseTo(lastClimb - 10, 6)
  expect(after.z - last.z).toBeCloseTo(lastClimb, 6)
  expect(jetpack.state().pilot).toEqual({ pig: pig.id, phase: PilotPhase.Riding })
})

test('it holds its x and z inside the box while it is ridden', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando(0, 12000)
  const { jetpack, frame } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k < 30; k++) frame()
  // exe: 0x436412..0x436498 — clamped to ±12288, and the pilot with it.
  expect(jetpack.state().pack!.z).toBe(RIDE_LIMIT)
  expect(pig.position.z).toBe(RIDE_LIMIT)
})

test('ridden down: the pilot is thrown off the top and the pack bursts for twenty', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const { jetpack, frame, events, knocked } = rig(pigs)
  const health = pig.health
  jetpack.begin(pig, AIM_45)
  let frames = 0
  while (jetpack.live() && frames < 2000) {
    frame()
    frames++
  }
  // exe: weapons/jetpack.md, 0x436367 — no destructor at sixty: the
  // pack comes down under gravity with the pig still on, and only the
  // landing (state 2 → 6, 0x437F31) ends it.
  expect(frames).toBeGreaterThan(THRUST_FRAMES)
  expect(jetpack.live()).toBe(false)
  // exe: 0x434F2D, 0x434F4E — lifted 180 and put into the FLYING state; the
  // battle's own flight takes it from there.
  expect(knocked).toEqual([pig])
  expect(pig.position.y).toBe(-THROW_LIFT + pig.body.footOffset)
  expect(THROW_LIFT).toBe(180)
  // exe: 0x434F91 — the blast, effect 0x52, where the pack came down.
  const blast = events.find((event) => event.kind === 'blasted')
  if (blast === undefined || blast.kind !== 'blasted') throw new Error('the pack never burst')
  expect(blast.effect).toBe(0x52)
  expect([blast.at.x, blast.at.z]).toEqual([pig.position.x, pig.position.z])
  // The ground here is the fixture's flat 0 (Y-down, so the sign is noise).
  expect(blast.at.y).toBeCloseTo(0, 9)
  // From the middle of the map, it came down on the box's edge: the coast
  // under gravity is longer than the climb, and nothing slows it sideways.
  expect(blast.at.z).toBe(RIDE_LIMIT)
  // …and its destructor's end is told, for the scorch: kind 47 and row +0x0C
  // (effects/blast-scorch.md § Kind by kind, 0x435A16).
  expect(events.filter((event) => event.kind === 'detonated')).toEqual([
    { kind: 'detonated', at: blast.at, projectile: 47, damage: 2560 }
  ])
  // …and the pilot 90 over it is in its core: the whole twenty (2560 / 128).
  expect(pig.health).toBe(health - 20)
  // exe: weapons/jetpack-let-go.md, 0x49432E..0x494340 — skill 50's record
  // does not pass the turn at the press (`[game+0x518]` = 0); the destructor
  // hands it on itself when the pilot is the acting pig (0x434F81), which the
  // battle hears as `pilotThrown`.
  expect(endsTurn(SKILL.JETPACK)).toBe(false)
  expect(events.filter((event) => event.kind === 'pilotThrown')).toEqual([{ kind: 'pilotThrown', pig: pig.id }])
})

test('a press lets go once the pack has armed — and not before', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const { jetpack, frame, events, knocked } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  // exe: 0x435BB3..0x435BC0 — the hand-cut refuses state 0, and the pack
  // leaves state 0 once its timer is past five (0x436967).
  for (let k = 0; k < ARMING_FRAMES; k++) {
    frame()
    expect(jetpack.bailable(), `frame ${k + 1}`).toBe(false)
    expect(jetpack.bail()).toBe(false)
  }
  frame()
  expect(jetpack.bailable()).toBe(true)
  const before = jetpack.state().pack!
  const where = { ...pig.position }
  expect(jetpack.bail()).toBe(true)
  // exe: 0x4716C0 — `Pig::StartParachuting`: the canopy, clip 82; called with
  // 1 (0x435DB8), the argument that plays its sound (0x471755).
  expect(events).toContainEqual({ kind: 'dropOpened', pig: pig.id, sounded: true })
  expect(events).toContainEqual({ kind: 'clip', pig: pig.id, index: ANIM.PARACHUTE, once: false })
  expect(jetpack.state().pilot).toEqual({ pig: pig.id, phase: PilotPhase.Canopy })
  // exe: 0x435CD3..0x435D81 — turned round and put 356 back along the new
  // heading (the launch heading was +z).
  const cut = jetpack.state().pack!
  expect(cut.z).toBeCloseTo(before.z - LET_GO_JUMP, 6)
  expect(cut.y).toBeCloseTo(before.y, 9)
  // exe: 0x435DC3 — letting go clears the hand-detonate flag: a second press
  // lets go of nothing.
  expect(jetpack.bailable()).toBe(false)
  expect(jetpack.bail()).toBe(false)
  // exe: 0x435DAB — SET going at 17 along the launch pitch and the reversed
  // heading; and the thrust at 0x436382 asks nothing about an owner, so this
  // frame adds its four the same way before the step.
  frame()
  const next = jetpack.state().pack!
  expect(Math.hypot(next.z - cut.z, next.y - cut.y)).toBeCloseTo(LET_GO_SPEED + THRUST, 6)
  expect(next.z).toBeLessThan(cut.z)
  // …and the pilot comes STRAIGHT down where it let go.
  expect(pig.position.x).toBe(where.x)
  expect(pig.position.z).toBe(where.z)
  // exe: movement/physics.md, 0x410DE0 — from rest: the first frame's pull moves it in
  // the second.
  expect(pig.position.y).toBe(where.y)
  frame()
  expect(pig.position.y).toBeGreaterThan(where.y)
  let frames = 0
  while (jetpack.live() && frames < 4000) {
    frame()
    frames++
  }
  // exe: 0x4717D0 — the drop-in's own touchdown: the canopy goes, clip 10.
  expect([pig.position.x, pig.position.z]).toEqual([where.x, where.z])
  expect(pig.position.y).toBeCloseTo(0, 9)
  expect(events).toContainEqual({ kind: 'dropCut', pig: pig.id })
  expect(events).toContainEqual({ kind: 'clip', pig: pig.id, index: ANIM.LAND, once: true })
  expect(events).toContainEqual(expect.objectContaining({ kind: 'dropLanded', pig: pig.id, wet: false }))
  expect(jetpack.holds(pig)).toBe(false)
  // exe: weapons/jetpack-let-go.md, 0x477241 → 0x4717D0 — on dry ground, and
  // the battle is told the pilot is down with its turn (lib/game/battle/wade.ts).
  expect(events).toContainEqual({ kind: 'pilotLanded', pig: pig.id, wet: false })
  // The pack burst on its own somewhere, and nobody was knocked off it — so
  // nothing ended the turn (0x434F81 wants an owner).
  expect(events.filter((event) => event.kind === 'blasted')).toHaveLength(1)
  expect(knocked).toEqual([])
  expect(events.some((event) => event.kind === 'pilotThrown')).toBe(false)
})

test('#660 R1 R2 a let-go canopy over an object in water lands on its top, dry', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  // Lake everywhere, and a deck 300 over the ground under the whole drop that
  // touches nothing but what stands on it.
  const LAKE = TILE_WATER | 4
  const lake = terrain(
    () => 0,
    () => ({ type: LAKE })
  )
  const DECK = -300
  const deck = bodiesOf({ objects: [standing(1, { x: 0, z: 0 }, { across: 20000, tall: -DECK })] })
  const { jetpack, frame, events } = rig(pigs, { canopy: { bodies: deck } }, lake)
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k <= ARMING_FRAMES; k++) frame()
  expect(jetpack.bail()).toBe(true)
  for (let k = 0; k < 4000 && jetpack.state().pilot !== null; k++) frame()
  // exe: parachute/object-landing.md § Landed, 0x4718B1 — on an object the
  // body is not put at the ground's height but lifted clear of what it
  // touches, here nothing: it stands on the deck.
  expect(pig.position.y).toBe(DECK)
  // exe: 0x4717D0, never the water's 0x471BE0 (0x477186 is the landscape's
  // pick): the landing is dry, and the pilot keeps its bare back.
  expect(events).toContainEqual(expect.objectContaining({ kind: 'dropLanded', pig: pig.id, wet: false }))
  expect(events).toContainEqual({ kind: 'pilotLanded', pig: pig.id, wet: false })
})

test('the press ARMS like a gun, and the take-off is at the end of the fuse', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md, 0x493f25 — the jetpack goes through
  // `Pig::Fire` with the full charge, so the battle cry and the ten-frame
  // fuse come first, and the fire arm 0x47C70A at its end.
  const { pig } = commando()
  pig.holding = SKILL.JETPACK
  const took: [Pig, number][] = []
  let barks = 0
  let up = false
  const parts: AttackParts = {
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: { parked: () => false, thrown: () => 0, live: () => 0 } as unknown as Lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: { begin: () => false } as unknown as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack: {
      begin: (who, aim) => {
        took.push([who, aim])
        up = true
        return true
      },
      bailable: () => false,
      bail: () => false,
      live: () => up
    },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    sights: { refuse: () => {}, angle: () => AIM_45 } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {
      barks++
    }
  }
  const attack = createAttack(parts)
  attack.press()
  expect(attack.begin(pig, SKILL.JETPACK)).toBe('used')
  expect(barks).toBe(1)
  expect(took).toEqual([])
  for (let k = 0; k < 40 && took.length === 0; k++) attack.update(FRAME_SECONDS / 2, pig, SKILL.JETPACK)
  expect(took).toEqual([[pig, AIM_45]])
  // …and the shot is not over while the jetpack is.
  expect(attack.settled()).toBe(false)
  up = false
  expect(attack.settled()).toBe(true)
  // A press while one is up starts nothing.
  up = true
  attack.press()
  expect(attack.begin(pig, SKILL.JETPACK)).toBe('none')
})

// ——— What the pack MEETS: a pig, a box, a crate (`weapons/jetpack.md`
// § Meeting a box, a building or a pig, read to the handler's last `ret`). ———

/** A COMMANDO at the origin, and one other pig of the other side, stood
 * wherever a spec puts it. */
const pilotAndOne = (): { pig: Pig; other: Pig; pigs: Pig[] } => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['pilot'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: COMMANDO },
      { x: 5000, z: 5000, heading: 0, pigClass: COMMANDO }
    ]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  return { pig: pigs[0], other: pigs[1], pigs }
}

/** Where the pack is after `frames` frames of a 45° ride from the origin over
 * empty ground: a twin ridden with nothing in its way. */
const packAfter = (frames: number): { x: number; y: number; z: number } => {
  const { pig, pigs } = commando()
  const { jetpack, frame } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k < frames; k++) frame()
  const pack = jetpack.state().pack
  if (pack === null) throw new Error('the twin pack ended')
  return { x: pack.x, y: pack.y, z: pack.z }
}

/** Half the pig's box up and down: its middle over its feet (exe:
 * movement/collision-box.md, 0x466F19, 0x479860). */
const PIG_UP = 160

/** Stand `pig` with the middle of its box at `at`. */
const standAt = (pig: Pig, at: { x: number; y: number; z: number }): void => {
  pig.position = { x: at.x, y: at.y + PIG_UP, z: at.z }
}

const blasts = (events: BattleEvent[]) =>
  events.flatMap((event) => (event.kind === 'blasted' ? [event] : []))

test('R1 an ARMED pack bursts on the pig it touches, as on landing', { tag: '@nodata' }, () => {
  const { pig, other, pigs } = pilotAndOne()
  // On the line the pack flies, well past its five frames of arming.
  const on = packAfter(10)
  standAt(other, on)
  const health = other.health
  const { jetpack, frame, events, knocked } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  let frames = 0
  while (jetpack.live() && frames < 20) {
    frame()
    frames++
  }
  // exe: weapons/jetpack.md, 0x4382D6 → 0x438462 — a pig met in state 2
  // sends the pack to state 6: it is gone long before it could come down.
  expect(jetpack.live()).toBe(false)
  expect(frames).toBeLessThanOrEqual(10)
  expect(blasts(events)).toHaveLength(1)
  const [blast] = blasts(events)
  // exe: 0x434F91 — the burst is the landing's: effect 0x52, where it met
  // the pig — the pack's box (0x4322A2, its corner radius
  // 0x4056E2) on the pig's (lib/game/bodyTouch.ts `pigBox`).
  expect(blast.effect).toBe(0x52)
  const CORNER = colliderRadius(JETPACK_KIND)
  expect(Math.abs(blast.at.x - on.x)).toBeLessThanOrEqual(PIG_SIDE + CORNER)
  expect(Math.abs(blast.at.y - on.y)).toBeLessThanOrEqual(PIG_UP + CORNER)
  expect(Math.abs(blast.at.z - on.z)).toBeLessThanOrEqual(PIG_SIDE + CORNER)
  // exe: 0x434F2D, 0x434F4E — the pilot lifted 180 off the burst
  // and thrown, exactly as on landing — off the pack's own centre, of which
  // the burst is the whole part (0x432862..0x4328A8, lib/game/burstPoint.ts).
  expect(knocked).toEqual([pig])
  expect(burstPoint({ ...blast.at, y: pig.position.y + THROW_LIFT }).y).toBeCloseTo(blast.at.y, 9)
  // R4 — exe: 0x477390 → 0x478052 turns kind 47 away: the touch itself
  // gives the pig nothing, so all it takes is the blast's share — inside the
  // core of 512 (lib/game/grenade.ts) the whole twenty, 2560 / 128.
  expect(health - other.health).toBe(PACK_DAMAGE / 128)
})

test('#483 R2 the flying pack touches a pig by its box: 32 either side of its line', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md — kind 47's arm 0x4322A2 gives the
  // pack MakeCollider(0, 0x40, 0x80, 0x40) at 0x4322B8, halved by 0x405650 at
  // 0x4AA990: half-extents 32, 64, 32, its long side along the flight (row 47
  // +0x26 = 1, 0x4C27AE; weapons/fire/projectile-pose.md, 0x4361F2..0x436297).
  // Flying along z, its short side across is the world's x: it reaches 32 out
  // of its line, and the pig's box 80 towards it (movement/collision-box.md,
  // 0x466F19) — so a pig 110 to the side, past the birth box's 80 + 17.5, is
  // touched; one 115 out is not.
  for (const [side, touched] of [
    [110, true],
    [115, false]
  ] as const) {
    const { pig, other, pigs } = pilotAndOne()
    const on = packAfter(10)
    standAt(other, { x: on.x + side, y: on.y, z: on.z })
    const { jetpack, frame, events } = rig(pigs)
    jetpack.begin(pig, AIM_45)
    for (let k = 0; k < 12 && jetpack.live(); k++) frame()
    // exe: 0x4382D6 → 0x438462 — a pig met in state 2 bursts it.
    expect(blasts(events).length, `a pig ${side} beside the line`).toBe(touched ? 1 : 0)
    if (touched) expect(Math.abs(blasts(events)[0].at.x - on.x)).toBeLessThan(1)
  }
})

test('R1 an unarmed pack flies on through a pig — its first five frames', { tag: '@nodata' }, () => {
  const { pig, other, pigs } = pilotAndOne()
  // A little behind where it is two frames in: the pack is inside the touch
  // for its first four frames and past it from the fifth, the armed ones all
  // clear of it.
  const on = packAfter(2)
  standAt(other, { x: on.x, y: on.y, z: on.z - 40 })
  // Not an empty scene: the pack of those first frames does touch the pig.
  const early = packAfter(3)
  expect(meetsBox(packBody(early, { x: 0, y: -1, z: 1 }), pigBox(other))).toBe(true)
  const health = other.health
  const { jetpack, frame, events } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k < 10; k++) frame()
  // exe: 0x438462 asks for state 2, and the pack is in state 0 until its
  // timer is past five (0x436967): the touch leaves it as it was.
  expect(jetpack.state().pack).not.toBeNull()
  expect(blasts(events)).toEqual([])
  expect(other.health).toBe(health)
})

/** How far behind the let-go pack the pig stands in the spec below. */
const BEHIND = 100

test('R1 …and the four frames after a let-go', { tag: '@nodata' }, () => {
  const { pig, other, pigs } = pilotAndOne()
  const { jetpack, frame, events } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k < 10; k++) frame()
  expect(jetpack.bail()).toBe(true)
  const cut = jetpack.state().pack
  if (cut === null) throw new Error('no pack after the let-go')
  // A pig BEHIND where the pack now is, along the way it flew in: the pack,
  // turned round, flies away from it — inside the touch for its first frame,
  // its box reaching 64 along its flight (0x4322A2, lib/game/jetpack.ts
  // `packBody`), out of it by the time it arms again.
  standAt(other, { x: cut.x, y: cut.y, z: cut.z + BEHIND })
  const health = other.health
  frame()
  const first = jetpack.state().pack
  if (first === null) throw new Error('no pack a frame after the let-go')
  expect(meetsBox(packBody(first, { x: first.vx, y: first.vy, z: first.vz }), pigBox(other))).toBe(true)
  // exe: 0x435DC9..0x435DDD — state 0 and the timer at two: not armed again
  // until the timer is past five, so the touch does nothing.
  for (let k = 1; k < 4; k++) frame()
  expect(jetpack.state().pack).not.toBeNull()
  expect(blasts(events)).toEqual([])
  expect(other.health).toBe(health)
})

/** Everything past z = `from`, as a box across the flight. */
const past = (from: number): Extent => ({ x: [-3000, 3000], y: [-6000, 6000], z: [from, from + 6000] })

test('#880 R1 a wall it passes 20 to its side bursts it, and one 40 away does not', { tag: '@nodata' }, () => {
  for (const [side, count] of [
    [20, 1],
    [40, 0]
  ] as const) {
    const { pig, pigs } = commando()
    // The wall runs along the flight, its near face `side` off the pack's line.
    const wall = block(1, { x: [side, side + 500], y: [-6000, 6000], z: [300, 6000] })
    const { jetpack, frame, events } = rig(pigs, { obstacles: fieldOf(wall) })
    jetpack.begin(pig, AIM_45)
    for (let k = 0; k < 20 && jetpack.live(); k++) frame()
    // exe: weapons/fire/collider-by-kind.md, 0x4322A2 — a box of 64 across its
    // flight, 32 either side of its line; two boxes meet when they overlap
    // (movement/box-box.md, 0x402610); 0x4382EB -> 0x438462 bursts it.
    expect(blasts(events), `${side} to its side`).toHaveLength(count)
    if (count === 0) continue
    expect(blasts(events)[0].at.x).toBeCloseTo(0, 6)
    expect(blasts(events)[0].at.z).toBeLessThan(300)
  }
})

test('R1 a box — a building, a vehicle, a prop — bursts it the same', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  // A wall across the flight, everything past z = 300.
  const WALL = 300
  const { jetpack, frame, events, knocked } = rig(pigs, { obstacles: fieldOf(block(1, past(WALL))) })
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k < 20 && jetpack.live(); k++) frame()
  // exe: 0x4382EB → 0x438330 → 0x438462 — any body that is not a pig, a
  // projectile or an effect takes the pig's own path to state 6.
  expect(jetpack.live()).toBe(false)
  expect(blasts(events)).toHaveLength(1)
  const [blast] = blasts(events)
  expect(blast.effect).toBe(0x52)
  // Met where its nose came to it, not a frame's flight past that (the pieces of
  // lib/game/lobs.ts `LOB_STEP`): its box, 64 along a flight 45° up and 32 to
  // its side (0x4322A2), reaches 67.9 ahead of its centre.
  const NOSE = (64 + 32) * Math.SQRT1_2
  expect(blast.at.z).toBeGreaterThan(WALL - NOSE - 1)
  expect(blast.at.z).toBeLessThanOrEqual(WALL - NOSE + LOB_STEP)
  expect(knocked).toEqual([pig])
})

test('R1 a crate bursts it, and the crate is told it was touched', { tag: '@nodata' }, () => {
  const { pig, pigs } = commando()
  const CRATE = 7
  const { contact, told: touched } = cratesOf([crateIn(CRATE, past(300))])
  const { jetpack, frame, events } = rig(pigs, { crates: contact })
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k < 20 && jetpack.live(); k++) frame()
  // exe: 0x4382EB → 0x438462 for the pack; the pickup class's own slot
  // 0x4664F0 for the crate.
  expect(jetpack.live()).toBe(false)
  expect(blasts(events)).toHaveLength(1)
  expect(touched).toEqual([CRATE])
})

test('R2 only the pack touches: a pig in the RIDER is not met', { tag: '@nodata' }, () => {
  const { pig, other, pigs } = pilotAndOne()
  // 150 to the side of the line: inside two pig bodies (80 + 80), outside
  // the pack's touch — its box's 32 across (0x4322A2, halved by 0x405650)
  // and the pig's 80.
  const SIDE = 150
  expect(SIDE).toBeGreaterThan(PIG_SIDE + 0x40 / 2)
  expect(SIDE).toBeLessThan(2 * PIG_SIDE)
  const on = packAfter(10)
  standAt(other, { x: on.x + SIDE, y: on.y, z: on.z })
  const health = other.health
  const { jetpack, frame, events } = rig(pigs)
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k < 20; k++) frame()
  // exe: 0x47C877 — the pilot's body is out of the physics for the ride
  // (0x416BA6, 0x406A3F skip it), so only the pack's own body meets anything.
  expect(jetpack.state().pack).not.toBeNull()
  expect(blasts(events)).toEqual([])
  expect(other.health).toBe(health)
})

test('R4 a crate under its canopy loses it at the touch and drops', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const CRATE = 9
  const drops = createAirDrops(
    { groundOf: () => 0, at: () => ({ x: 0, y: 0, z: 0 }) },
    (event) => events.push(event)
  )
  drops.send(CRATE, 0, DROP_HEIGHT)
  drops.update(1)
  const [descent] = drops.live()
  expect(descent.drop.chute).toBe(true)
  // exe: the pickup class's slot 0x4664F0, 0x4665B1..0x46664E — whatever
  // touches it: the canopy finished (0x4665CA), gravity on (0x4665DD).
  expect(drops.touched(CRATE)).toBe(true)
  expect(descent.drop.chute).toBe(false)
  expect(events).toContainEqual({ kind: 'crateCut', id: CRATE, at: { x: 0, y: descent.drop.y, z: 0 } })
  // …once: a crate touched already, or one not coming down, has none.
  expect(drops.touched(CRATE)).toBe(false)
  expect(drops.touched(CRATE + 1)).toBe(false)
  // And the crate is met where its descent has it, not on its ground.
  const crate: Pickup = {
    id: CRATE,
    x: 0,
    z: 0,
    kind: 'crate',
    skill: null,
    amount: 10,
    body: { id: CRATE, x: 0, z: 0, top: -64, bottom: 64, halfX: 64, halfZ: 64, turn: 0, sloped: false }
  }
  const lift = descent.drop.y
  const packAt = (y: number) => bodyOf(JETPACK_KIND, { x: 0, y, z: 0 }, UNTURNED)
  expect(crateTouching(packAt(lift), [crate], () => lift)?.id).toBe(CRATE)
  expect(crateTouching(packAt(0), [crate], () => lift)).toBeNull()
  expect(crateTouching(packAt(0), [crate], () => 0)?.id).toBe(CRATE)
})

// ---- doused: the water puts the pack out (`weapons/jetpack-doused.md`) ----

/** Flat ground at 0 whose far half, z past 6000, is water (type 4 with the
 * water bit): the take-off is on dry land and the ride comes down plunging
 * into the water on the box's edge. */
const lake = (): TerrainQuery => terrain(() => 0, (_x, z) => (z > 6000 ? { type: TILE_WATER | 4 } : {}))

/** Ride a pack from (0, 0) until the water puts it out; the pilot's place the
 * frame before is what the douse lifts it from. */
const rideIntoWater = () => {
  const { pig, pigs } = commando()
  const rigged = rig(pigs, {}, lake())
  const health = pig.health
  rigged.jetpack.begin(pig, AIM_45)
  let before = { ...pig.position }
  for (let k = 0; k < 2000 && rigged.jetpack.state().pack?.doused !== true; k++) {
    before = { ...pig.position }
    rigged.frame()
  }
  return { ...rigged, pig, health, before }
}

test('doused R1 the pilot is lifted 180 and dropped in, with no blast', { tag: '@nodata' }, () => {
  const { jetpack, events, knocked, pig, health, before } = rideIntoWater()
  // exe: weapons/jetpack-doused.md, 0x437C8C..0x437C92 — coming down steeper
  // than it travels, it meets the water plunging, and plunging douses; the
  // douse's own step already runs its first sink frame (0x4A8955, then the
  // walk from 0x4A895A), so 24 of the 25 are left.
  expect(jetpack.state().pack?.doused).toBe(true)
  expect(jetpack.state().pack?.sinking).toBe(SINK_FRAMES - 1)
  // exe: 0x437CF3, 0x437D26 — FT_WATER and the splash, on the surface.
  expect(events.map((event) => event.kind)).toContain('doused')
  // …and no other sound of the contact (#1252).
  expect(waterSounds(events)).toEqual(['FT_WATER'])
  // exe: 0x437D98 — the pilot lifted 180
  // from where the pack seated it a frame before the contact (0x4A8930 runs
  // the physics before the object update)…
  expect(pig.position).toEqual({ x: before.x, y: before.y - THROW_LIFT, z: before.z })
  // …and put into FLYING (0x437DDE → 0x470C70, clip 38 at 0x470CF5), which
  // writes no velocity: the battle's own flight from rest.
  expect(knocked).toEqual([pig])
  expect(events.filter((event) => event.kind === 'clip').at(-1)).toEqual({
    kind: 'clip',
    pig: pig.id,
    index: ANIM.EJECTED,
    once: false
  })
  // exe: 0x437DE3 — let go: the jetpack has the pilot no more.
  expect(jetpack.holds(pig)).toBe(false)
  expect(jetpack.state().pilot).toBeNull()
  // exe: 0x4328C9 — the quiet flag sends Detonate past the landing's arm:
  // no burst, no twenty points…
  expect(events.map((event) => event.kind)).not.toContain('blasted')
  expect(pig.health).toBe(health)
  // …and no `Game::EndTurn` (0x434F81 is the landing's alone): the battle is
  // told the pilot keeps the turn (lib/game/battle/wade.ts).
  expect(events).toContainEqual({ kind: 'pilotDoused', pig: pig.id })
})

test('doused R3 the pack sinks 32 a frame for 25 frames and is gone, quietly', { tag: '@nodata' }, () => {
  const { jetpack, events, frame } = rideIntoWater()
  const heard = events.length
  const doused = jetpack.state().pack
  if (doused === null) throw new Error('the pack was not doused')
  // exe: 0x437D34 — `[pack+0x86] = 0x19`; 0x435FA8..0x435FE0 lower the body
  // 0x20 a frame, the first of them in the douse's own step S0
  // (`weapons/jetpack-doused.md` § When 0x22 is deleted, step by step).
  expect(SINK_FRAMES).toBe(25)
  expect(SINK_STEP).toBe(32)
  expect(doused.sinking).toBe(SINK_FRAMES - 1)
  for (let k = 1; k < SINK_FRAMES; k++) {
    frame()
    const pack = jetpack.state().pack
    if (pack === null) throw new Error(`gone after ${k} frames`)
    expect(pack.y, `frame ${k}`).toBe(doused.y + k * SINK_STEP)
    expect([pack.x, pack.z]).toEqual([doused.x, doused.z])
    expect(pack.sinking).toBe(SINK_FRAMES - 1 - k)
    // exe: 0x435F97 — the sinking pack raises the wait's byte every frame.
    expect(jetpack.live()).toBe(true)
  }
  // exe: 0x435FE3..0x43600C — S24 took the counter to nought and set state 6;
  // S25's update marks it finished (0x43614C) and the walk deletes it.
  frame()
  expect(jetpack.state().pack).toBeNull()
  expect(jetpack.live()).toBe(false)
  // exe: 0x4357F9, 0x435814, 0x435975 — Detonate's quiet tail: no burst, no
  // hit camera, no ground mark. Nothing more is said after the splash.
  expect(events.slice(heard)).toEqual([])
})

// ——— The let-go pilot under its canopy and once down
// (`weapons/jetpack-let-go.md`, read to the arm's `ret`). ———

/** A commando at the origin, heading +z, holding 50 with `jetpacks` of them,
 * let go of its pack high up. */
const bailedOut = (jetpacks: number) => {
  const { pig, pigs } = commando()
  pig.holding = SKILL.JETPACK
  const slot = pig.carrying.find((one) => one.skill === SKILL.JETPACK)
  if (slot === undefined) throw new Error('the commando carries no jetpack')
  slot.amount = jetpacks
  const rigged = rig(pigs)
  rigged.jetpack.begin(pig, AIM_45)
  while (!(rigged.jetpack.bailable() && pig.position.y < -2000)) rigged.frame()
  expect(rigged.jetpack.bail()).toBe(true)
  return { ...rigged, pig }
}

test('let-go R2 the pad drifts the pilot 8 a frame, relative to its facing', { tag: '@nodata' }, () => {
  const { jetpack, frame, pig } = bailedOut(1)
  // exe: 0x49486C, 0x494945 — the arm wants no shot in hand and the canopy up.
  expect(jetpack.steerable()).toBe(true)
  const from = { ...pig.position }
  const heading = pig.heading
  // Each move lands on a whole number (0x4AE390 before each add).
  const x0 = Math.trunc(from.x)
  const z0 = Math.trunc(from.z)
  // exe: 0x494952..0x49499D — UP alone: 8 along the pig's own yaw, which is
  // +z for a heading of 0 — the exe's yaw 0x400, whose table entry is a hair
  // under 1, so 7 (unit/canopySteer.spec.ts).
  jetpack.steer({ walk: 1, turn: 0, walkKeys: true, stick: [0, 0, 0, 0] })
  frame()
  expect([pig.position.x, pig.position.z]).toEqual([x0, z0 + 7])
  // exe: 0x494B09..0x494B64 — LEFT alone: 8 along yaw + 0x400, the pig's left.
  jetpack.steer({ walk: 0, turn: -1, walkKeys: true, stick: [0, 0, 0, 0] })
  frame()
  expect([pig.position.x, pig.position.z]).toEqual([x0 - 7, z0 + 7])
  // Nothing here turns it, and the canopy still comes down at its own pace.
  expect(pig.heading).toBe(heading)
  expect(pig.position.y).toBeGreaterThan(from.y)
  // Hands off: it hangs straight.
  jetpack.steer({ walk: 0, turn: 0, walkKeys: false, stick: [0, 0, 0, 0] })
  frame()
  expect([pig.position.x, pig.position.z]).toEqual([x0 - 7, z0 + 7])
  while (jetpack.live()) frame()
  expect(jetpack.steerable()).toBe(false)
})

test('let-go R3 the canopy takes the back, a dry landing leaves it bare, and drawing 50 puts the pack on', { tag: '@nodata' }, () => {
  const { jetpack, frame, pig } = bailedOut(2)
  // exe: 0x4716C0 — `[pig+0x5C]` = 0x18, the canopy, in the pack's place.
  expect(jetpack.worn(pig)).toBe(false)
  expect(jetpack.state().bare).toEqual([pig.id])
  while (jetpack.live()) frame()
  // exe: 0x4717D0 → 0x471835 — `[pig+0x5C]` = 0 on dry ground, rounds or not.
  expect(jetpack.worn(pig)).toBe(false)
  // exe: 0x493BB0(1) → `Pig::ReadyWeapon(1)`, event 45 (0x474674).
  jetpack.drawn(pig)
  expect(jetpack.worn(pig)).toBe(true)
  expect(jetpack.state().bare).toEqual([])
})
