// PHASE 002 (domain) — A DEAD PIG THAT A BLADE, A ROUND OR A HULL KNOCKS DOWN GETS
// UP (#850): nothing taken and no number, a squeal and a throw, then it stands
// alive at no points until the turn's end kills it again. A whole headless
// engine on fixture ground; no installation.
//
// `[exe]`, the disasm repo: `damage/blade-on-corpse.md`, `damage/dying-body.md`
// (who calls the knockdown 0x470C70 on a corpse), `movement/flight-spin.md`
// § A dead pig's spin. lib/game/revival.ts and its three callers.

import { expect, test } from '@playwright/test'

import type { Bone } from '../src/lib/formats/hir'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { muzzleOffset } from '../src/lib/game/bullets'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { WINDED_AT } from '../src/lib/game/exertion'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { isDead, kill } from '../src/lib/game/health'
import { give } from '../src/lib/game/inventory'
import { ANIM, createLocomotion } from '../src/lib/game/locomotion'
import { meleeOf } from '../src/lib/game/melee'
import { RAM_SHOVE, ramOver, ramWasAttack } from '../src/lib/game/ram'
import { SPIN_UNITS } from '../src/lib/game/spin'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain, terrainBlocks } from './fixture'
import { earsThat } from './listening'

const BONES = 15
const CLIP_FRAMES = 69
const CLIPS: ClipFrames[] = Array.from({ length: 128 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * BONES * 3)
}))
/** Every bone at the hip, so the trotter is where the pig is and the blade's
 * three points run out from there. */
const SKELETON: Bone[] = Array.from({ length: BONES }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

/** Where CHARLIE lies: in the reach of all five blades from ABLE at the origin,
 * who faces it (0x475C45..0x475E69). */
const LIES = { x: 0, z: 150 }
const TANK = 2
/** A body whose middle stands over its soles, so a round leaves off the ground. */
const BODY = { footOffset: 100 }
/** A TANK BAZOOKA's kind of shell, which goes off on the ground it is let go over. */
const SHELL = 47

/** What death it lies in when the blow comes. */
enum Lying {
  /** State 6: as a lost turn leaves it, waiting for the pass. */
  Still = 'lying, state 6',
  /** State 7: its dying clip on. */
  Dying = 'dying, state 7'
}

const tank: MapObject = {
  id: TANK,
  name: 'TANK',
  x: 6000,
  y: 176,
  z: 0,
  yaw: 0,
  shape: SHAPE_BOX,
  flags: 0,
  box: { x: 640, y: 352, z: 640 },
  contents: null,
  fields: new Int16Array(31)
} as unknown as MapObject

interface Scene {
  game: Game
  engine: Engine
  able: Pig
  charlie: Pig
  heard: BattleEvent[]
  emit: (event: BattleEvent) => void
  step: (count?: number) => void
  until: (what: string, done: () => boolean) => void
  /** How many of this kind have named CHARLIE. */
  count: (kind: BattleEvent['kind']) => number
  /** The files the battle asked for, in order. */
  sounds: string[]
}

const scene = (): Scene => {
  const spot = (x: number, z: number) => ({ x, z, heading: 0, body: BODY })
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [spot(0, 0), spot(-9000, 9000), spot(LIES.x, LIES.z), spot(-9000, -9000)]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => void heard.push(event))
  const sounds: string[] = []
  bus.on(createBattleAudio(earsThat(({ sound }) => void sounds.push(sound))).listen)
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [tank], clips: CLIPS, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(2)
  const [charlie] = game.players[1].pigs
  return {
    game,
    engine,
    able: game.players[0].pigs[0],
    charlie,
    heard,
    emit: bus.emit,
    step,
    sounds,
    until: (what, done) => {
      for (let k = 0; k < 60 / STEP_SECONDS && !done(); k++) step()
      expect(done(), what).toBe(true)
    },
    count: (kind) => heard.filter((event) => event.kind === kind && 'pig' in event && event.pig === charlie.id).length
  }
}

/** ABLE takes `skill` in hand and presses FIRE. */
const press = ({ able, engine, step, until }: Scene, skill: number): void => {
  give(able.carrying, skill, 5)
  able.holding = skill
  step()
  until('in hand', () => engine.battle.view().mayAct)
  engine.battle.setFiring(true, true)
  step()
  engine.battle.setFiring(false, false)
}

