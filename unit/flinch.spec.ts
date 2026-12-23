// PHASE 002 (domain) — a pig the ACTING pig comes near flinches: the raiser
// 0x471D70 and the standing arm 0x46EE8C..0x46F232 (`anim/idle.md` § The
// flinch, `anim/standing-arm.md` § The flinch, in the disasm repo). Pure, no
// Electron.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import type { Anim } from '../src/lib/game/anim'
import { flinchOwnSide } from '../src/lib/game/battle/flinch'
import type { BattleCore } from '../src/lib/game/battle/core'
import { NO_BODY } from '../src/lib/game/body'
import { createFlinch, FACING, facingGap, FLINCH_REACH, FLINCH_TURN, MUTTER_CLIP } from '../src/lib/game/flinch'
import type { Flinch, FlinchStand } from '../src/lib/game/flinch'
import type { Pig } from '../src/lib/game/game'
import { pickNow } from '../src/lib/game/idleCycle'
import type { IdleFacts, Roll } from '../src/lib/game/idlePick'
import { ANIM } from '../src/lib/game/locomotion'
import { headingOfYaw, yawOfHeading } from '../src/lib/game/targeting'

/** Every clip a second long: 25 frames at 25 a second. */
const CLIPS = Array.from({ length: 83 }, () => ({ frameCount: 25 }))
const FRAME = 1 / 25

const pigAt = (id: number, x: number, z: number, yaw = 0): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 50,
    exertion: 0,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: headingOfYaw(yaw),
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

/** The standing arm's world over a real clip state and the real picker, every
 * roll answering `roll`, the mutters counted. */
const standWith = (anim: Anim, flinch: Flinch, roll: () => number, heard: Pig[], own = false): FlinchStand => {
  const cycle = { anim, clips: CLIPS, roll: roll as Roll, sneezed: () => {} }
  return {
    anim,
    clips: CLIPS,
    roll,
    pick: (pig) => pickNow(cycle, pig, { ...plain, flinching: flinch.flinching(pig) }),
    muttered: (pig) => heard.push(pig),
    ownSide: () => own
  }
}

test('R1: the raiser flags a pig within 0x400 of the acting pig on x and on z', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 1000, 1000)
  const inside = pigAt(2, 1000 + 0x3ff, 1000 - 0x3ff)
  const onX = pigAt(3, 1000 + 0x400, 1000)
  const onZ = pigAt(4, 1000, 1000 - 0x400)
  const high = pigAt(5, 1000, 1000)
  high.position.y = -5000
  const pigs = [acting, inside, onX, onZ, high]
  const flinch = createFlinch({ pigs: () => pigs, afflicted: () => false })
  flinch.raise(acting, true)
  // exe: anim/idle.md, 0x471E3C and 0x471E8B — `cmp eax, 0x400; jge` on |dx|
  // and on |dz|, each made a word first; y is never compared.
  expect(FLINCH_REACH).toBe(0x400)
  expect(pigs.map((pig) => flinch.flinching(pig))).toEqual([false, true, false, false, true])
})

test('R1: the raiser passes over a sick, hidden or gone pig, and clears all out of calm', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 0, 0)
  const sick = pigAt(2, 10, 0)
  const hidden = pigAt(3, 0, 10)
  hidden.hidden = true
  const gone = pigAt(4, 10, 10)
  gone.gone = true
  const plainOne = pigAt(5, -10, 0)
  const pigs = [acting, sick, hidden, gone, plainOne]
  const flinch = createFlinch({ pigs: () => pigs, afflicted: (pig) => pig === sick })
  flinch.raise(acting, true)
  // exe: 0x471DA1..0x471DCB — state 8, a status byte `[+0x3A4]` or `[+0x3B2]`
  // hidden go to the clear at 0x471EBB.
  expect(pigs.map((pig) => flinch.flinching(pig))).toEqual([false, false, false, false, true])
  // exe: 0x471DD7..0x471DDF — the game's mode 0xB or above clears every pig.
  flinch.raise(acting, false)
  expect(flinch.flinching(plainOne)).toBe(false)
})

