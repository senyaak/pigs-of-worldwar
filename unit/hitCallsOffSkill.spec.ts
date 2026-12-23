// PHASE 002 (domain) — A HIT DURING THE FUSE OF A SKILL THAT KEEPS ITS OWN
// CALLS IT OFF: a swing, 52 HEALING HANDS, 53 MEDIC and 56 SHOCKWAVE, each
// pressed in a whole headless engine.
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

import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig, maxHealthFor } from '../src/lib/game/health'
import { amountOf, give } from '../src/lib/game/inventory'
import { firesFromMenu } from '../src/lib/game/menuFired'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

/** 4 SWORD, one of the five blades of `Pig::Fire`'s arm 0x469415, and not one
 * the kit already has without limit. */
const SWORD = 4
/** How many of the skill the pig holds before the press. */
const HELD = 5

/** The skills that count a fuse of their own (lib/game/strikes.ts,
 * lib/game/healing.ts, lib/game/firstAid.ts, lib/game/shockwave.ts). */
const SKILLS = [
  { name: 'a swing', skill: SWORD },
  { name: '52 HEALING HANDS', skill: SKILL.HEALING_HANDS },
  { name: '53 MEDIC', skill: SKILL.MEDIC },
  { name: '56 SHOCKWAVE', skill: SKILL.SHOCKWAVE }
]

const CLIP_FRAMES = 20
const BONES = 15
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * BONES * 3)
}))
const SKELETON: Bone[] = Array.from({ length: BONES }, (_, bone) => ({
  parentIndex: bone === 0 ? -1 : 0,
  x: 0,
  y: 0,
  z: 0
}))

/** What only the skill going off announces: the swing's whoosh, the hands
 * landing or finding nobody, the kit, the burst. */
const DEEDS: ReadonlySet<BattleEvent['kind']> = new Set([
  'whoosh',
  'struck',
  'healBegan',
  'healFailed',
  'healed',
  'blasted'
])

interface Scene {
  game: Game
  engine: Engine
  pig: Pig
  other: Pig
  step: (count?: number) => void
  /** Step until `done`, within a minute. */
  until: (done: () => boolean, what: string) => void
  /** The skill used, on one step: FIRE, or the menu's choice for the one the
   * menu fires. */
  use: () => void
  /** Hurt a pig as a blow does: `hurtPig`, then `damaged`, on the battle's
   * own bus. */
  blow: (pig: Pig, amount: number) => void
  /** The skill's attack clips put on since the press. */
  clips: () => number
  /** What the skill going off announced since the press. */
  deeds: () => BattleEvent['kind'][]
}

/** The acting pig with `skill` drawn, and a pig of the other side out of reach
 * of everything it does. */
const scene = (skill: number): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0 },
      { x: 9000, z: 9000, heading: 0 }
    ]
  })
  const [pig, other] = game.players.flatMap((player) => player.pigs)
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: CLIPS,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (done: () => boolean, what: string): void => {
    for (let k = 0; !done(); k++) {
      if (k >= 3600) throw new Error(`not in a minute: ${what}`)
      step()
    }
  }
  step()
  game.cutTurnStart()
  give(pig.carrying, skill, HELD)
  pig.holding = skill
  step()
  until(() => engine.battle.view().mayAct, 'the skill is out')
  heard.length = 0
  return {
    game,
    engine,
    pig,
    other,
    step,
    until,
    use: () => {
      if (firesFromMenu(skill)) engine.battle.announce({ kind: 'chose', skill })
      else engine.battle.setFiring(true, true)
      step()
      engine.battle.setFiring(false, false)
    },
    blow: (target, amount) => {
      hurtPig(target, amount, false, engine.battle.announce)
      engine.battle.announce({ kind: 'damaged', at: { ...target.position }, amount, pig: target.id, blow: true })
    },
    clips: () =>
      heard.filter((one) => one.kind === 'clip' && one.pig === pig.id && one.index === weaponOf(skill).attackClip)
        .length,
    deeds: () => heard.map((one) => one.kind).filter((kind) => DEEDS.has(kind))
  }
}

/** Engine steps of the fuse, and a second well past the fuse and the clip. */
const FUSE_STEPS = Math.round(FIRE_FUSE / STEP_SECONDS)
const WELL_PAST = FUSE_STEPS + Math.round(2 / STEP_SECONDS)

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
