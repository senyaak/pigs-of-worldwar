// PHASE 002 (domain) — WHEN a pig standing about picks its next clip: the
// standing state's arms round 0x46F332..0x46F4C7 (`anim/idle.md` in the disasm
// repo), over the clip state of lib/game/anim.ts. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { dressBystanders } from '../src/lib/game/battle/dress'
import type { BattleCore } from '../src/lib/game/battle/core'
import { NO_BODY } from '../src/lib/game/body'
import { createCowerBox } from '../src/lib/game/cowerBox'
import { createFlinch } from '../src/lib/game/flinch'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { FROM_SCRATCH_MASK, IDLE_CLIPS, standAbout } from '../src/lib/game/idleCycle'
import type { IdleFacts, Roll } from '../src/lib/game/idlePick'
import { ANIM } from '../src/lib/game/locomotion'
import { terrain } from './fixture'

/** Every clip a second long: 25 frames at 25 a second. */
const CLIPS = Array.from({ length: 83 }, () => ({ frameCount: 25 }))

const pigAt = (id: number): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 50,
    exertion: 0,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    hidden: false,
    gone: false,
    drop: null
  }) as unknown as Pig

const plain: IdleFacts = {
  hidden: false,
  thinking: false,
  aiming: false,
  flinching: false,
  boxed: false,
  inHand: false,
  afflicted: false,
  wounded: false,
  hero: false,
  cold: false
}

/** A roll that always answers the same. */
const always =
  (value: number): Roll =>
  () =>
    value

test('the clips the standing state counts as idle ones', { tag: '@nodata' }, () => {
  // exe: anim/idle.md, 0x471FC0 — 0x1B..0x21, 0x4B, 0x4C, 0x38, 6, 5, 0x29..0x35,
  // 0x36, 0x37, 0x22..0x26 and 0x50 answer 1; everything else 0.
  const expected = [5, 6, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38]
  for (let clip = 0x29; clip <= 0x37; clip++) expected.push(clip)
  expected.push(56, 75, 76, 80)
  expect([...IDLE_CLIPS].sort((a, b) => a - b)).toEqual([...new Set(expected)].sort((a, b) => a - b))
  expect(IDLE_CLIPS.has(ANIM.RUN)).toBe(false)
  expect(IDLE_CLIPS.has(ANIM.LAND)).toBe(false)
})

test('R1: an idle clip plays one pass, and the pick comes when it ends', { tag: '@nodata' }, () => {
  const pig = pigAt(1)
  const anim = createAnim(CLIPS)
  // 0x4000 % 45 is 4: the byte map's arm 3, clip 27; then 0x2000 % 45 is 2, arm
  // 0, and the coin (0x2000 & 1) even: clip 28.
  let next = 0x4000
  const world = { anim, clips: CLIPS, roll: () => next, sneezed: () => {} }
  anim.setClip(pig, 28)
  const started = anim.wornBy(pig).revision
  anim.update(0.5)
  standAbout(world, pig, plain)
  // exe: anim/idle.md, 0x46F475..0x46F4C3 — the cursor runs, and only a spent
  // count reaches the picker.
  expect(anim.wornBy(pig)).toMatchObject({ index: 28, revision: started })
  anim.update(0.5)
  standAbout(world, pig, plain)
  // exe: 0x46F4C7 — the pass is through: the picker gives 27.
  expect(anim.wornBy(pig).index).toBe(27)
  expect(anim.wornBy(pig).elapsed).toBe(0)
  // exe: 0x4722E3..0x4722F2 — the same clip again starts it over (the count
  // bumped, 0x4735C0 the clip start), where `setClip` would have let it run on.
  const again = anim.wornBy(pig).revision
  anim.update(1)
  standAbout(world, pig, plain)
  expect(anim.wornBy(pig)).toMatchObject({ index: 27, elapsed: 0 })
  expect(anim.wornBy(pig).revision).toBeGreaterThan(again)
  next = 0x2000
  anim.update(1)
  standAbout(world, pig, plain)
  expect(anim.wornBy(pig).index).toBe(28)
})