test('R1: an enemy turns 0x20 a frame toward the acting pig, its clip held, then cowers', { tag: '@nodata' }, () => {
  // The acting pig due +x of the enemy: the bearing's yaw is 0 (0x44E8E0).
  const acting = pigAt(1, 600, 0)
  const enemy = pigAt(2, 0, 0, 0x400)
  const flinch = createFlinch({ pigs: () => [acting, enemy], afflicted: () => false })
  const anim = createAnim(CLIPS)
  const stand = standWith(anim, flinch, () => 0x4000, [])
  anim.setClip(enemy, 27)
  anim.update(0.5)
  const yaws: number[] = []
  for (let frame = 0; frame < 29; frame++) {
    flinch.raise(acting, true)
    expect(flinch.stand(stand, enemy, acting)).toBe(true)
    yaws.push(yawOfHeading(enemy.heading))
    anim.update(FRAME)
  }
  // exe: anim/standing-arm.md, 0x46EFB8..0x46F02A — the gap yaw − bearing,
  // 0x400, is positive, so `Pig::Turn(+0x20)`, which lowers the yaw
  // (0x46AFA2..0x46AFB4), every frame the gap is 0x80 or more.
  expect(FLINCH_TURN).toBe(0x20)
  expect(FACING).toBe(0x80)
  expect(yaws[0]).toBe(0x3e0)
  expect(yaws[28]).toBe(0x60)
  expect(facingGap(enemy, acting)).toBe(0x60)
  // exe: 0x46F02D..0x46F047 — a frame it turns is the whole update: the clip's
  // cursor does not run (no 0x473350 on that path).
  expect(anim.wornBy(enemy)).toMatchObject({ index: 27, elapsed: 0.5 })
  // exe: 0x46F1A2..0x46F22D — facing it, the other side: the idle clip worn
  // runs out its pass …
  flinch.raise(acting, true)
  flinch.stand(stand, enemy, acting)
  expect(anim.wornBy(enemy).index).toBe(27)
  anim.update(0.5)
  // … and at its end the picker gives 0x21, `[+0x178]` up and `[+0x179]` clear
  // (anim/idle.md, 0x472180).
  flinch.raise(acting, true)
  flinch.stand(stand, enemy, acting)
  expect(anim.wornBy(enemy)).toMatchObject({ index: 33, elapsed: 0 })
  // Nothing on that side sets `[+0x179]`: the next pass is the cower again
  // (the same clip restarted, 0x4722E3).
  anim.update(1)
  flinch.raise(acting, true)
  flinch.stand(stand, enemy, acting)
  expect(anim.wornBy(enemy)).toMatchObject({ index: 33, elapsed: 0 })
  // The acting pig walks off past 0x400: the flag is down (0x471EA1) and the
  // ordinary stand has the frame back.
  acting.position.x = 0x400
  flinch.raise(acting, true)
  expect(flinch.stand(stand, enemy, acting)).toBe(false)
  expect(flinch.flinching(enemy)).toBe(false)
})

test('R1: an enemy in a clip looped for good turns, and is never asked for the cower', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 600, 0)
  const enemy = pigAt(2, 0, 0, 0)
  const flinch = createFlinch({ pigs: () => [acting, enemy], afflicted: () => false })
  const anim = createAnim(CLIPS)
  const stand = standWith(anim, flinch, () => 0x4000, [])
  // A winner's celebration, `React(5)`: 0x29 with the count 0xFFFF (0x472471).
  anim.replay(enemy, 0x29, 0xffff)
  for (let pass = 0; pass < 10; pass++) {
    flinch.raise(acting, true)
    expect(flinch.stand(stand, enemy, acting)).toBe(true)
    anim.update(1)
  }
  // exe: anim/standing-arm.md § The flinch, 0x46F1F1..0x46F22D — the count is
  // compared with 0xFFFF before it is taken from, and the picker is asked only
  // at 0: ten passes in, the clip is the one it wore.
  expect(anim.wornBy(enemy)).toMatchObject({ index: 0x29, revision: 1 })
  expect(anim.wornBy(enemy).elapsed).toBeCloseTo(10)
})

