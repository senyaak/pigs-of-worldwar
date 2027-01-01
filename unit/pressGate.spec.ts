// PHASE 002 (domain) — WHAT `Pig::MayAct` READS OF THE BATTLE, AND WHAT A
// REFUSAL DOES. The gate itself, test by test, is `mayAct.spec.ts`; here a pig
// really jumps, lands, draws and shoots in a whole headless engine on fixture
// ground, and FIRE, the aim keys and the aim view are tried on it the way the
// keys try them (`Battle.setFiring`, `setAim`, `setSighting`).
//
// `[exe]`: `weapons/fire/may-act.md` — the routine 0x467A10..0x467ABD, the
// press asking it at 0x493739, the aim keys at 0x46A803 and the aim view at
// 0x492DF1 and 0x492E3D.

import { expect, test } from '@playwright/test'

import type { AiFacts } from '../src/lib/game/ai'
import { createAttack } from '../src/lib/game/attack'
import type { AttackParts } from '../src/lib/game/attack'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { BrainPort } from '../src/lib/game/brainPort'
import type { Order } from '../src/lib/game/orders'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import { TILE_WALL, TILE_WATER } from '../src/lib/formats/pmg'
import type { TerrainTile } from '../src/lib/formats/pmg'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

/** Every clip this long, and not a frame of it moving a bone. */
const CLIP_FRAMES = 20
const BONE_FLOATS = 15 * 3
const still = (frameCount: number): ClipFrames[] =>
  Array.from({ length: 100 }, () => ({ frameCount, rotations: new Float32Array(frameCount * BONE_FLOATS) }))
/** A hand for what is thrown to leave from: every bone at the pig's feet. */
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))
/** …in engine steps. */
const CLIP_STEPS = Math.ceil(CLIP_FRAMES / 25 / STEP_SECONDS)

interface Scene {
  game: Game
  engine: Engine
  pig: Pig
  heard: BattleEvent[]
  step: (count?: number) => void
  /** Step until `done`, within a minute. */
  until: (done: () => boolean, what: string) => void
  /** `skill` in the hand, its draw clip over. */
  drawn: (skill: number) => void
  /** FIRE down on this frame, and held. */
  press: () => void
  /** FIRE up on this frame. */
  release: () => void
}

interface Options {
  /** What the ground round the pig is made of. */
  tile: Partial<TerrainTile>
  clipFrames: number
  /** The computer's brain, playing the pig's side; null for a player's. */
  brain: BrainPort | null
}

/** A pig alone on flat ground, its turn begun. */
const scene = ({ tile = {}, clipFrames = CLIP_FRAMES, brain = null }: Partial<Options> = {}): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [pig] = game.players[0].pigs
  const flat = (): number => 0
  // Dry open ground but for a square round the pig.
  const ground = (x: number, z: number): Partial<TerrainTile> => (Math.abs(x) < 2000 && Math.abs(z) < 2000 ? tile : {})
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, ground),
      terrainArt: [],
      objects: [],
      clips: still(clipFrames),
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, ground),
    computer: (side) => brain !== null && side === 0,
    ...(brain === null ? {} : { brain })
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
  return {
    game,
    engine,
    pig,
    heard,
    step,
    until,
    drawn: (skill) => {
      give(pig.carrying, skill, 9)
      pig.holding = skill
      step()
      until(() => engine.battle.view().readying <= 0, 'the weapon is out')
    },
    press: () => {
      engine.battle.setFiring(true, true)
      step()
      engine.battle.setFiring(true, false)
    },
    release: () => {
      engine.battle.setFiring(false, false)
      step()
    }
  }
}

/** Whether a press has lit a fuse: a shot on its way, or a charge going down. */
const shooting = (one: Scene): boolean => one.engine.battle.view().firing !== null
/** Whether the gauge is filling. */
const charging = (one: Scene): boolean => one.engine.battle.situation().charging

/** A standing jump, ridden down to the frame the landing's clip starts. */
const jumpAndLand = (one: Scene): void => {
  one.engine.battle.jump()
  one.until(() => one.engine.battle.view().loco.airborne !== null, 'the pig leaves the ground')
  one.until(() => one.engine.battle.view().loco.airborne === null, 'the pig lands')
  expect(one.engine.battle.view().loco.getUp, 'the landing clip plays').toBeGreaterThan(0)
}