/** CHARLIE dead where it stands, and what it has announced so far forgotten. */
const dies = (one: Scene): void => {
  kill(one.charlie, one.emit)
  one.step()
}

/** …and its dying clip on, as a drowning's is mid-turn (0x46F60D). */
const startsDying = (one: Scene): void => {
  one.engine.corpses.mark(one.charlie)
  one.step()
  expect(one.engine.corpses.playingOut(one.charlie)).toBe(true)
}

/** ABLE's blade into CHARLIE, dead by then; up to the step it lands. */
const stabbed = (one: Scene, skill: number, lying: Lying): void => {
  dies(one)
  press(one, skill)
  if (lying === Lying.Dying) startsDying(one)
  one.heard.length = 0
  one.sounds.length = 0
  one.until('the blade lands', () => one.heard.some((event) => event.kind === 'struck'))
}

/** The numbers over anything. */
const numbers = ({ heard }: Scene): BattleEvent[] => heard.filter((event) => event.kind === 'damaged')

const flungAt = ({ heard, charlie }: Scene): { flat: number; up: number; speed: number } => {
  const event = heard.find((one) => one.kind === 'flung' && one.pig === charlie.id)
  if (event === undefined || event.kind !== 'flung') throw new Error('CHARLIE was not thrown')
  return { flat: Math.hypot(event.vx, event.vz), up: -event.vy, speed: Math.hypot(event.vx, event.vy, event.vz) }
}

test.describe('R1 a blade reaches a dead pig', () => {
  for (const skill of [1, 2, 3, 4, 5]) {
    for (const lying of [Lying.Still, Lying.Dying]) {
      test(`WHEN blade ${skill} reaches one ${lying} THEN no number, a squeal and a throw`, { tag: '@nodata' }, () => {
        const one = scene()
        const { charlie, engine } = one
        stabbed(one, skill, lying)
        // exe: 0x467AC9..0x467AE4 — `TakeDamage` refuses states 6, 7 and 8 ahead of
        // the number (0x467B73) and the turn's tallies (0x467C10).
        expect(numbers(one)).toEqual([])
        expect(one.count('hurt')).toBe(0)
        expect(charlie.health).toBe(0)
        // exe: 0x476079..0x476097 — the arm's own squeal, whatever that answered.
        expect(one.count('squealed')).toBe(1)
        expect(one.sounds.filter((name) => name.startsWith('P_SQUEA'))).toHaveLength(1)
        // exe: 0x4786A6..0x4786C1 — the weapon's knockback at 45°, SET.
        const { flat, up, speed } = flungAt(one)
        const weapon = meleeOf(skill)
        if (weapon === null) throw new Error(`${skill} is no blade`)
        expect(speed).toBeCloseTo(fromExeSpeed(weapon.knockback), 3)
        expect(flat).toBeCloseTo(up, 3)
        // exe: 0x470C88, 0x470CF5 — state 5, in clip 38.
        expect(isDead(charlie)).toBe(false)
        one.step()
        expect(engine.tumbles.aloft(charlie)).toBe(true)
        expect(engine.anim.wornBy(charlie).index).toBe(ANIM.EJECTED)
        // exe: 0x478621..0x478631 — winded all the same, by the knockback.
        expect(charlie.exertion).toBeGreaterThan(weapon.knockback - 5)
        // exe: 0x4760A2..0x4760BB — the follow camera, on the pig struck.
        expect(engine.snapshot().blast, 'mode 2').not.toBeNull()
      })
    }
  }

  test('WHEN its body is gone THEN the blade passes through', { tag: '@nodata' }, () => {
    const one = scene()
    const { charlie, engine } = one
    // Out of its own bang's reach of ABLE, whose turn that would end.
    charlie.position = { x: 5000, y: 0, z: 5000 }
    dies(one)
    engine.corpses.mark(charlie)
    one.until('gone', () => charlie.gone)
    charlie.position = { x: LIES.x, y: 0, z: LIES.z }
    one.until('at rest', () => engine.battle.view().aftermath === null)
    one.heard.length = 0
    press(one, 3)
    one.until('the swing', () => one.heard.some((event) => event.kind === 'whoosh'))
    one.step(120)
    // exe: 0x475C05..0x475C29 — state 8 heads the strike's skip list.
    expect(one.heard.some((event) => event.kind === 'struck')).toBe(false)
    expect(charlie.gone).toBe(true)
  })

  test('WHEN it reaches a living pig THEN the camera goes to it the same way', { tag: '@nodata' }, () => {
    const one = scene()
    press(one, 3)
    expect(one.engine.snapshot().blast).toBeNull()
    one.until('the blade lands', () => one.heard.some((event) => event.kind === 'struck'))
    // exe: 0x4760A2..0x4760BB is ahead of `HitByHandToHand` (0x4760E3) and asks
    // nothing of the pig: one arm for the living and the dead.
    expect(one.count('damaged')).toBe(1)
    expect(one.engine.snapshot().blast).not.toBeNull()
  })
})

