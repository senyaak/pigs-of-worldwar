// PHASE 000 (continued) — THE SCORCH BENCH: a skill used on the proving ground through
// the real attack (e2e/bench.ts), and what its end leaves on the ground.
//
// exe: effects/blast-scorch.md (disasm repo) § Where Detonate makes one and § Kind by
// kind — whatever is a projectile leaves a square of 20 across for each of its row's
// points where it ends, held to 64..3584; a bullet leaves none.
// The arithmetic is unit/scorch.spec.ts's; here is that each way of using a weapon
// comes to it.
//
// Run with `npm run e2e:locked -- e2e/000/proving-bench-scorches.spec.ts`: it needs
// the installed game and no window.

import { expect, test } from '@playwright/test'

import { OFF_THE_LINE_Z, benchInstalled, inHand, openBench, standAt, stepUntil } from '../bench'
import type { Bench } from '../bench'
import { GAME_DIR } from '../launch'
import type { Pig } from '../../src/lib/game/game'

/** A skill, as a pig holds it. */
type Skill = NonNullable<Pig['holding']>

const ROCKET = 15

/** Every scorch's side, the oldest first. */
const sides = ({ engine }: Bench): number[] =>
  engine.snapshot().groundMarks.flatMap((mark) => (mark.image === 'pcfx013' ? [2 * mark.laid.r] : []))

/** Use the skill, a gauge held to a half, and step until nothing it made is left. The
 * dummies are out of its way, but for one that flies level to the map's edge. */
async function use(skill: Skill): Promise<Bench> {
  const bench = await openBench()
  const { engine, heard, dummies } = bench
  if (skill !== ROCKET) for (const dummy of dummies) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
  inHand(bench, skill)
  engine.battle.setFiring(true, true)
  const busy = (): boolean => engine.shots.busy() || engine.grenades.live() > 0
  const began = (): boolean => heard.some((event) => event.kind === 'fired') || busy()
  stepUntil(bench, began, `skill ${skill} is used`, () => engine.battle.setFiring((engine.battle.charging() ?? 1) < 0.5, false))
  engine.battle.setFiring(false, false)
  stepUntil(bench, () => !busy(), `skill ${skill} is over`)
  return bench
}

const WAYS: { name: string; skill: Skill; leaves: number[] }[] = [
  { name: '19 GRENADE, thrown', skill: 19, leaves: [600] },
  { name: '20 CLUSTER GRENADE, its own and its five bomblets\'', skill: 20, leaves: [600, 300, 300, 300, 300, 300] },
  { name: '26 POISON, which pops with no blast', skill: 26, leaves: [300] },
  { name: '33 MEDICINE BALL', skill: 33, leaves: [800] },
  { name: '29 BAZOOKA, fired', skill: 29, leaves: [800] },
  { name: '15 ROCKET, a gun\'s round that bursts', skill: ROCKET, leaves: [1000] },
  { name: '37 TNT, laid', skill: 37, leaves: [1000] },
  { name: '6 PISTOL, a bullet', skill: 6, leaves: [] },
  { name: '12 SHOTGUN, ten of them', skill: 12, leaves: [] },
  { name: '18 TRANQUILLISER', skill: 18, leaves: [] }
]

test.beforeEach(() => {
  test.skip(!benchInstalled(), `no game at ${GAME_DIR}`)
})

for (const { name, skill, leaves } of WAYS) {
  test(`${name}, leaves ${leaves.length === 0 ? 'no scorch' : leaves.join(', ')}`, async () => {
    const bench = await use(skill)
    // exe: effects/blast-scorch.md § Kind by kind, 0x4358E5..0x435A4E.
    expect(sides(bench)).toEqual(leaves)
  })
}

test('14 FLAME THROWER leaves a small one at every flame that goes out near the ground', async () => {
  const bench = await use(14)
  const flames = bench.heard.filter((event) => event.kind === 'flameOut')
  expect(flames.length).toBeGreaterThan(5)
  // exe: § Kind by kind — six points of 20, with no blast at all.
  expect(sides(bench)).toEqual(flames.map(() => 120))
})