/** The aim after the up key is held for a few frames, less what it was. */
const aimMoved = (one: Scene): number => {
  const before = one.engine.battle.view().aimAngle
  one.engine.battle.setAim(1)
  one.step(5)
  one.engine.battle.setAim(0)
  return one.engine.battle.view().aimAngle - before
}

// ---- R1 the holds ----

test('#1726: a jump asked for on a run holds FIRE from that frame on, its last step included', { tag: '@nodata' }, () => {
  const one = scene()
  one.drawn(SKILL.RIFLE)
  one.engine.battle.setIntent(1, 0, true)
  one.step(5)
  one.engine.battle.jump()
  one.step()
  expect(one.engine.battle.view().loco.airborne, 'still on its step').toBeNull()
  one.press()
  // exe: movement/jump.md, 0x46C199, 0x46C22F — the update that reads the key ends in state 5;
  // weapons/fire/may-act.md, 0x467A28 — which no press passes.
  expect(shooting(one)).toBe(false)
  one.until(() => one.engine.battle.view().loco.airborne !== null, 'the pig leaves the ground')
})

test('R1 WHEN the pig jumps THEN FIRE and the aim keys do nothing, from the crouch on', { tag: '@nodata' }, () => {
  const one = scene()
  one.drawn(SKILL.RIFLE)
  one.engine.battle.jump()
  one.step()
  // exe: 0x46C243 — the jump itself writes state 5, so the crouch has it.
  expect(one.engine.battle.view().loco.windUp).toBeGreaterThan(0)
  one.press()
  // exe: weapons/fire/may-act.md, 0x467A28 — state 5.
  expect(shooting(one)).toBe(false)
  one.release()
  one.until(() => one.engine.battle.view().loco.airborne !== null, 'the pig leaves the ground')
  one.press()
  expect(shooting(one)).toBe(false)
  // exe: 0x46A803 — the aim keys ask the same gate.
  expect(aimMoved(one)).toBe(0)
})

test('R1 WHEN the pig stands in water THEN FIRE does nothing', { tag: '@nodata' }, () => {
  // Type 4 under the water bit: a ford.
  const one = scene({ tile: { type: TILE_WATER | 4 } })
  one.step(5)
  // A weapon it holds (exe: 0x469090's callers, no water test)…
  give(one.pig.carrying, SKILL.RIFLE, 9)
  one.pig.holding = SKILL.RIFLE
  one.step(5)
  one.press()
  expect(shooting(one)).toBe(false)
  one.release()
  expect(aimMoved(one), 'nor do the aim keys').toBe(0)
  expect(one.pig.holding).toBe(SKILL.RIFLE)
  // …and SKIP TURN.
  one.pig.holding = SKILL.SKIP_TURN
  one.step()
  one.press()
  one.step(5)
  // exe: weapons/fire/may-act.md, 0x467A88 — and the pass is the same press.
  expect(one.heard.some((event) => event.kind === 'skillUsed')).toBe(false)
})

test('R1 WHEN the pig is wedged in a wall THEN FIRE and the aim keys do nothing', { tag: '@nodata' }, () => {
  const one = scene({ tile: { type: TILE_WALL } })
  // The draw's twenty frames are short of the 25 the wall throws a pig out at
  // (lib/game/wedge.ts), so the wall is all that holds it here.
  one.drawn(SKILL.RIFLE)
  const { loco } = one.engine.battle.view()
  expect(loco.wedgedFrames).toBeGreaterThan(0)
  expect(loco.airborne).toBeNull()
  one.press()
  // exe: weapons/fire/may-act.md, 0x467A7E.
  expect(shooting(one)).toBe(false)
  one.release()
  expect(one.engine.battle.view().loco.airborne, 'still in the wall').toBeNull()
  expect(aimMoved(one)).toBe(0)
  const free = scene()
  free.drawn(SKILL.RIFLE)
  expect(aimMoved(free), 'the same keys on open ground').not.toBe(0)
  free.press()
  expect(shooting(free), 'the same press on open ground').toBe(true)
})

