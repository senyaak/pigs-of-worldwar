// PHASE 002 (domain) — WHAT CAMERA MODE 3 LOOKS AT: the point the battle hands
// the turn end's camera for the pig it is on (lib/game/battle/view.ts,
// `visited`), and the cut that comes of it. In a whole headless engine on flat
// fixture ground; the camera's own arithmetic is unit/passCamera.spec.ts.
//
// `[exe]`, the disasm repo: the camera reads the subject's BODY
// (`damage/dying-camera.md` § The cut, 0x4A1AB9..0x4A1C7F). A pig's stands 160
// over the ground under it whatever the pig does (`movement/collision-box.md`
// § Where the box stands, 0x479860), and one inside a vehicle or a building is
// put at the mount's own (`damage/dying-inside.md` § Where the body is, and that
// it sleeps, 0x440124..0x44018D, 0x49A5F2..0x49A64D).

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig } from '../src/lib/game/health'
import { createLocomotion } from '../src/lib/game/locomotion'
import { openPassCamera } from '../src/lib/game/passCamera'
import type { Visited } from '../src/lib/game/passCamera'
import { terrain, terrainBlocks } from './fixture'

/** How far a drawn pig's model origin, its hip, is over its feet (measured in
 * the battle; lib/game/body.ts): the point the camera is NOT on. */
const BODY = { footOffset: 133.5 }

const CLIPS = Array.from({ length: 128 }, () => ({ frameCount: 40, rotations: new Float32Array(40 * 15 * 3) }))

/** Every shipped vehicle record's box is 384 high, a TANK's 640 by 384; a
 * SHELTER's 832 by 384 by 640 (measured over the 61 POGs' records). */
const MOUNT_HIGH = 384
/** Where the one mount of a scene stands, on the ground. */
const MOUNT_X = 6000

const mount = (name: 'TANK' | 'SHELTER'): MapObject =>
  ({
    id: 1,
    name,
    x: MOUNT_X,
    y: MOUNT_HIGH / 2,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: name === 'TANK' ? { x: 640, y: MOUNT_HIGH, z: 384 } : { x: 832, y: MOUNT_HIGH, z: 640 },
    contents: null,
    fields: []
  }) as unknown as MapObject

interface Scene {
  game: Game
  engine: Engine
  bus: BattleBus
  /** The pig the turn's end is to look at, of the acting side but not acting. */
  pig: Pig
}

const PIG_AT = { x: 1500, z: -700 }

const scene = (objects: MapObject[] = []): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['able', 'baker'] },
      { name: 'B', pigNames: ['charlie'] }
    ],
    spawns: [
      { x: 9000, z: 9000, heading: 0, body: BODY },
      { ...PIG_AT, heading: 0, body: BODY },
      { x: -9000, z: -9000, heading: 0, body: BODY }
    ]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  const bus = createBus()
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: CLIPS, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => false
  })
  engine.update(STEP_SECONDS)
  return { game, engine, bus, pig: game.players[0].pigs[1] }
}

/** The pig left on `health` points, and the turn run out: what mode 3 is handed
 * first. */
const visit = ({ game, engine, bus, pig }: Scene, health: number): Visited => {
  const amount = pig.health - health
  hurtPig(pig, amount, false, bus.emit)
  bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  for (let at = 0; at < 20 / STEP_SECONDS; at++) {
    engine.update(STEP_SECONDS)
    const { visited } = engine.snapshot()
    if (visited !== null) return visited
  }
  throw new Error('the camera never went to the pig')
}

for (const [how, health, fallen] of [
  ['dying', 0, true],
  ['badly hurt', 10, false]
] as const) {
  test(`#1425 R2 WHEN mode 3 cuts to a ${how} pig THEN it looks at the middle of its body, 160 over the ground`, { tag: '@nodata' }, () => {
    const one = scene()
    const visited = visit(one, health)
    expect(visited.pig).toBe(one.pig.id)
    expect(visited.fallen).toBe(fallen)
    // exe: damage/dying-camera.md § The cut — aimed at the body (0x44E8E0 at
    // 0x4A1C11), which stands 160 over the ground (0x479860).
    expect(visited.body).toEqual({ x: PIG_AT.x, y: 160, z: PIG_AT.z })
    // exe: the same section — "1000 out in front of the pig, 768 up, looking
    // 31.3° down".
    const cut = openPassCamera(visited, () => 0, 0)
    expect(cut.camera.y).toBe(768)
    expect(((4096 - cut.pitch) * 360) / 4096).toBeCloseTo(31.3, 1)
  })
}

for (const [name, up, seat] of [
  // exe: objects/vehicle-collision.md § Setting the hull down, 0x49E720 — a
  // hull's body is half its depth of 192, 96, over the ground it stands on.
  ['TANK', 96, '0x49A5F2..0x49A64D'],
  // exe: 0x440124..0x44018D — the building's own body, the record's stored
  // centre: half its height over the ground here.
  ['SHELTER', MOUNT_HIGH / 2, '0x440124..0x44018D']
] as const) {
  test(`#1425 R2 WHEN the pig sits in a ${name} THEN it looks at the mount's middle, where ${seat} seats it`, { tag: '@nodata' }, () => {
    const one = scene([mount(name)])
    const { engine, pig } = one
    const footing = createLocomotion(terrain(() => 0), pig.position.x, pig.position.z, pig.heading)
    engine.indoors.seat(pig, engine.indoors.all()[0], footing)
    // A pig inside is out of every sweep; what brings it this low in there is
    // the poison at the top of its own turn (exe: damage/dying-inside.md § How a
    // pig inside dies, 0x470413..0x47041E).
    const visited = visit(one, 10)
    expect(engine.indoors.inside(pig), 'still inside').not.toBeNull()
    expect(visited.body).toEqual({ x: MOUNT_X, y: up, z: 0 })
  })
}
