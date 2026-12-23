// A HURT PIG SMOKES (#332) — the word `[pig+0x1B4]`: who raises it, how it falls,
// when it puffs and where, and when it is zeroed. Pure, no Electron.
//
// The reading is `effects/hurt-smoke.md` in the disasm repo, with the blast arm in
// `weapons/fire/blast-throw-not-in-onhit.md` and the round's case in
// `weapons/fire/hit-by-projectile.md`. What a puff looks like is
// unit/hurtPuff.spec.ts; that it is on the canvas is e2e/002/hurt-smoke.spec.ts.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { burst } from '../src/lib/game/blast'
import { createBullets } from '../src/lib/game/bullets'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { die } from '../src/lib/game/health'
import { ROUND_SMOKE, blastSmoke, createHurtSmoke, puffSpot } from '../src/lib/game/hurtSmoke'
import type { HurtSmoke } from '../src/lib/game/hurtSmoke'
import { ObstacleField } from '../src/lib/game/obstacles'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import type { Random } from '../src/lib/game/random'
import { seeded } from '../src/lib/game/random'
import { terrain } from './fixture'

/** One exe frame of the engine's clock (lib/game/ballistics.ts, 1/25). */
const EXE_FRAME = 1 / 25

const MACHINE_GUN = 9
const FLAME_THROWER = 14

/** A battle of `n` pigs a long way apart, every one standing at its own x. */
const pigsOf = (n: number): Pig[] => {
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: Array.from({ length: n }, (_, i) => `Pig${i}`) }],
    spawns: Array.from({ length: n }, (_, i) => ({ x: i * 10_000, z: 0, y: 0, body: NO_BODY }))
  })
  return game.players[0].pigs
}

/** A stream that hands these out in turn, then the last one for ever. */
const handing = (draws: number[]): Random => {
  let next = 0
  return () => draws[Math.min(next++, draws.length - 1)]
}

/** The smoke over `pigs` on `random`, and every puff it lets go. */
const smokeOver = (pigs: Pig[], random: Random): { smoke: HurtSmoke; puffs: Extract<BattleEvent, { kind: 'smoked' }>[] } => {
  const puffs: Extract<BattleEvent, { kind: 'smoked' }>[] = []
  const smoke = createHurtSmoke({ pigs: () => pigs, random, seatedAt: () => null }, (event) => {
    if (event.kind === 'smoked') puffs.push(event)
  })
  return { smoke, puffs }
}

/** What a grenade's blast at `at` announces it raised each pig's word to. */
const scorchedBy = (at: { x: number; y: number; z: number }, pigs: Pig[]): Map<number, number> => {
  const raised = new Map<number, number>()
  burst(
    at,
    // A grenade's own row: 3840, thirty points over 1024 (lib/game/grenade.ts).
    { damage: 30 * DAMAGE_UNIT, reach: blastReach(1024) },
    { pigs: () => pigs, targets: [], present: () => true, training: false },
    (event) => {
      if (event.kind === 'scorched') raised.set(event.pig, event.frames)
    }
  )
  return raised
}