// ---- R2 the landing ----

test('R2 WHEN FIRE is pressed on the landing THEN nothing goes off, the key held through it included', { tag: '@nodata' }, () => {
  const one = scene()
  one.drawn(SKILL.GRENADE)
  jumpAndLand(one)
  one.press()
  // exe: weapons/fire/may-act.md, 0x467A35 — `[pig+0x1FE]`, clip 10.
  expect(charging(one)).toBe(false)
  expect(aimMoved(one)).toBe(0)
  one.until(() => one.engine.battle.view().loco.getUp <= 0, 'the landing clip ends')
  one.step(3)
  // exe: 0x493739 — only a press starts a charge, and the refused one is gone.
  expect(charging(one)).toBe(false)
  one.release()
  one.press()
  expect(charging(one)).toBe(true)
})

test('R2 WHEN a move key is pressed THEN the landing is over at once', { tag: '@nodata' }, () => {
  for (const { walk, turn, what } of [
    { walk: 1, turn: 0, what: 'walk' },
    { walk: 0, turn: 1, what: 'turn' }
  ]) {
    const one = scene()
    one.drawn(SKILL.GRENADE)
    jumpAndLand(one)
    one.engine.battle.setIntent(walk, turn, walk !== 0)
    one.step()
    one.press()
    // exe: weapons/fire/may-act.md § the landing — a movement bit asks for the
    // next clip and the landing's flag goes down with it (the turn's, 0x46AF7F).
    expect(charging(one), `after a ${what}`).toBe(true)
  }
})

// ---- R3 the hand ----

test('R3 WHEN the weapon is still being drawn THEN FIRE and the aim keys do nothing', { tag: '@nodata' }, () => {
  const one = scene()
  // Out of one weapon into another, and the press on the very frame the second
  // is taken.
  one.drawn(SKILL.BAZOOKA)
  one.pig.holding = SKILL.RIFLE
  one.press()
  // exe: weapons/fire/may-act.md, 0x467A67..0x467A7C — no model in the hand.
  expect(shooting(one)).toBe(false)
  expect(charging(one), 'nor does the weapon put away answer').toBe(false)
  one.release()
  expect(one.engine.battle.view().readying).toBeGreaterThan(0)
  one.press()
  // exe: 0x467A92..0x467AA2 — the weapon channel on the draw clip.
  expect(shooting(one)).toBe(false)
  expect(aimMoved(one)).toBe(0)
  one.release()
  one.until(() => one.engine.battle.view().readying <= 0, 'the rifle is out')
  one.press()
  expect(shooting(one)).toBe(true)
})

test('R3 WHEN a skill that is not drawn is taken THEN no clip plays and it is ready at once', { tag: '@nodata' }, () => {
  const one = scene()
  give(one.pig.carrying, SKILL.HIDE, 1)
  one.pig.holding = SKILL.HIDE
  one.engine.battle.announce({ kind: 'chose', skill: SKILL.HIDE })
  one.step()
  // exe: anim/draw-clips.py, 0x493BC8 — 55's record has byte +8 clear, so the
  // pick draws nothing, though the record names a clip.
  expect(weaponOf(SKILL.HIDE).readyClip).toBeGreaterThan(0)
  expect(one.engine.battle.view().readying).toBe(0)
  // exe: turns/clock-hold.md, 0x4935E3 — and the menu's SELECT has fired it.
  expect(one.engine.battle.situation().locked, 'the pig is hiding').toBe(true)
})

test('R3 WHEN the hand is empty THEN FIRE does nothing', { tag: '@nodata' }, () => {
  const one = scene()
  one.step()
  one.press()
  one.step(5)
  // exe: weapons/fire/may-act.md, 0x467A49..0x467A56.
  expect(shooting(one)).toBe(false)
  expect(one.heard.some((event) => event.kind === 'fired')).toBe(false)
})

/** A computer's brain that gives `orders` one after another, then stands; what
 * each of its thinks was told of the gate. */
