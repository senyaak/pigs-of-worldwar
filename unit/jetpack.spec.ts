// PHASE 002 (domain) — 50 JETPACK, its ride and its parachute. Pure.
//
// Read whole in `weapons/jetpack.md` (the disasm repo): the fire arm 0x47C70A,
// the pack's per-frame arm 0x436349, the destructor 0x434E48 and the hand-cut,
// kind 47's arm of 0x435B90. Every number asserted here says where it was
// read; the frame-by-frame ones are the exe's per-frame arithmetic, stepped
// once per `FRAME_SECONDS` (lib/game/jetpack.ts says why that clock).

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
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
  PACK_DAMAGE,
  PACK_FORCE,
  PilotPhase,
  RIDE_LIMIT,
  THROW_LIFT,
  THRUST,
  THRUST_FRAMES,
  createJetpack
} from '../src/lib/game/jetpack'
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
import { terrain } from './fixture'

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
const rig = (pigs: Pig[]) => {
  const events: BattleEvent[] = []
  const knocked: Pig[] = []
  const jetpack = createJetpack(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      mines: { tread: () => false },
      knock: (pig) => knocked.push(pig)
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
  // exe: 0x47C790..0x47C7C0 — the root bone, raised to ground + 0x100 (a
  // height, so halved into this world: lib/game/terrain.ts `fromExeY`). The
  // pig's hip is its feet here (a body with no art), so it is raised.
  expect(jetpack.state().pack?.y).toBe(-LAUNCH_CLEARANCE)
  expect(LAUNCH_CLEARANCE).toBe(128)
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
  expect(THROW_LIFT).toBe(90)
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
  // …and the pilot 90 over it is in its core: the whole twenty (2560 / 128).
  expect(pig.health).toBe(health - 20)
  // exe: turns/notes.md — skill 50's record marks it as ending the turn; the
  // destructor hands the turn on itself when the pilot is the acting pig
  // (0x434F81).
  expect(endsTurn(SKILL.JETPACK)).toBe(true)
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
  // exe: 0x4716C0 — `Pig::StartParachuting`: the canopy, clip 82.
  expect(events).toContainEqual({ kind: 'dropOpened', pig: pig.id })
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
  expect(events).toContainEqual({ kind: 'dropLanded', pig: pig.id })
  expect(jetpack.holds(pig)).toBe(false)
  // The pack burst on its own somewhere, and nobody was knocked off it.
  expect(events.filter((event) => event.kind === 'blasted')).toHaveLength(1)
  expect(knocked).toEqual([])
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
    grenades: { thrown: () => 0, live: () => 0 } as unknown as Lobs,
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
    mines: { lay: () => false },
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