for (const lying of [Lying.Still, Lying.Dying]) {
  test(`R2 R3 WHEN a blade knocks up one ${lying} THEN it stands at no points, and the turn's end kills it again`, { tag: '@nodata' }, () => {
    const one = scene()
    const { charlie, engine, able } = one
    stabbed(one, 3, lying)
    expect(engine.battle.kills(able.id), 'the first').toBe(1)
    one.until('down', () => !engine.tumbles.has(charlie))
    // exe: 0x471539..0x471544 — the settle writes state 0; 0x467D96 — the health
    // the first death left.
    expect(isDead(charlie)).toBe(false)
    expect(charlie.gone).toBe(false)
    expect(charlie.health).toBe(0)
    // exe: 0x46FB88 is the state-7 arm's: the first death's dispatcher never ran,
    // so no bang, no boots, no crates of it.
    expect([one.count('remains'), one.count('stoodUp')]).toEqual([0, 0])
    expect(one.heard.some((event) => event.kind === 'blasted' || event.kind === 'crateMade')).toBe(false)
    one.heard.length = 0
    // exe: 0x467EF2..0x467F03 → 0x467D34 — the pass's `TakeDamage(0, 5)` kills it and
    // calls the kill handler: a second count for the acting pig.
    one.until('killed again', () => one.count('killed') === 1)
    expect(engine.battle.kills(able.id)).toBe(2)
    // …and the whole of the second death is played.
    one.until('gone', () => charlie.gone)
    expect([one.count('dying'), one.count('remains')]).toEqual([1, 1])
    one.until('the next turn', () => one.game.currentPig !== able)
    expect(charlie.gone).toBe(true)
  })
}

/** ABLE's gun fired at the body, `away` off and dead ahead of the barrel, until
 * its last round has ended. The skeleton here has no arms: the barrel lies
 * across, half its length (a model unit is half a world one) to the pig's side. */
const shotAt = (one: Scene, skill: number, lying: Lying, away = 900): void => {
  const muzzle = muzzleOffset(skill)
  if (muzzle === null) throw new Error(`${skill} has no barrel`)
  one.charlie.position = { x: -muzzle.z / 2, y: 0, z: away }
  dies(one)
  press(one, skill)
  one.heard.length = 0
  one.until('the shot', () => one.engine.shots.busy())
  if (lying === Lying.Dying) startsDying(one)
  one.until('its end', () => !one.engine.shots.busy())
}