test('R1: off a clip that is not an idle one the enemy cowers at once, and holds still that pass', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 600, 0)
  const enemy = pigAt(2, 0, 0, 0)
  const flinch = createFlinch({ pigs: () => [acting, enemy], afflicted: () => false })
  const anim = createAnim(CLIPS)
  const stand = standWith(anim, flinch, () => 0x4000, [])
  anim.setClip(enemy, ANIM.RUN)
  flinch.raise(acting, true)
  // exe: anim/standing-arm.md, 0x46F1A2 → 0x46F1B4..0x46F1BB — not an idle
  // clip (0x471FC0): the picker at once, and `[+0x17C]` = 1.
  flinch.stand(stand, enemy, acting)
  expect(anim.wornBy(enemy).index).toBe(33)
  // exe: 0x46F015..0x46F037 — with `[+0x17C]` 1 the pig does not turn, however
  // far round the acting pig has gone: its cower plays on.
  acting.position.x = 0
  acting.position.z = 600
  anim.update(FRAME)
  flinch.raise(acting, true)
  flinch.stand(stand, enemy, acting)
  expect(yawOfHeading(enemy.heading)).toBe(0)
  // …until the pass ends: the count goes up at the wrap (0x46F210..0x46F21F),
  // and from then on it turns to follow again.
  anim.update(1)
  flinch.raise(acting, true)
  flinch.stand(stand, enemy, acting)
  flinch.raise(acting, true)
  flinch.stand(stand, enemy, acting)
  expect(yawOfHeading(enemy.heading)).toBe(0x20)
})

test('R2: a pig of its own side turns, plays clip 0x36, mutters one time in eight, then idles', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 600, 0)
  const friend = pigAt(2, 0, 0, 0x100)
  const flinch = createFlinch({ pigs: () => [acting, friend], afflicted: () => false })
  const anim = createAnim(CLIPS)
  const heard: Pig[] = []
  let roll = 0x4001
  const stand = standWith(anim, flinch, () => roll, heard, true)
  anim.setClip(friend, 27)
  // Turned to it first, as the enemy is: 0x100 down to 0x60 in five frames.
  for (let frame = 0; frame < 5; frame++) {
    flinch.raise(acting, true)
    flinch.stand(stand, friend, acting)
    anim.update(FRAME)
  }
  expect(yawOfHeading(friend.heading)).toBe(0x60)
  expect(anim.wornBy(friend).index).toBe(27)
  // exe: anim/standing-arm.md, 0x46F083..0x46F0A3 — its own side, `[+0x179]`
  // clear, a clip not 0x36: `Pig::React(9)` at once (0x46F09E), whose arm puts on
  // 0x36 (0x472636) and plays the mutter only when `rand() & 7` is 0
  // (anim/idle.md, 0x47264F..0x472651, `test al, 7; jne` past it).
  flinch.raise(acting, true)
  flinch.stand(stand, friend, acting)
  expect(MUTTER_CLIP).toBe(0x36)
  expect(anim.wornBy(friend).index).toBe(0x36)
  expect(heard).toEqual([])
  // Its count is not a cower's: no 0x21 while `[+0x179]` is still clear.
  expect(flinch.flinching(friend)).toBe(true)
  // exe: 0x46F0B2..0x46F0F2 — clip 0x36 worn: its cursor runs, nothing else.
  anim.update(0.5)
  flinch.raise(acting, true)
  flinch.stand(stand, friend, acting)
  expect(anim.wornBy(friend).index).toBe(0x36)
  // exe: 0x46F106..0x46F119 — the pass over: `[+0x179]` = 1 and the picker,
  // which no longer cowers: 0x4001 % 45 is 5, arm 3, clip 27 (0x47222D).
  anim.update(0.5)
  flinch.raise(acting, true)
  flinch.stand(stand, friend, acting)
  expect(flinch.flinching(friend)).toBe(false)
  expect(anim.wornBy(friend).index).toBe(27)
  // …and it stands about from there, re-picking at the end of each idle pass
  // (0x46F123..0x46F198), never 0x36 again while the acting pig stays close.
  anim.update(1)
  flinch.raise(acting, true)
  flinch.stand(stand, friend, acting)
  expect(anim.wornBy(friend)).toMatchObject({ index: 27, elapsed: 0 })
  // The one roll in eight: a fresh pig of its side mutters as its 0x36 starts.
  const other = pigAt(3, 0, 0, 0)
  const pigs = [acting, other]
  const second = createFlinch({ pigs: () => pigs, afflicted: () => false })
  roll = 0x4008
  second.raise(acting, true)
  second.stand(standWith(anim, second, () => roll, heard, true), other, acting)
  expect(anim.wornBy(other).index).toBe(0x36)
  expect(heard).toEqual([other])
  let mutters = 0
  for (let r = 0; r < 64; r++) if ((r & 7) === 0) mutters++
  expect(mutters, 'one roll in eight').toBe(8)
})

