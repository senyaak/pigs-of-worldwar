// PHASE 002 (domain) — A DOOR CLIP CUT SHORT (#737): the pig hurt while it
// climbs in or out, the door pressed in the step after a blast swept it, and the
// climb another pig's plain landing throws (lib/game/battle/doorCut.ts). In a
// whole headless engine on fixture ground, the key pressed the way the input
// layer presses it (`Battle.action`).
//
// `[exe]`, the disasm repo: `objects/climb-hit.md` (the arm 0x467BAA..0x467BD1,
// the listing at the press 0x46A2C1 / 0x469FBA, the one-step window 0x46A3F4,
// 0x40A296, 0x4A8955) and `objects/climb-thrown.md` (0x47D800 from `Pig::Land`
// 0x470B20, the climb going on through the get-up).

import { expect, test } from '@playwright/test'

import { TILE_MINE } from '../src/lib/formats/pmg'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig } from '../src/lib/game/health'
import { answerPlain } from '../src/lib/game/landing'
import { ANIM } from '../src/lib/game/locomotion'
import { terrain, terrainBlocks } from './fixture'

/** Every clip this long, and not a frame of it moving a bone… */
const CLIP_FRAMES = 20
const BONE_FLOATS = 15 * 3
const clipOf = (frameCount: number): ClipFrames => ({
  frameCount,
  rotations: new Float32Array(frameCount * BONE_FLOATS)
})
/** …but the doorway's clip 7, which is 54 frames (`anim/moment-sounds.md`), so a
 * blast can go off in the middle of a climb, and the get-up's 11. */
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, (_, index) =>
  clipOf(index === INOUT_CLIP ? 54 : index === ANIM.LAND ? 11 : CLIP_FRAMES)
)

/** A mount with its middle at (0, 0). */
const mount = (name: string): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: 176,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: []
  }) as unknown as MapObject

/** The acting pig's spot, facing the mount 600 off (objects/door-scan.md,
 * 0x46CB09; forward is (sin h, cos h)), on a tile with a mine under it: low
 * corner (512, 0), so the mine goes off at the tile's middle (768, 256). */
const SPOT = { x: 600, z: 0 }

interface Scene {
  game: Game
  engine: Engine
  acting: Pig
  friend: Pig
  enemy: Pig
  heard: BattleEvent[]
  emit: (event: BattleEvent) => void
  step: (count?: number) => void
  until: (what: string, done: () => boolean, limit?: number) => void
}

/** `mined`: the acting pig stands on a mine, and treads on it at once. */
const scene = (name: string, mined = true): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      // A body of its own, its centre off the ground: the mine goes off 32 over
      // the tile (exe: weapons/tripped-mine.md, 0x437FC0), and from there a line
      // to a centre lying on the ground is one the ground cuts
      // (lib/game/blastSight.ts).
      { x: SPOT.x, z: SPOT.z, heading: -Math.PI / 2, body: { footOffset: 80 } },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY },
      // The other side, facing the same mount from 600 off the other way.
      { x: 0, z: -600, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [acting, friend] = game.players[0].pigs
  const [enemy] = game.players[1].pigs
  // Enough points to live through a mine at its feet.
  acting.health = 5000
  const flat = (): number => 0
  const tiles = (x: number, z: number): { type?: number } =>
    mined && x === 512 && z === 0 ? { type: TILE_MINE } : {}
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tiles),
      terrainArt: [],
      objects: [mount(name)],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, tiles),
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean, limit = 2000): void => {
    for (let k = 0; k < limit && !done(); k++) step()
    expect(done(), what).toBe(true)
  }
  step(2)
  // exe: weapons/tripped-mine.md § Set off by a pig — the pig standing on the
  // tile treads on its mine (0x46BFD9), the tile is cleared, and the mine goes
  // off at the tile's middle 13 to 21 steps on, the game still in mode 6
  // (`objects/climb-hit.md` § Which blasts a mode-6 step sees).
  expect(engine.mines.live(), 'ticking').toBe(mined ? 1 : 0)
  return { game, engine, acting, friend, enemy, heard, emit: bus.emit, step, until }
}

const MOUNT_ID = 1
/** Steps from the press to well inside the glide, the pig 50 off the ground
 * (events 68 and 69 of clip 7, phases 1950 and 3300 of its 5400:
 * docs/facts/doors.md). */
const GLIDING = 70
const press = ({ engine }: Scene): void => engine.battle.action(ActionPress.DoorOrPutAway)
const swept = (heard: readonly BattleEvent[], pig: Pig): boolean =>
  heard.some((event) => event.kind === 'damaged' && event.pig === pig.id && event.swept === true)