test('R1: off any other clip, the cursor stands and one frame in eight picks', { tag: '@nodata' }, () => {
  const pig = pigAt(1)
  const anim = createAnim(CLIPS)
  anim.setClip(pig, ANIM.RUN)
  // exe: anim/idle.md, 0x46F37B — `test al, 0x31; jne`: a roll with any of the
  // three bits up picks nothing, and the run is not advanced (no 0x473350 on
  // that path).
  expect(FROM_SCRATCH_MASK).toBe(0x31)
  let picks = 0
  for (let roll = 0; roll < 64; roll++) {
    const fresh = pigAt(2)
    anim.setClip(fresh, ANIM.RUN)
    standAbout({ anim, clips: CLIPS, roll: always(roll), sneezed: () => {} }, fresh, plain)
    if (anim.wornBy(fresh).index !== ANIM.RUN) picks++
  }
  expect(picks, 'one roll in eight').toBe(8)
  standAbout({ anim, clips: CLIPS, roll: always(1), sneezed: () => {} }, pig, plain)
  anim.update(0.3)
  expect(anim.wornBy(pig)).toMatchObject({ index: ANIM.RUN, elapsed: 0 })
  // A roll of 0 picks: 0 % 45 is arm 0, and the coin 0 even, clip 28.
  standAbout({ anim, clips: CLIPS, roll: always(0), sneezed: () => {} }, pig, plain)
  expect(anim.wornBy(pig).index).toBe(28)
})

test('the bush sneezes on a pick', { tag: '@nodata' }, () => {
  const pig = pigAt(1)
  const anim = createAnim(CLIPS)
  const sneezed: Pig[] = []
  anim.setClip(pig, 27)
  anim.update(1)
  // exe: anim/idle.md, 0x472062 — `rand & 0x1F` zero.
  standAbout({ anim, clips: CLIPS, roll: always(0x40), sneezed: (one) => sneezed.push(one) }, pig, {
    ...plain,
    hidden: true
  })
  expect(sneezed).toEqual([pig])
  expect(anim.wornBy(pig).index).toBe(27)
})

test('R2: a poisoned bystander with empty hands looks gormless or sneezes', { tag: '@nodata' }, () => {
  const acting = pigAt(1)
  const sick = pigAt(2)
  const anim = createAnim(CLIPS)
  const heard: BattleEvent[] = []
  let roll = 0.5
  const core = {
    query: terrain(() => 0),
    anim,
    clips: CLIPS,
    tumbles: { has: () => false },
    walkHome: { walking: () => false },
    madRun: { running: () => false },
    everyone: () => [acting, sick],
    random: () => roll,
    afflicted: (pig: Pig) => pig === sick,
    flinch: createFlinch({ pigs: () => [acting, sick], afflicted: (pig: Pig) => pig === sick }),
    cowerBox: createCowerBox(),
    // No burst under way.
    shots: { inBurst: () => false },
    indoors: { inside: () => null, holdsBody: () => false },
    idleCold: false,
    computerTurn: () => false,
    state: { holding: 19 },
    emit: (event: BattleEvent) => heard.push(event)
  } as unknown as BattleCore
  anim.setClip(sick, ANIM.IDLE)
  anim.update(1)
  // exe: anim/idle.md, 0x4721D9 — 0x4000 & 0xF is 0: clip 0x25, SNEEZE. The
  // grenade in the ACTING pig's hand is not the bystander's: its hands are empty.
  dressBystanders(core, acting)
  expect(anim.wornBy(sick).index).toBe(37)
  anim.update(1)
  // …and (0x4003 / 0x8000) & 0xF is 3: clip 0x20, LOOKING GORMLESS.
  roll = 0x4003 / 0x8000
  dressBystanders(core, acting)
  expect(anim.wornBy(sick).index).toBe(32)
  expect(heard).toEqual([])
})

test('R3: in the box round a projectile an idle clip gives way to the cower at once', { tag: '@nodata' }, () => {
  const pig = pigAt(1)
  const anim = createAnim(CLIPS)
  const world = { anim, clips: CLIPS, roll: always(0x4000), sneezed: () => {} }
  anim.setClip(pig, 27)
  anim.update(0.2)
  // exe: anim/standing-arm.md, 0x46F457..0x46F46B — an idle clip worn,
  // `[pig+0x180]` 1 and the clip not 33: the picker at once, mid-pass, and it
  // gives 0x21 (anim/idle.md, 0x4721B7).
  standAbout(world, pig, { ...plain, boxed: true })
  expect(anim.wornBy(pig)).toMatchObject({ index: 33, elapsed: 0 })
  // …and the cower itself plays its pass out (0x46F475..0x46F4C7): not re-picked
  // mid-pass while the box stays up.
  const started = anim.wornBy(pig).revision
  anim.update(0.5)
  standAbout(world, pig, { ...plain, boxed: true })
  expect(anim.wornBy(pig)).toMatchObject({ index: 33, revision: started })
  // The box gone (a projectile went off), the pass ends into the ordinary pick:
  // 0x4000 % 45 is 4, arm 3, clip 27 (0x47222D).
  anim.update(0.5)
  standAbout(world, pig, plain)
  expect(anim.wornBy(pig).index).toBe(27)
})
