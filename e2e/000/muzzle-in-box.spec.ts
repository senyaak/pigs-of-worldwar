// PHASE 000 (continued) — A GUN FIRED AT A PIG THAT TOUCHES THE SHOOTER, through the real
// attack and off the real posed hand (e2e/bench.ts), on the proving ground (#1583).
//
// exe: weapons/fire/muzzle-in-box.md — a round is born beside the hand, at the weapon
// row's (x, y, 0) (0x47A0BF, 0x47A0DC), and nothing tests that spot: only the PISTOL's is
// far enough forward, 154 from the shooter's middle, to be inside a touching pig (80 to
// 240) and out of it a frame later. The aims and every gun are unit/muzzleInBox.spec.ts's.
//
// Run with `npm run e2e:locked -- e2e/000/muzzle-in-box.spec.ts`: it needs the installed
// game and no window.

import { expect, test } from '@playwright/test'

import { OFF_THE_LINE_Z, benchInstalled, inHand, openBench, pressFire, standAt, stepUntil } from '../bench'
import { GAME_DIR } from '../launch'

/** Two pigs' halves: the boxes touch with the middles this far apart. */
const TOUCHING = 160

test.beforeEach(() => {
  test.skip(!benchInstalled(), `no game install at ${GAME_DIR}`)
})

const CASES = [
  { name: '6 PISTOL', skill: 6, gap: 0, hits: false },
  // The line is at about 74: missed up to 72, met from 80 on.
  { name: '6 PISTOL', skill: 6, gap: 60, hits: false },
  { name: '6 PISTOL', skill: 6, gap: 90, hits: true },
  { name: '7 RIFLE', skill: 7, gap: 0, hits: true },
  { name: '11 SNIPER RIFLE', skill: 11, gap: 0, hits: true },
  { name: '12 SHOTGUN', skill: 12, gap: 0, hits: true },
  { name: '14 FLAME THROWER', skill: 14, gap: 0, hits: true },
  { name: '15 ROCKET', skill: 15, gap: 0, hits: true }
] as const

for (const { name, skill, gap, hits } of CASES) {
  test(`#1583 R1 WHEN ${name} is fired level at a pig ${gap} from the shooter THEN it ${hits ? 'hits' : 'misses'}`, async () => {
    const bench = await openBench()
    const { engine, heard, pig, dummies } = bench
    const [target, ...others] = dummies
    for (const other of others) standAt(bench, other, other.position.x, OFF_THE_LINE_Z)
    const off = TOUCHING + gap
    standAt(bench, target, pig.position.x + Math.sin(pig.heading) * off, pig.position.z + Math.cos(pig.heading) * off)
    inHand(bench, skill)
    pressFire(bench)
    stepUntil(
      bench,
      () => heard.some((event) => event.kind === 'fired') && !engine.shots.busy(),
      `${name} goes off and its round comes down`
    )
    const hurt = heard.some((event) => event.kind === 'damaged' && event.pig === target.id)
    expect(hurt).toBe(hits)
  })
}
