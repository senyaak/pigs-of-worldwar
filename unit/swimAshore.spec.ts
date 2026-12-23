// PHASE 002 (domain) — A PIG THROWN INTO THE WATER MAKES FOR THE SHORE BY ITSELF,
// WHOEVER'S TURN IT IS (#1357): after six frames in it, in every mode; the acting
// pig at its turn's end only; a mad pig never. A whole headless engine on flat
// fixture ground; no installation.
//
// `[exe]`, the disasm repo's `water/notes.md` § Out of the water: the pig's own
// ground update counts its frames in the water (0x470006), raises the flag the
// waits hold on for each of them (0x47000D), and past five of them (0x47004A), the
// madness timer at nought (0x470053), calls `Pig::MakeForShore` (0x472DD0) — for the
// acting pig in mode 13 alone (0x47005C..0x470075). The way ashore is the walk home's
// (`terrain/boundary.md`, state 2). The walk's own rules are unit/walkHome.spec.ts's,
// the pig with no shore in reach is unit/noShore.spec.ts's.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import { ANIM, createLocomotion, inWater } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { SHORE, drawn, mount, scene, swimming } from './waterScene'
import type { Scene } from './waterScene'

/** On dry ground, well away from the water. */
const INLAND = SHORE + 3000

const enemyOf = ({ game }: Scene): Pig => game.players[1].pigs[0]

const wet = ({ engine }: Scene, pig: Pig): boolean =>
  inWater(engine.query, pig.position.x, pig.position.z, pig.position.y)

const clipOf = ({ engine }: Scene, pig: Pig): number | null => {
  const shot = engine.snapshot().pigs.find((one) => one.id === pig.id)
  if (shot === undefined) throw new Error('the pig is not in the picture')
  return shot.clip
}

/** `pig` stood on the shore and thrown off it, as a blast throws, and stepped until
 * it is down in the water. It faces the shore, so its first steps are the swim's. */
const throwIn = (one: Scene, pig: Pig, z = 1200): void => {
  pig.position = { x: SHORE + 60, y: 0, z }
  pig.heading = Math.PI / 2
  one.engine.battle.fling(pig, { vx: -900, vy: -900, vz: 0 })
  one.step(2)
  one.until(() => !one.engine.battle.aloft(pig), 'it is down')
  expect(wet(one, pig), 'in the water').toBe(true)
}

const runOut = ({ game }: Scene): void => {
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
}

test('R1 WHEN another pig has been in the water six frames THEN it swims ashore, and the turn goes on', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  const { engine, game, pig } = one
  const other = enemyOf(one)
  throwIn(one, other)
  const from = other.position.x
  const left = game.timeLeft
  let steps = 0
  let set = 0
  one.until(() => {
    steps++
    // The acting pig drives all the while.
    expect(engine.battle.situation().locked, 'the player drives').toBe(false)
    if (set === 0 && other.position.x !== from) set = steps
    if (wet(one, other)) expect(clipOf(one, other)).toBe(ANIM.SWIM)
    return !wet(one, other)
  }, 'it is ashore')
  // exe: 0x47004A — more than five frames in the water, and then the frame that finds
  // it faces the shore already (0x46DEBB).
  const frames = (set * STEP_SECONDS) / FRAME_SECONDS
  expect(frames).toBeGreaterThan(5)
  expect(frames).toBeLessThan(8)
  // exe: terrain/boundary.md, 0x46DFBC — out on the first dry step.
  expect(other.position.x).toBeGreaterThanOrEqual(SHORE)
  expect(other.position.x).toBeLessThan(SHORE + 40)
  expect(isDead(other)).toBe(false)
  one.step(2)
  expect(clipOf(one, other), 'it stands').not.toBe(ANIM.SWIM)
  expect(game.currentPig).toBe(pig)
  expect(game.handovers).toBe(0)
  expect(game.timeLeft, 'the clock ran on').toBeLessThan(left)
})

test('R1 …the acting pig’s mate, a class the water spares, and another beside it', { tag: '@nodata' }, () => {
  const one = scene(INLAND, { mates: 1 })
  const mate = one.game.players[0].pigs[1]
  // exe: 0x470087 — the class is asked after the search (0x472DD0's call at 0x470079).
  mate.pigClass = 4
  const other = enemyOf(one)
  throwIn(one, mate, -1200)
  throwIn(one, other, 1200)
  one.until(() => !wet(one, mate) && !wet(one, other), 'both are ashore')
  expect(one.game.handovers).toBe(0)
  expect(isDead(mate) || isDead(other)).toBe(false)
})

test('R1 …and a pig in a mount that stands on the water stays where it is', { tag: '@nodata' }, () => {
  const one = scene(INLAND, { objects: [mount('SHELTER')] })
  const { engine } = one
  const other = enemyOf(one)
  other.position = { x: 700, y: 0, z: 0 }
  engine.indoors.seat(other, engine.indoors.all()[0], createLocomotion(engine.query, 700, 0, 0))
  one.step(2)
  const at = { ...other.position }
  one.step(Math.round(2 / STEP_SECONDS))
  // exe: objects/inside-update.md, 0x46D74F..0x46D761 — no ground update, no water.
  expect(other.position).toEqual(at)
  expect(engine.indoors.inside(other)).not.toBeNull()
})