const scripted = (orders: Order[]): { brain: BrainPort; told: AiFacts['mayAct'][] } => {
  const told: AiFacts['mayAct'][] = []
  let asked = false
  return {
    told,
    brain: {
      ask: (facts) => {
        told.push(facts.mayAct)
        asked = true
      },
      thinking: () => false,
      answer: () => {
        if (!asked) return null
        asked = false
        return { order: orders[told.length - 1] ?? { kind: 'watch' }, thought: null, lateDroppable: false, replan: null }
      },
      drop: () => {},
      reset: () => {},
      close: () => {}
    }
  }
}

/** Clips of 1.6 seconds: over the second the machine waits between thinks
 * (lib/game/ai.ts, `AI_MULL_SECONDS`), so one of them falls inside. */
const LONG_CLIP = 40

test('R3 WHEN the weapon is still being drawn THEN the computer is told the same, and told otherwise once it is out', { tag: '@nodata' }, () => {
  const { brain, told } = scripted([{ kind: 'hold', skill: SKILL.RIFLE }])
  const one = scene({ clipFrames: LONG_CLIP, brain })
  give(one.pig.carrying, SKILL.RIFLE, 9)
  one.until(() => told.length >= 3, 'the computer thinks three times')
  // exe: the computer's arms call the routine the press does, 0x467A10
  // (ai/fire.md § 3, 0x448CF4; ai/executor-arms.md, 0x444FA5): an empty hand
  // (0x467A49), the draw (0x467A92..0x467AA2), and then it may.
  expect(told).toEqual([false, false, true])
})

// ---- R4 mid-attack ----

test('R4 WHEN FIRE is pressed again before the shot has gone THEN one shot leaves, and the aim stands still', { tag: '@nodata' }, () => {
  const one = scene()
  one.drawn(SKILL.RIFLE)
  one.press()
  one.release()
  expect(shooting(one)).toBe(true)
  one.press()
  one.release()
  // exe: weapons/fire/may-act.md, 0x467AA4 — `[pig+0x230]`.
  expect(aimMoved(one)).toBe(0)
  one.step(CLIP_STEPS * 2)
  expect(one.heard.filter((event) => event.kind === 'fired').length).toBe(1)
})

test('R4 WHEN FIRE is pressed again while the throw\'s clip plays THEN nothing charges', { tag: '@nodata' }, () => {
  const one = scene()
  one.drawn(SKILL.GRENADE)
  one.press()
  one.step(10)
  one.release()
  expect(charging(one)).toBe(false)
  let pressed = 0
  // Through the fuse and the whole wind-up, until the grenade leaves the hand
  // and the press is the grenade's own.
  while (!one.heard.some((event) => event.kind === 'fired')) {
    one.press()
    one.release()
    // exe: weapons/fire/may-act.md, 0x467AA4 and 0x467AAC — `[pig+0x2FC]`.
    expect(charging(one)).toBe(false)
    if (pressed++ > 600) throw new Error('the grenade never left')
  }
  expect(pressed).toBeGreaterThan(5)
})

test('R4 the throw holds the pig from its fuse to the end of its clip, the grenade gone or not', { tag: '@nodata' }, () => {
  const no = { begin: () => false }
  let left = false
  const attack = createAttack({
    shots: { busy: () => false, bursting: () => false } as unknown as AttackParts['shots'],
    grenades: {
      parked: () => false,
      live: () => 1,
      throwOne: () => (left = true)
    } as unknown as AttackParts['grenades'],
    swings: no as unknown as AttackParts['swings'],
    heals: no as unknown as AttackParts['heals'],
    pockets: no,
    hides: no,
    sacrifice: no,
    firstAid: no,
    shockwave: no,
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    sights: { refuse: () => {}, angle: () => 0 } as unknown as AttackParts['sights'],
    anim: { playOnce: () => {} } as unknown as AttackParts['anim'],
    clips: still(CLIP_FRAMES),
    bark: () => {}
  })
  const { pig } = scene()
  pig.holding = SKILL.GRENADE
  attack.button(true, true)
  attack.begin(pig, SKILL.GRENADE)
  attack.update(FRAME_SECONDS, pig, SKILL.GRENADE)
  // exe: weapons/fire/may-act.md, 0x469374 — nothing is pending while the
  // gauge fills.
  expect(attack.striking()).toBe(false)
  attack.button(false, false)
  attack.update(FRAME_SECONDS, pig, SKILL.GRENADE)
  let held = 0
  let after = 0
  while (attack.striking()) {
    attack.update(FRAME_SECONDS, pig, SKILL.GRENADE)
    held++
    if (left) after++
    if (held > 100) throw new Error('the throw never ends')
  }
  // exe: 0x467AA4, the fuse of ten frames (0x46937B), then 0x467AAC, the clip
  // whole — past the event the grenade leaves at.
  expect(held).toBeGreaterThanOrEqual(CLIP_FRAMES + 8)
  expect(held).toBeLessThanOrEqual(CLIP_FRAMES + 12)
  expect(after).toBeGreaterThan(1)
})