const hurts = (heard: readonly BattleEvent[], pig: Pig): number =>
  heard.filter((event) => event.kind === 'hurt' && event.pig === pig.id).length

/** The steps run up to the one whose blast sweeps the acting pig: the mine it
 * stood on at the top of its turn. */
const toTheSweep = (one: Scene): void => {
  one.until('the mine has gone off round the pig', () => swept(one.heard, one.acting), 200)
}

test.describe('R1 the blast route: the door pressed in the step after a blast', () => {
  test('WHEN the door is pressed in the step after the blast THEN the climb starts, is cut, and the pig drops where it stood, still listed; its turn is over', { tag: '@nodata' }, () => {
    const one = scene('SHELTER')
    const { engine, acting } = one
    toTheSweep(one)
    const stood = { x: acting.position.x, z: acting.position.z }
    press(one)
    one.step()
    // exe: objects/climb-hit.md § Going in, the pig is already on the list —
    // the IN arm lists it at its start (0x46A2C1), and the hurt the next pump
    // delivers runs the arm 0x467BAA..0x467BD1, which calls no remover
    // (`callers 43F880`): on the list, and not inside.
    expect(engine.indoors.occupants(MOUNT_ID), 'listed at the press').toBe(1)
    expect(engine.indoors.inside(acting), 'never inside').toBeNull()
    // exe: 0x470C70 — the flying state, clip 0x26 (0x470CF5), with no velocity:
    // from the ground it lands at the end of the one frame, and the settle gets it up, clip 10 after
    // 0x26 (0x4714E7).
    one.step(Math.ceil(FRAME_SECONDS / STEP_SECONDS) - 1)
    expect(engine.anim.wornBy(acting).index, 'dropped and getting up').toBe(ANIM.LAND)
    // exe: 0x467C56 — the blow is cause 0 on the acting pig: `Game::EndTurn`.
    one.until('the turn has passed', () => one.game.currentPig !== acting && !engine.battle.aloft(acting))
    // exe: § The press the step after the blast is taken — the IN arm's stilling
    // loses the blast's push (0x46A264; `Pig::OnHit`'s effect arm pushes
    // nothing, 0x470C70 writes no velocity): it lands where it pressed.
    expect(Math.hypot(acting.position.x - stood.x, acting.position.z - stood.z), 'where it stood').toBeLessThan(1)
    expect(engine.indoors.inside(acting), 'got up outside').toBeNull()
    expect(engine.indoors.occupants(MOUNT_ID), 'still counted inside').toBe(1)
    expect(engine.indoors.aboard(MOUNT_ID)).toEqual([acting.id])
  })

  test('…pressed a step later than the window, it is not taken: the blast has ended the turn', { tag: '@nodata' }, () => {
    const one = scene('SHELTER')
    toTheSweep(one)
    // exe: § The press the step after the blast is taken — "a press in a later
    // step comes after the pump has delivered the blast": one exe step, 40 ms,
    // is 2.4 of the engine's (docs/facts/time.md): the third step after the
    // sweep is past it.
    one.step(2)
    press(one)
    one.step()
    expect(one.engine.indoors.occupants(MOUNT_ID)).toBe(0)
    expect(one.engine.battle.climbingIn(one.acting)).toBe(false)
  })

  test('WHEN the door was pressed before the blast THEN the blast does nothing to the climbing pig, and it goes in', { tag: '@nodata' }, () => {
    const one = scene('SHELTER')
    const { engine, acting, heard } = one
    const health = acting.health
    press(one)
    one.step()
    expect(engine.battle.climbingIn(acting), 'climbing').toBe(true)
    one.until('the mine has gone off', () => heard.some((event) => event.kind === 'blasted'), 200)
    // exe: objects/climb-hit.md § When the arm can run — the IN arm raises
    // `[body+0x44]` bit 0 (0x46A3F4) and the sweep leaves the body out
    // (0x406A3F, 0x416867): nothing from that blast, now or later.
    expect(engine.battle.climbingIn(acting), 'the blast came in the climb').toBe(true)
    expect(hurts(heard, acting)).toBe(0)
    expect(acting.health).toBe(health)
    one.until('in', () => engine.indoors.inside(acting) !== null)
    expect(engine.indoors.occupants(MOUNT_ID), 'listed once').toBe(1)
  })
})