test.describe('a round reaches a dead pig', () => {
  test('WHEN it is lying THEN it is knocked up like by a blade, and dies again', { tag: '@nodata' }, () => {
    const one = scene()
    const { charlie, engine, able } = one
    shotAt(one, 11, Lying.Still)
    // exe: 0x478835 → 0x467AC9 — refused; 0x478885 — the squeal, where it was hit.
    expect(numbers(one)).toEqual([])
    expect(one.heard.filter((event) => event.kind === 'squealed')).toEqual([
      { kind: 'squealed', at: expect.anything(), pig: charlie.id, round: true }
    ])
    // exe: 0x478AA1 — 48 a frame along the round's line; 0x478AB2 — the knockdown.
    expect(flungAt(one).speed).toBeCloseTo(fromExeSpeed(0x30), 3)
    expect(isDead(charlie)).toBe(false)
    // exe: 0x47883E..0x478859 — twice the damage it did not take.
    expect(charlie.exertion).toBeGreaterThan(WINDED_AT)
    one.until('down', () => !engine.tumbles.has(charlie))
    expect([isDead(charlie), charlie.health]).toEqual([false, 0])
    one.until('gone', () => charlie.gone)
    expect(engine.battle.kills(able.id)).toBe(2)
  })

  test('WHEN its dying clip is on THEN the round flies through it', { tag: '@nodata' }, () => {
    const one = scene()
    shotAt(one, 11, Lying.Dying)
    // exe: 0x46F6F4 — bit 0 of `[body+0x44]` up at the 6 → 7 edge, so out of every
    // sweep (0x406A3C..0x406A42).
    expect(one.count('squealed')).toBe(0)
    expect(one.count('flung')).toBe(0)
    expect(isDead(one.charlie)).toBe(true)
  })

  test('WHEN it is a volley THEN the pellets past the fifth hurt the pig the first got up', { tag: '@nodata' }, () => {
    const one = scene()
    const { charlie } = one
    shotAt(one, 12, Lying.Still, 500)
    const hits = one.count('flung')
    expect(hits).toBeGreaterThan(5)
    // exe: 0x47896A counts every hit; 0x478891 absorbs the 2nd to the 5th; past
    // them each is a `TakeDamage` of its own on a pig in state 5 by then: 384 a
    // pellet, three points.
    expect(numbers(one)).toHaveLength(hits - 5)
    expect(charlie.health).toBe(-3 * (hits - 5))
    expect(one.count('squealed')).toBe(1)
  })

  test('WHEN it is the MEDIC DART THEN it gets up with forty points and lives', { tag: '@nodata' }, () => {
    const one = scene()
    const { charlie, engine, able } = one
    shotAt(one, 17, Lying.Still)
    // exe: 0x4787D6..0x47880C → 0x467FD0 — `Pig::Heal` tests no state: 0x1400, forty
    // points, with its number; then the common knockdown (0x478970 → 0x478AB2).
    expect(one.heard.filter((event) => event.kind === 'healed')).toHaveLength(1)
    expect(charlie.health).toBe(40)
    expect(one.count('flung')).toBe(1)
    one.until('the next turn', () => one.game.currentPig !== able)
    // exe: 0x467EF2 — the pass kills only under a point.
    expect([isDead(charlie), charlie.health]).toEqual([false, 40])
    expect(engine.battle.kills(able.id)).toBe(1)
  })
})