test('R2: the side test counts the acting pig as its side only on foot, indoors, or in kind 0 or 4', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 0, 0)
  const friend = pigAt(2, 10, 0)
  const enemy = pigAt(3, 0, 10)
  let mount: { mount: 'building' | 'vehicle'; kind: number } | null = null
  const core = {
    game: { players: [{ pigs: [acting, friend] }, { pigs: [enemy] }] },
    indoors: { inside: () => mount }
  } as unknown as BattleCore
  // exe: anim/standing-arm.md, 0x46F04D..0x46F05B — `[pig+0x194]` against the
  // acting pig's: another side takes the other arm.
  expect(flinchOwnSide(core, friend, acting)).toBe(true)
  expect(flinchOwnSide(core, enemy, acting)).toBe(false)
  // exe: objects/special-ops-from-inside.md, 0x46F061..0x46F07D — the acting
  // pig in state 3 reads its vehicle's kind `[veh+0xA4]`: 0 or 4 is its own
  // side's arm, any other kind the other side's; state 4, a building, is its
  // own side's (0x46F068).
  const expected: Record<number, boolean> = { 0: true, 1: false, 2: false, 3: false, 4: true, 5: false, 6: false }
  for (let kind = 0; kind <= 6; kind++) {
    mount = { mount: 'vehicle', kind }
    expect(flinchOwnSide(core, friend, acting), `vehicle kind ${kind}`).toBe(expected[kind])
  }
  mount = { mount: 'building', kind: 2 }
  expect(flinchOwnSide(core, friend, acting)).toBe(true)
})

test('a frame the raiser did not run in clears every pig, the mutter had included', { tag: '@nodata' }, () => {
  const acting = pigAt(1, 600, 0)
  const friend = pigAt(2, 0, 0, 0)
  const flinch = createFlinch({ pigs: () => [acting, friend], afflicted: () => false })
  const anim = createAnim(CLIPS)
  const stand = standWith(anim, flinch, () => 1, [], true)
  flinch.raise(acting, true)
  flinch.stand(stand, friend, acting)
  anim.update(1)
  flinch.raise(acting, true)
  flinch.stand(stand, friend, acting)
  flinch.settle()
  expect(flinch.flinching(friend)).toBe(false)
  // A frame of a beat that dresses nobody — the exe's modes 11 and up, where
  // the raiser clears `[+0x178]`, `[+0x179]` and `[+0x17C]` of every pig
  // (0x471EBB..0x471EC7).
  flinch.settle()
  flinch.raise(acting, true)
  expect(flinch.flinching(friend)).toBe(true)
})
