// PHASE 002 (domain) — A HIT DURING THE FUSE OF A SKILL THAT KEEPS ITS OWN
// CALLS IT OFF: a swing and 51..56, each pressed in a whole headless engine.
//
// `Pig::Fire` raises the pending shot and its ten-frame fuse for every skill
// pressed through it (0x469374, 0x46937B; `weapons/fire/
// pig-fire-does-not-fire.md`), `Pig::TakeDamage` clears it on every call with
// an amount that is not exactly 0 (0x467BE8, 0x467B7F;
// `damage/hit-cancels-attack.md`), and the pig's update calls `Pig::Attack`
// only while it is up (0x46DBC3). `Pig::Attack` is what puts the clip on
// (0x46971A) and spends the round (0x46975E), so neither happens. A shot, a
// throw and a laid charge, whose fuse is the attack's, are
// unit/hitCancelsShot.spec.ts.

import { expect, test } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import { hurtPig, maxHealthFor } from '../src/lib/game/health'
import { amountOf } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { FUSE_STEPS, HELD, skillScene as scene } from './skillScene'

/** 4 SWORD, one of the five blades of `Pig::Fire`'s arm 0x469415, and not one
 * the kit already has without limit. */
const SWORD = 4
/** The skills that count a fuse of their own (lib/game/strikes.ts,
 * lib/game/healing.ts, lib/game/gesture.ts). */
const SKILLS = [
  { name: 'a swing', skill: SWORD },
  { name: '51 SUICIDE', skill: SKILL.SUICIDE },
  { name: '52 HEALING HANDS', skill: SKILL.HEALING_HANDS },
  { name: '53 MEDIC', skill: SKILL.MEDIC },
  { name: '54 PICK POCKET', skill: SKILL.PICK_POCKET },
  { name: '55 HIDE', skill: SKILL.HIDE },
  { name: '56 SHOCKWAVE', skill: SKILL.SHOCKWAVE }
]

/** A time well past the fuse and the longest clip, 52's 74 frames. */
const WELL_PAST = FUSE_STEPS + Math.round(4 / STEP_SECONDS)

for (const { name, skill } of SKILLS) {
  test(`R1 ${name} goes off when nothing hurts the pig`, { tag: '@nodata' }, () => {
    const one = scene(skill)
    one.use()
    // exe: 0x467AA4 — the pending shot refuses the pig's next press.
    expect(one.engine.battle.view().mayAct).toBe(false)
    one.step(FUSE_STEPS / 2)
    expect(one.clips()).toBe(0)
    one.step(WELL_PAST)
    // exe: 0x46DBE2 → 0x46971A — the fuse out, the attack clip goes on.
    expect(one.clips()).toBe(1)
    expect(one.deeds()).not.toEqual([])
  })

  test(`R1 WHEN the pig is hurt for 1 point in the fuse of ${name} THEN it does not happen, and nothing is spent`, { tag: '@nodata' }, () => {
    const one = scene(skill)
    one.use()
    one.step(FUSE_STEPS / 2)
    hurtPig(one.pig, 1, false, one.engine.battle.announce)
    // exe: damage/hit-cancels-attack.md, 0x467BE8 — the pending shot cleared
    // at the hurt, and nothing of it refuses the pig any more (0x467AA4).
    expect(one.engine.battle.view().mayAct).toBe(true)
    one.step(WELL_PAST)
    // exe: speech/line-handle.md, 0x46DBC3 — no `Pig::Attack` without it: no
    // clip (0x46971A), no act, and the round stays (0x46975E).
    expect(one.clips()).toBe(0)
    expect(one.deeds()).toEqual([])
    expect(amountOf(one.pig.carrying, skill)).toBe(HELD)
  })

  test(`R1 WHEN the pig is hurt for exactly 0 in the fuse of ${name} THEN it goes on`, { tag: '@nodata' }, () => {
    const one = scene(skill)
    one.use()
    one.step(FUSE_STEPS / 2)
    hurtPig(one.pig, 0, false, one.engine.battle.announce)
    // exe: damage/hit-cancels-attack.md, 0x467B7F — 0 jumps past the arm.
    expect(one.engine.battle.view().mayAct).toBe(false)
    one.step(WELL_PAST)
    expect(one.clips()).toBe(1)
    expect(one.deeds()).not.toEqual([])
  })

  test(`R1 an amount below 0 calls ${name} off too`, { tag: '@nodata' }, () => {
    const one = scene(skill)
    one.pig.health = maxHealthFor(one.pig.record) - 10
    one.use()
    one.step(FUSE_STEPS / 2)
    hurtPig(one.pig, -1, false, one.engine.battle.announce)
    one.step(WELL_PAST)
    // exe: 0x467B7F..0x467B81 — the amount is compared with 0 for equality.
    expect(one.clips()).toBe(0)
    expect(one.deeds()).toEqual([])
  })

  test(`R1 a hit on another pig leaves ${name} alone`, { tag: '@nodata' }, () => {
    const one = scene(skill)
    one.use()
    one.step(FUSE_STEPS / 2)
    hurtPig(one.other, 5, false, one.engine.battle.announce)
    one.step(WELL_PAST)
    // exe: 0x467BE8 clears the HURT pig's own pending shot, nobody else's.
    expect(one.clips()).toBe(1)
  })

  test(`R1 WHEN a blow lands in the fuse of ${name} THEN the turn is over, and its end sets nothing off`, { tag: '@nodata' }, () => {
    const one = scene(skill)
    one.use()
    one.step(FUSE_STEPS / 2)
    one.blow(one.pig, 1)
    // exe: 0x467C56..0x467C6B — a blow on the acting pig is `Game::EndTurn`,
    // whatever it had pressed, 52 included, which keeps the turn when it lands.
    one.until(() => one.game.currentPig === one.other, 'the next turn')
    expect(one.clips()).toBe(0)
    expect(one.deeds()).toEqual([])
    expect(amountOf(one.pig.carrying, skill)).toBe(HELD)
  })

  test(`R1 a hit up to the step ${name} starts in calls it off, one after it finds the round spent`, { tag: '@nodata' }, () => {
    const timed = scene(skill)
    timed.use()
    let steps = 0
    timed.until(() => {
      if (timed.clips() > 0) return true
      steps++
      return false
    }, 'the clip goes on')

    const before = scene(skill)
    before.use()
    before.step(steps - 1)
    expect(before.clips()).toBe(0)
    hurtPig(before.pig, 1, false, before.engine.battle.announce)
    before.step(WELL_PAST)
    // exe: 0x46DBB1..0x46DBE2 — the fuse's last frame counts it down and calls
    // `Pig::Attack` in the same update, which a hit before it has forestalled.
    expect(before.clips()).toBe(0)
    expect(amountOf(before.pig.carrying, skill)).toBe(HELD)

    const after = scene(skill)
    after.use()
    after.step(steps)
    hurtPig(after.pig, 1, false, after.engine.battle.announce)
    // exe: 0x46971A, 0x469751..0x4697A3 — the clip is on and the round spent;
    // 52's spend is its own arm's, at event 65 (0x47BD70).
    expect(after.clips()).toBe(1)
    expect(amountOf(after.pig.carrying, skill)).toBe(skill === SKILL.HEALING_HANDS ? HELD : HELD - 1)
  })
}