test('R4 WHEN the computer has thrown THEN it may not act while the clip plays', { tag: '@nodata' }, () => {
  const { brain, told } = scripted([{ kind: 'hold', skill: SKILL.GRENADE }, { kind: 'watch' }, { kind: 'fire' }])
  const one = scene({ clipFrames: LONG_CLIP, brain })
  give(one.pig.carrying, SKILL.GRENADE, 9)
  one.until(() => told.length >= 4, 'the computer thinks after its press')
  // exe: weapons/fire/may-act.md, 0x467AA4, 0x467AAC — true for the press,
  // false a second later with the throw's clip still on.
  expect(told).toEqual([false, false, true, false])
})

// ---- R5 the press lost ----

test('R5 WHEN the pig is thrown with its gauge filling THEN the charge is lost and nothing is used', { tag: '@nodata' }, () => {
  const one = scene()
  one.drawn(SKILL.GRENADE)
  one.press()
  one.step(10)
  expect(charging(one)).toBe(true)
  const held = one.game.timeLeft
  one.step(5)
  expect(one.game.timeLeft, 'the clock stands through a charge').toBe(held)

  one.engine.battle.fling(one.pig, { vx: 0, vy: -300, vz: 0 })
  one.step(2)
  expect(one.engine.battle.view().loco.airborne).not.toBeNull()
  // exe: weapons/fire/may-act.md § What a refusal does, 0x49376D — the charge
  // set to 0, asked on every frame it fills (0x493739).
  expect(charging(one)).toBe(false)

  one.until(() => one.engine.battle.view().loco.airborne === null && one.engine.battle.view().loco.getUp <= 0, 'the pig is up again')
  one.step(30)
  // Nothing thrown, no turn spent: `Pig::Fire` (0x493E40) was never reached,
  // and FIRE still down starts nothing.
  expect(one.heard.some((event) => event.kind === 'fired')).toBe(false)
  expect(charging(one)).toBe(false)
  expect(one.game.currentPig).toBe(one.pig)
  // exe: 0x493752 — the clock's hold goes down with the charge.
  expect(one.game.timeLeft).toBeLessThan(held)

  one.release()
  one.press()
  expect(charging(one), 'a fresh press charges again').toBe(true)
  one.release()
  one.until(() => one.heard.some((event) => event.kind === 'fired'), 'the grenade is thrown')
  // …and it is at that release that the weapon is used and the turn with it.
  one.until(() => one.game.currentPig !== one.pig, 'the turn passes')
})

test('R5 WHEN the pig may not act THEN the aim view shows the throw camera, not the barrel\'s', { tag: '@nodata' }, () => {
  const one = scene()
  one.drawn(SKILL.RIFLE)
  one.engine.battle.setSighting(true)
  one.step()
  expect(one.engine.battle.view()).toMatchObject({ sighting: true, scoped: true })
  one.engine.battle.setSighting(false)
  one.step()
  jumpAndLand(one)
  one.engine.battle.setSighting(true)
  one.step()
  // exe: weapons/fire/may-act.md, 0x492DF1 → 0x492E7A.
  expect(one.engine.battle.view()).toMatchObject({ sighting: true, scoped: false })
  one.until(() => one.engine.battle.view().loco.getUp <= 0, 'the landing clip ends')
  one.step()
  expect(one.engine.battle.view()).toMatchObject({ sighting: true, scoped: true })
})