test.describe('R2 full for good, and held by the phantom', () => {
  test('WHEN the mount is a big gun THEN it stays full: nobody gets in, that pig included', { tag: '@nodata' }, () => {
    const one = scene('BIG_GUN')
    const { engine, acting } = one
    toTheSweep(one)
    press(one)
    one.step()
    one.until('the turn has passed', () => one.game.currentPig !== acting && !engine.battle.aloft(acting))
    // exe: objects/climb-hit.md § Going in — the door scan's full test counts
    // the node (0x46CA50..0x46CA56) and a BIG_GUN holds one (buildings.md).
    expect(engine.indoors.occupants(MOUNT_ID)).toBe(1)
    expect(engine.indoors.reachable(acting), 'that pig included').toBeNull()
  })

  test('WHEN it is a shelter THEN one place fewer, and the other side is refused while the phantom heads the list', { tag: '@nodata' }, () => {
    const one = scene('SHELTER')
    const { engine, acting, enemy } = one
    expect(engine.indoors.reachable(enemy), 'empty, the other side may go in').not.toBeNull()
    toTheSweep(one)
    press(one)
    one.step()
    // exe: 0x43F910 answers the head pig's team, 0x46CA4B..0x46CA6B refuses the
    // building to another side; the SHELTER holds three (buildings.md).
    expect(engine.indoors.holder(MOUNT_ID)).toBe(0)
    expect(engine.indoors.reachable(enemy), 'refused to the other side').toBeNull()
    expect(engine.indoors.occupants(MOUNT_ID)).toBe(1)
  })
})

test('R3 WHEN the building is destroyed THEN the phantom is put out from wherever it stands', { tag: '@nodata' }, () => {
  const one = scene('SHELTER')
  const { engine, acting } = one
  toTheSweep(one)
  press(one)
  one.step()
  // exe: objects/climb-hit.md § Going in — the finish puts out every listed pig
  // through 0x46A5B0 (0x43F68F), which acts on where the pig is now: on foot, a
  // hop from there (lib/game/wreck.ts, `setOutSpot`).
  expect(engine.indoors.remove(MOUNT_ID)).toEqual([{ pig: acting.id, seated: false, mount: null }])
})

test.describe('R4 the same for a vehicle', () => {
  test('WHEN the mount is a tank THEN it stays full, the phantom on its list', { tag: '@nodata' }, () => {
    const one = scene('TANK')
    const { engine, acting } = one
    toTheSweep(one)
    press(one)
    one.step()
    // exe: objects/climb-hit.md § The vehicle's list afterwards — the vehicle IN
    // arm's adder (0x469FBA) and no remover; the full test counts it against a
    // TANK's capacity of 1 (0x46C7ED..0x46C802).
    expect(engine.indoors.occupants(MOUNT_ID)).toBe(1)
    expect(engine.indoors.inside(acting)).toBeNull()
    one.until('the turn has passed', () => one.game.currentPig !== acting && !engine.battle.aloft(acting))
    expect(engine.indoors.reachable(acting)).toBeNull()
  })

  test('WHEN the phantom heads a carrier\'s list THEN a pig seated in it shows no name plate, and the other side cannot board', { tag: '@nodata' }, () => {
    const one = scene('CARRY')
    const { engine, acting, friend, enemy } = one
    toTheSweep(one)
    press(one)
    one.step()
    const carrier = engine.indoors.all()[0]
    engine.indoors.goIn(friend, carrier, { x: 9000, y: 0, z: 9000, heading: 0 } as never)
    one.step()
    // exe: 0x459BC9..0x459C0D — a pig in state 3 has its plate only when it heads
    // its mount's list; the phantom heads it.
    const seated = engine.snapshot().pigs.find((shot) => shot.id === friend.id)
    expect(seated?.housing).toEqual({ health: expect.any(Number), first: false })
    // exe: 0x46C808..0x46C816 — the vehicle refused to another side.
    expect(engine.indoors.reachable(enemy)).toBeNull()
    expect(engine.indoors.aboard(MOUNT_ID)).toEqual([acting.id, friend.id])
  })
})

test('R6 WHEN a pig is hurt while it climbs out THEN it leaves cleanly, on no list', { tag: '@nodata' }, () => {
  const one = scene('SHELTER', false)
  const { engine, acting, emit } = one
  press(one)
  one.until('in', () => engine.indoors.inside(acting) !== null)
  press(one)
  one.step(4)
  expect(engine.battle.situation().locked, 'leaping out').toBe(true)
  // exe: objects/climb-hit.md § Going in … going out — the OUT arms take the pig
  // off the list on their first frame (0x46A217); the hurt's arm then shoots the
  // door and drops the pig (0x467BBE, 0x470C70), leaving nothing over.
  hurtPig(acting, 1, false, emit)
  expect(engine.battle.aloft(acting), 'cut, dropping').toBe(true)
  expect(engine.indoors.occupants(MOUNT_ID)).toBe(0)
  expect(engine.indoors.inside(acting)).toBeNull()
  one.until('down', () => !engine.battle.aloft(acting))
  expect(engine.indoors.occupants(MOUNT_ID)).toBe(0)
  expect(engine.indoors.inside(acting)).toBeNull()
})