test.describe('a hull drives into a corpse still lying', () => {
  /** The hull at the origin, going into a pig of `side` dead at x = 100. */
  const run = (kind: number, side: number) => {
    const { game } = scene()
    const driver = game.players[0].pigs[0]
    const corpse = game.players[side].pigs[1]
    corpse.position = { x: 100, y: 0, z: 0 }
    kill(corpse, () => {})
    const heard: BattleEvent[] = []
    const up: Pig['id'][] = []
    const thrown: number[] = []
    const over = ramOver(
      { x: 0, z: 0 },
      kind,
      driver,
      [driver, corpse],
      {
        training: false,
        revive: (pig) => void up.push(pig.id),
        fling: (_pig, { vx, vy, vz }) => void thrown.push(Math.hypot(vx, vy, vz)),
        friendly: (pig) => game.players[0].pigs.includes(pig),
        board: () => {
          throw new Error('a corpse was taken aboard')
        }
      },
      (event) => heard.push(event)
    )
    return { corpse, over, up, thrown, heard }
  }

  for (const [kind, name] of ['AMLAUNCH', 'AM_TANK', 'BOAT', 'TANK', 'CARRY'].entries()) {
    for (const side of [0, 1]) {
      test(`WHEN it is a ${name} and the dead pig is of ${side === 0 ? 'its own' : 'the other'} side THEN it is knocked up, and that ends the turn`, { tag: '@nodata' }, () => {
        const { corpse, over, up, thrown, heard } = run(kind, side)
        // exe: 0x4780BB for the tanks and the boat; 0x47820E → 0x4782ED — a carrier's
        // arm knocks a pig in state 6, whatever its side, and takes none aboard.
        expect(over).toEqual({ struck: [corpse.id], boarded: [] })
        expect(up).toEqual([corpse.id])
        // exe: 0x4781AC → 0x467AC9 — nothing taken; 0x47843F — the squeal.
        expect(heard.map((event) => event.kind)).toEqual(['squealed'])
        expect(corpse.health).toBe(0)
        // exe: 0x4781C9, 0x4783FF — 120 a frame at 45°.
        expect(thrown[0]).toBeCloseTo(RAM_SHOVE, 3)
        // exe: 0x4781DF, 0x478411 — `Game::EndTurn`.
        expect(ramWasAttack(over)).toBe(true)
      })
    }
  }

  test('WHEN the player drives a TANK into one THEN it flies, stands, and the turn ends', { tag: '@nodata' }, () => {
    const one = scene()
    const { charlie, engine, able } = one
    const hull = engine.indoors.all().find((mount) => mount.id === TANK)
    if (hull === undefined) throw new Error('no TANK')
    // Its record points it down the z axis.
    charlie.position = { x: hull.box.x, y: 0, z: hull.box.z + 900 }
    dies(one)
    engine.indoors.seat(able, hull, createLocomotion(engine.query, hull.box.x, hull.box.z, 0))
    engine.battle.setIntent(1, 0, true)
    one.heard.length = 0
    one.until('run over', () => one.count('flung') > 0)
    engine.battle.setIntent(0, 0, false)
    expect(numbers(one)).toEqual([])
    expect(isDead(charlie)).toBe(false)
    one.until('killed again', () => one.count('killed') === 1)
    one.until('the next turn', () => one.game.currentPig !== able)
  })
})

test.describe('R4 the spin a blast left on a corpse', () => {
  /** A grenade's burst beside the corpse, its throw over, and the body back in
   * the blade's reach. The spins it was given, off its flight. */
  const blastedBy = (one: Scene, times: number): number => {
    const { charlie, engine } = one
    dies(one)
    const heading = charlie.heading
    for (let k = 0; k < times; k++) {
      charlie.position = { x: 5000, y: 0, z: 5000 }
      expect(engine.grenades.drop(SHELL, { x: 5300, y: -60, z: 5000 }, 0, 0, 0)).not.toBeNull()
      const before = one.count('flung')
      one.until('the corpse thrown', () => one.count('flung') > before)
      one.until('and down', () => !engine.tumbles.has(charlie))
    }
    // exe: 0x46EA9F..0x46EACA — only the flying arm turns a pig, and a corpse the
    // physics carries is in state 6.
    expect(charlie.heading, 'unseen in the blast\'s own throw').toBe(heading)
    expect(isDead(charlie)).toBe(true)
    charlie.position = { x: LIES.x, y: 0, z: LIES.z }
    return heading
  }

  const afterBlade = (times: number): { turned: number; one: Scene } => {
    const one = scene()
    const heading = blastedBy(one, times)
    one.until('the beat over', () => one.engine.battle.view().aftermath === null)
    press(one, 3)
    one.heard.length = 0
    one.until('the blade lands', () => one.count('flung') === 1)
    // Whole exe frames of the flight, before anything is touched.
    one.step(Math.round(FRAME_SECONDS / STEP_SECONDS))
    return { turned: one.charlie.heading - heading, one }
  }

  test('WHEN a blade gets it up THEN it turns by it in the air, and never after', { tag: '@nodata' }, () => {
    const { turned, one } = afterBlade(1)
    // exe: 0x40A3EB..0x40A414 — twice the push's length, over a hundred 4096ths
    // for a grenade this near; the blade's own throw gives none.
    expect(Math.abs(turned)).toBeGreaterThan((100 / SPIN_UNITS) * 2 * Math.PI)
    one.until('down', () => !one.engine.tumbles.has(one.charlie))
    // exe: 0x471600 — the settle zeroes it.
    expect(one.engine.corpses.takeSpin(one.charlie)).toBe(0)
  })

  test('WHEN no blast had reached it THEN the blade does not turn it', { tag: '@nodata' }, () => {
    expect(afterBlade(0).turned).toBe(0)
  })
})