test.describe('R1 a blasted pig smokes', () => {
  test('a blast raises the word to points·25/30, never lowering it', { tag: '@nodata' }, () => {
    // exe: weapons/fire/blast-throw-not-in-onhit.md, 0x477C90 — `[pig+0x1B4] =
    // max(that, 25 * points / 30)`; effects/hurt-smoke.md 0x477C6A..0x477C8A:
    // ×25, then ÷30 by the 0x88888889 magic, rounded toward zero.
    expect(blastSmoke(30)).toBe(25)
    expect(blastSmoke(60)).toBe(50)
    expect(blastSmoke(1)).toBe(0)
    expect(blastSmoke(7)).toBe(5)

    const [near] = pigsOf(1)
    // At the soles: inside the 512 core, the whole thirty points.
    expect(scorchedBy({ x: 0, y: 0, z: 0 }, [near]).get(near.id)).toBe(25)

    // exe: effects/hurt-smoke.md, 0x477C8C `jge` — a smaller hit never shortens
    // a longer smoke, and a bigger one lengthens it.
    const { smoke } = smokeOver([near], handing([0.5]))
    smoke.raise(near, 25)
    smoke.raise(near, 10)
    expect(smoke.left(near)).toBe(25)
    smoke.raise(near, 50)
    expect(smoke.left(near)).toBe(50)
  })

  test('a pig at the rim takes less and smokes for less', { tag: '@nodata' }, () => {
    const [far] = pigsOf(1)
    // 800 out of a 1024 reach: past the core, so the falloff's share.
    const raised = scorchedBy({ x: 800, y: 0, z: 0 }, [far]).get(far.id)
    expect(raised).toBeGreaterThan(0)
    expect(raised).toBeLessThan(25)
  })

  test('the word falls by one a frame, puff or none, and stops at nought', { tag: '@nodata' }, () => {
    const [pig] = pigsOf(1)
    // Every draw 0: the gate passes every frame (0x46CC19), so every frame takes
    // the puff path — and still the word falls by one.
    const { smoke, puffs } = smokeOver([pig], () => 0)
    smoke.raise(pig, 25)
    for (let frame = 0; frame < 10; frame++) smoke.update(EXE_FRAME)
    // exe: effects/hurt-smoke.md, 0x46CCFA — `[pig+0x1B4] -= 1` on both paths.
    expect(smoke.left(pig)).toBe(15)
    expect(puffs).toHaveLength(10)
    for (let frame = 0; frame < 30; frame++) smoke.update(EXE_FRAME)
    // exe: 0x46CC0C — nothing more once it is nought.
    expect(smoke.left(pig)).toBe(0)
    expect(puffs).toHaveLength(25)

    // The gate shut every frame: no puff at all, the same fall.
    const quiet = smokeOver([pig], () => 0.5)
    quiet.smoke.raise(pig, 25)
    for (let frame = 0; frame < 10; frame++) quiet.smoke.update(EXE_FRAME)
    expect(quiet.smoke.left(pig)).toBe(15)
    expect(quiet.puffs).toHaveLength(0)
  })

  test('one frame in sixteen puffs, at random', { tag: '@nodata' }, () => {
    // exe: effects/hurt-smoke.md, 0x46CC1E `test al, 0Fh` — a puff when the low
    // four bits of the draw are nought: a draw under 1/16 here.
    const [pig] = pigsOf(1)
    const gate = smokeOver([pig], handing([1 / 16 - 1e-9, 0.5, 0.5, 0.5]))
    gate.smoke.raise(pig, 1)
    gate.smoke.update(EXE_FRAME)
    expect(gate.puffs).toHaveLength(1)
    const shut = smokeOver([pig], handing([1 / 16]))
    shut.smoke.raise(pig, 1)
    shut.smoke.update(EXE_FRAME)
    expect(shut.puffs).toHaveLength(0)

    // Over a long smoke on the battle's stream, a sixteenth of the frames.
    const long = smokeOver([pig], seeded(7))
    const frames = 16_000
    long.smoke.raise(pig, frames)
    for (let frame = 0; frame < frames; frame++) long.smoke.update(EXE_FRAME)
    expect(long.puffs.length).toBeGreaterThan(frames / 16 - 120)
    expect(long.puffs.length).toBeLessThan(frames / 16 + 120)
  })

  test('the puff lands in the box about the body: ±64 across, −128..+127 up', { tag: '@nodata' }, () => {
    // exe: effects/hurt-smoke.md, 0x46CC63..0x46CC9E — x + (rand & 0x7F) − 0x40,
    // y + (rand & 0xFF) − 0x80 (+y up), z + (rand & 0x7F) − 0x40, each axis of the
    // body's point cut to a whole unit first (0x4AE390), rolled x, y, z.
    const body = { x: 1000.7, y: -200.4, z: -300.2 }
    const low = puffSpot(body, () => 0)
    expect(low).toEqual({ x: 1000 - 64, y: -200 + 128, z: -300 - 64 })
    const high = puffSpot(body, () => 1 - 1e-9)
    expect(high).toEqual({ x: 1000 + 63, y: -200 - 127, z: -300 + 63 })
    // Rolled in the exe's order: the first draw is x's, the second y's, the
    // third z's.
    const ordered = puffSpot({ x: 0, y: 0, z: 0 }, handing([0, 1 - 1e-9, 0.5]))
    expect(ordered).toEqual({ x: -64, y: -127, z: 0 })
  })

  test('the same seed lets the same puffs go', { tag: '@nodata' }, () => {
    const run = (): Extract<BattleEvent, { kind: 'smoked' }>[] => {
      const pigs = pigsOf(3)
      const { smoke, puffs } = smokeOver(pigs, seeded(0x5150))
      smoke.raise(pigs[0], 125)
      smoke.raise(pigs[1], 25)
      smoke.raise(pigs[2], 60)
      for (let step = 0; step < 600; step++) smoke.update(1 / 60)
      return puffs
    }
    const first = run()
    expect(first.length).toBeGreaterThan(0)
    expect(run()).toEqual(first)
  })
})