test.describe('R7 the plain-fall route: another pig lands while one climbs in', () => {
  const landOn = (one: Scene, pig: Pig): void =>
    answerPlain(pig, { flying: false, speed: 10, surface: 0 } as never, one.emit)

  test('WHEN another pig lands from a plain fall THEN the climber drops unhurt, gets up, and is inside all the same, counted once; the turn goes on', { tag: '@nodata' }, () => {
    const one = scene('SHELTER', false)
    const { engine, acting, friend, heard } = one
    press(one)
    one.step(GLIDING)
    expect(engine.battle.climbingIn(acting)).toBe(true)
    // exe: objects/climb-thrown.md § The throw — `Pig::Land` runs 0x47D800
    // (0x470B20), which sends the climber in state 0 with bit 0 up to 0x470C70
    // (0x47D9E6): it stops and drops.
    const before = { ...acting.position }
    landOn(one, friend)
    expect(engine.battle.climbingIn(acting), 'back in the physics').toBe(false)
    one.step()
    expect(engine.battle.aloft(acting), 'dropping').toBe(true)
    expect(engine.anim.wornBy(acting).index, 'tumbling').toBe(ANIM.EJECTED)
    // …straight down: the glide's step stops with the carry.
    one.until('down', () => !engine.battle.aloft(acting))
    expect(acting.position.x, 'straight down').toBeCloseTo(before.x, 0)
    expect(acting.position.y, 'on the ground').toBeCloseTo(0, 6)
    expect(engine.indoors.inside(acting)).toBeNull()
    // exe: § The climb goes on — the tumbling clip's repeats are 0xFFFF, so the
    // climb waits as long as the pig flies; then the get-up, clip 10, and the
    // toggle's IN half (0x47CB5B..0x47CB9B).
    one.until('in after all', () => engine.indoors.inside(acting) !== null)
    expect(engine.indoors.occupants(MOUNT_ID), 'counted once').toBe(1)
    expect(hurts(heard, acting), 'unhurt').toBe(0)
    // exe: § The turn — mode 13 lets go once it has landed, and the game is back
    // in mode 6 on the same pig; `Game::EndTurn` is not on the way.
    one.step(10)
    expect(one.game.currentPig).toBe(acting)
    expect(engine.battle.situation().locked, 'free to act again').toBe(false)
  })

  test('…and hurt while it drops, it is the arm instead: outside, and still listed', { tag: '@nodata' }, () => {
    const one = scene('SHELTER', false)
    const { engine, acting, friend, emit } = one
    press(one)
    one.step(GLIDING)
    landOn(one, friend)
    one.step()
    // exe: objects/climb-thrown.md § The climb goes on — "if it is hurt while it
    // flies … it is the arm 0x467BAA of climb-hit.md instead".
    hurtPig(acting, 1, false, emit)
    one.until('down', () => !engine.battle.aloft(acting))
    one.step(60)
    expect(engine.indoors.inside(acting)).toBeNull()
    expect(engine.indoors.occupants(MOUNT_ID)).toBe(1)
  })

  test('…and thrown off a pig it drops on, it is inside all the same', { tag: '@nodata' }, () => {
    const one = scene('SHELTER', false)
    const { engine, acting, friend, heard } = one
    press(one)
    one.step(GLIDING)
    landOn(one, friend)
    // The friend under it: over its head, 320 tall.
    acting.position.y = -340
    engine.battle.view().loco.y = -340
    friend.position = { x: acting.position.x, y: 0, z: acting.position.z }
    heard.length = 0
    one.until('thrown off the head', () => heard.some((event) => event.kind === 'flung' && event.pig === acting.id))
    // exe: objects/climb-thrown.md § The climb goes on, movement/pig-lands-on-pig.md
    // § The throw (0x477807..0x47787F) — it leaves `[pig+0x2FC]` up; the putter-out
    // of a mount is what clears it (0x46A5B0, objects/airship-boarding.md).
    one.until('in after all', () => engine.indoors.inside(acting) !== null)
    expect(engine.indoors.occupants(MOUNT_ID), 'counted once').toBe(1)
  })

  test('UNCHANGED: the climber\'s own landing does not throw it', { tag: '@nodata' }, () => {
    const one = scene('SHELTER', false)
    const { engine, acting } = one
    press(one)
    one.step(10)
    // exe: objects/climb-thrown.md § The fall that runs it — the IN arm clears
    // the climber's own `[pig+0x1FD]` (0x46A292): the faller is another pig.
    landOn(one, acting)
    expect(engine.battle.climbingIn(acting)).toBe(true)
  })
})