test('R2 WHEN the wait after a blow is open THEN it holds until that pig is ashore', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  const { engine } = one
  one.take(SKILL.BAZOOKA)
  drawn(one)
  one.press()
  engine.battle.setFiring(false, false)
  one.until(() => engine.battle.view().aftermath !== null, 'the beat after the blow')
  const other = enemyOf(one)
  throwIn(one, other)
  one.until(() => {
    // exe: 0x47000D → 0x495288 — the flag is up for every frame in the water.
    if (wet(one, other)) {
      expect(engine.battle.view().aftermath, 'the wait stands').not.toBeNull()
      expect(engine.battle.view().walkAway, 'and is the blow’s').toBeNull()
    }
    return !wet(one, other)
  }, 'it is ashore')
})

test('R3 WHEN the pig in the water is mad THEN it stays in, and goes once the madness is over', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  const other = enemyOf(one)
  throwIn(one, other)
  // Not released: it twitches where it is (0x46D46B).
  one.engine.madness.afflict(other)
  const from = { x: other.position.x, z: other.position.z }
  one.step(Math.round((20 * FRAME_SECONDS) / STEP_SECONDS))
  // exe: 0x470053.
  expect({ x: other.position.x, z: other.position.z }).toEqual(from)
  one.engine.madness.settle()
  one.until(() => !wet(one, other), 'it is ashore')
  expect(isDead(other)).toBe(false)
})

test('R3 …at the turn’s end too, whose wait holds for it', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  const { engine, game } = one
  const other = enemyOf(one)
  throwIn(one, other)
  engine.madness.afflict(other)
  runOut(one)
  one.until(() => engine.battle.view().walkAway !== null, 'the turn is ending')
  const from = { x: other.position.x, z: other.position.z }
  one.step(Math.round((40 * FRAME_SECONDS) / STEP_SECONDS))
  // exe: 0x470053 asks no mode; 0x47000D, 0x46D207 hold the wait.
  expect({ x: other.position.x, z: other.position.z }).toEqual(from)
  expect(engine.battle.view().walkAway).not.toBeNull()
  expect(game.handovers).toBe(0)
})

test('UNCHANGED: the acting pig stays in the water through its turn, and is sent at its end', { tag: '@nodata' }, () => {
  const one = scene(SHORE - 400)
  const { engine, game, pig } = one
  one.step(Math.round((40 * FRAME_SECONDS) / STEP_SECONDS))
  // exe: 0x47005C..0x470075 — for the acting pig in mode 13 alone.
  expect(pig.position.x).toBe(SHORE - 400)
  expect(swimming(one)).toBe(true)
  runOut(one)
  one.until(() => !wet(one, pig), 'it is ashore')
  expect(engine.battle.view().walkAway, 'by the wait at the turn’s end').not.toBeNull()
  expect(game.handovers).toBe(0)
  one.until(() => game.currentPig !== pig, 'the turn passes')
})

test('WHEN the turn ends under a pig on its way ashore THEN it is handed on once that pig is out', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  const { game, pig } = one
  const other = enemyOf(one)
  throwIn(one, other)
  one.step(Math.round((10 * FRAME_SECONDS) / STEP_SECONDS))
  runOut(one)
  one.until(() => {
    if (wet(one, other)) expect(game.currentPig, 'the turn is held').toBe(pig)
    return game.currentPig !== pig
  }, 'the turn passes')
  expect(wet(one, other)).toBe(false)
  expect(isDead(other)).toBe(false)
})

test('WHEN it swims into another pig THEN that one is thrown and loses a point, and it swims on', { tag: '@nodata' }, () => {
  const one = scene(INLAND, { mates: 1 })
  const { engine, game } = one
  const other = enemyOf(one)
  const met = game.players[0].pigs[1]
  throwIn(one, other)
  one.until(() => engine.walkHome.walking(other), 'it has set off')
  // The mate at the water's edge on its way, in nobody's way to the tile's centre:
  // the search is over.
  met.position = { x: SHORE + 60, y: 0, z: other.position.z }
  const health = met.health
  one.until(() => engine.battle.aloft(met), 'it is thrown')
  // exe: the same state 2 (0x473302) as a pig walking home, 0x47751F, 0x47752F.
  expect(met.health).toBe(health - 1)
  expect(engine.battle.aloft(other)).toBe(false)
  one.until(() => !wet(one, other), 'it is ashore')
})

test('WHEN a blow lands on it in the water THEN it swims where it is, and sets off again', { tag: '@nodata' }, () => {
  const one = scene(INLAND)
  const other = enemyOf(one)
  throwIn(one, other)
  one.step(Math.round((15 * FRAME_SECONDS) / STEP_SECONDS))
  expect(one.engine.walkHome.walking(other)).toBe(true)
  // exe: terrain/boundary.md, 0x467C47..0x467C50 — a hit of cause 0 drops state 2.
  one.engine.walkHome.struck(other.id)
  expect(one.engine.walkHome.walking(other)).toBe(false)
  expect(clipOf(one, other), 'no stand on the water').toBe(ANIM.SWIM)
  one.until(() => !wet(one, other), 'it is ashore')
})