/** A pig at the origin and a victim a tile down +z; one press of `skill`, and
 * the frames every `scorched` the rounds announced. */
const roundsInto = (skill: number): number[] => {
  const [shooter, victim] = pigsOf(2)
  shooter.position = { x: 0, y: 0, z: 0 }
  victim.position = { x: 0, y: 0, z: 512 }
  victim.health = 500
  shooter.holding = skill
  const scorched: number[] = []
  const bullets = createBullets(
    {
      pigs: () => [shooter, victim],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5
    },
    (event) => {
      if (event.kind === 'scorched' && event.pig === victim.id) scorched.push(event.frames)
    }
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  for (let step = 0; step < 600 && bullets.busy(); step++) bullets.update(1 / 60)
  expect(bullets.busy()).toBe(false)
  return scorched
}

test.describe('R2 a flamed pig smokes', () => {
  test('every round of 14 that lands raises the word to 125', { tag: '@nodata' }, () => {
    // exe: weapons/fire/hit-by-projectile.md, 0x478773..0x478781 — kind 0x17 is
    // case 2 of the map 0x478B18, which raises `[pig+0x1B4]` to 125 ahead of the
    // hit counter, so the absorbed rounds 2..5 raise it too: all seventeen.
    const scorched = roundsInto(FLAME_THROWER)
    expect(ROUND_SMOKE).toBe(125)
    expect(scorched).toEqual(Array<number>(17).fill(125))
  })

  test('a machine gun round leaves no smoke', { tag: '@nodata' }, () => {
    // exe: weapons/fire/hit-by-projectile.md — kind 0x10 is case 0, 0x47878F,
    // `mov edi,5` and nothing else.
    expect(roundsInto(MACHINE_GUN)).toEqual([])
  })

  test('125 frames of smoke from one round', { tag: '@nodata' }, () => {
    const [pig] = pigsOf(1)
    const { smoke } = smokeOver([pig], () => 0.5)
    smoke.raise(pig, ROUND_SMOKE)
    for (let frame = 0; frame < 124; frame++) smoke.update(EXE_FRAME)
    expect(smoke.left(pig)).toBe(1)
    smoke.update(EXE_FRAME)
    expect(smoke.left(pig)).toBe(0)
  })
})

test.describe('R3 the removed stop smoking', () => {
  test('a pig taken off the map has nought, and puffs no more', { tag: '@nodata' }, () => {
    const [pig] = pigsOf(1)
    const { smoke, puffs } = smokeOver([pig], () => 0)
    smoke.raise(pig, 125)
    smoke.update(EXE_FRAME)
    expect(puffs).toHaveLength(1)
    // exe: damage/remains.md, 0x46823C — `[pig+0x1B4] = 0` where the death
    // dispatcher sets state 8 (0x468232); and the update skips a removed pig
    // (effects/hurt-smoke.md, 0x46CBF9..0x46CC05).
    pig.gone = true
    for (let frame = 0; frame < 20; frame++) smoke.update(EXE_FRAME)
    expect(smoke.left(pig)).toBe(0)
    expect(puffs).toHaveLength(1)
  })

  test('a dying pig smokes on until it is removed', { tag: '@nodata' }, () => {
    const [pig] = pigsOf(1)
    const { smoke, puffs } = smokeOver([pig], () => 0)
    smoke.raise(pig, 125)
    // exe: effects/hurt-smoke.md § The block — only state 8 skips it; states 6
    // and 7, dead and dying, still run it.
    die(pig)
    for (let frame = 0; frame < 5; frame++) smoke.update(EXE_FRAME)
    expect(puffs).toHaveLength(5)
    expect(smoke.left(pig)).toBe(120)
  })
})
