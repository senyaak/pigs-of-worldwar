// PHASE 002 — a blast beside a flying 50 JETPACK or 16 GUIDED MISSILE: the
// push lands in the frame the blast goes off (frame N), and the pack or the
// missile goes off in the frame after it (N + 1), never in the same one. And
// a gas cloud let go beside it does the same with no push (#585).
//
// Headless on the real map data, engine-headless style: no app, no renderer.
// unit/missileSetOff.spec.ts pins what a sweep does to one missile between
// two of its frames; this pins the ENGINE's order — a blast made in a step
// reaches the flying ones only after every projectile has taken that step's
// frame (lib/game/engine.ts, `step`), the seam a pure spec cannot see.
//
// `[exe]` `weapons/fire/blast-push-projectile.md` § What the push does next
// (the disasm repo): the blast's effect is made at the burst, so it is the
// newest object and is updated after every projectile already in flight
// (`effects/child-first-update.md`, 0x4A895A); its sweep's push lands that
// frame; the next world update steps the physics (0x4A8945) and then the pump
// delivers the contact to the projectile's handler 0x4381F0 (0x4A8955), which
// sets it off (state 6), and it bursts where that step left it.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine, STEP_SECONDS } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import { give } from '../../src/lib/game/inventory'
import { GUIDED_EFFECT_ID, JETPACK_EFFECT_ID } from '../../src/lib/game/blast'
import { burstPoint } from '../../src/lib/game/burstPoint'
import { sweepPush } from '../../src/lib/game/blastSweep'
import type { Sweep } from '../../src/lib/game/blastSweep'
import { SKILL } from '../../src/lib/game/skills'
import type { Game, Pig } from '../../src/lib/game/game'

/** What a pig holds. */
type Skill = NonNullable<Pig['holding']>

/** ESTU's hillside, e2e/002/jetpack.spec.ts's own spot — open ground. */
const FROM = { x: 6400, z: -8600 }

interface Built {
  engine: Engine
  heard: BattleEvent[]
}

/** ESTU with the first pig's turn begun, `skill` in its hand, warped to
 * `FROM` and settled. One seed, so two of them step alike. */
const battle = async (skill: Skill): Promise<Built> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, 'ESTU.PMG'))
  const read = await loadMapObjects(path.join(maps, 'ESTU.POG'))
  const art = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const objects = fielded(read.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game: Game = musterGame({
    squads: mapSquads(objects, nations(await loadGameText(GAME_DIR, 'fetext')), []),
    map: 'ESTU',
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrain.blocks,
      terrainArt: terrain.textures,
      objects,
      clips: await loadClips(chars),
      skeleton: art.skeleton,
      map: 'ESTU',
      parachutes: false
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus
  })
  while (engine.dropIn.running()) engine.update(STEP_SECONDS)
  game.cutTurnStart()
  const pig: Pig = game.currentPig
  give(pig.carrying, skill, 1)
  pig.holding = skill
  engine.battle.warp(FROM.x, FROM.z, 0)
  // The getting-it-out clip, and the pig settled where it was put. Sixty
  // steps are a second, and 16's draw is longer: a press inside it is lost
  // (exe: weapons/fire/may-act.md, 0x467A92..0x467AA2).
  for (let frame = 0; frame < 60 || engine.battle.view().readying > 0; frame++) engine.update(STEP_SECONDS)
  return { engine, heard }
}

/** Step until `done`, no more than `limit` steps. */
const stepUntil = (engine: Engine, done: () => boolean, limit: number): void => {
  for (let steps = 0; !done() && steps < limit; steps++) engine.update(STEP_SECONDS)
}

/** One press of FIRE, the way the input layer hands it over. */
const press = (engine: Engine): void => {
  engine.battle.setFiring(true, true)
  engine.update(STEP_SECONDS)
  engine.battle.setFiring(false, false)
}

/** Where a flying one is, and its velocity, a distance a frame. */
interface Flight {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
}

/** A flying projectile a blast sets off: how it is put in the air, and how it
 * is read. */
interface Rig {
  name: string
  skill: Skill
  effect: Sweep['effect']
  now(engine: Engine): Flight | null
}

const flightOf = (one: Flight | null): Flight | null =>
  one === null ? null : { x: one.x, y: one.y, z: one.z, vx: one.vx, vy: one.vy, vz: one.vz }

const RIGS: Rig[] = [
  { name: 'the jetpack', skill: SKILL.JETPACK, effect: JETPACK_EFFECT_ID, now: (engine) => flightOf(engine.jetpack.state().pack) },
  { name: 'the guided missile', skill: SKILL.GUIDED_MISSILE, effect: GUIDED_EFFECT_ID, now: (engine) => flightOf(engine.guided.state().missile) }
]

/** The press, and the flight under way: 30 steps after it leaves. */
const launched = async (rig: Rig): Promise<Built> => {
  const built = await battle(rig.skill)
  press(built.engine)
  stepUntil(built.engine, () => rig.now(built.engine) !== null, 240)
  expect(rig.now(built.engine), `${rig.name} never left`).not.toBeNull()
  stepUntil(built.engine, () => false, 30)
  return built
}

/** One engine step, and the blasts it announced. */
const stepHeard = ({ engine, heard }: Built): Extract<BattleEvent, { kind: 'blasted' }>[] => {
  const from = heard.length
  engine.update(STEP_SECONDS)
  return heard.slice(from).flatMap((event) => (event.kind === 'blasted' ? [event] : []))
}

test.beforeEach(() => {
  test.skip(!existsSync(path.join(GAME_DIR, 'warhogs_.exe')), `no game install at ${GAME_DIR}`)
})

for (const rig of RIGS) {
  test(`#587 R1 a blast beside ${rig.name} pushes it in that frame and sets it off the frame after`, async () => {
    // Two battles off one seed and one set of inputs step alike: the first is
    // the control, which says in which of the engine's steps (60 a second) the
    // flying one takes its own frames (25 a second), and what it does with no
    // blast.
    const control = await launched(rig)
    const at = rig.now(control.engine)
    if (at === null) throw new Error(`${rig.name} is gone before the blast`)
    const steps: Flight[] = []
    for (let k = 0; k < 8; k++) {
      control.engine.update(STEP_SECONDS)
      const now = rig.now(control.engine)
      if (now === null) throw new Error(`${rig.name} went off on its own`)
      steps.push(now)
    }
    /** Whether the control's step `k + 1` took one of its frames. */
    const moved = (k: number): boolean => {
      const was = k === 0 ? at : steps[k - 1]
      return steps[k].x !== was.x || steps[k].y !== was.y || steps[k].z !== was.z
    }
    // The blast goes off in a step in which the flying one takes a frame of
    // its own (frame N), and its next frame (N + 1) comes some steps later.
    const n = [1, 2, 3].find(moved)
    if (n === undefined) throw new Error(`${rig.name} took no frame in three steps`)
    const next = [n + 1, n + 2, n + 3].find(moved)
    if (next === undefined) throw new Error(`${rig.name} took no frame after its frame N`)

    const built = await launched(rig)
    const { engine } = built
    expect(rig.now(engine), 'the two battles do not step alike').toEqual(at)
    for (let k = 0; k < n; k++) {
      expect(stepHeard(built)).toHaveLength(0)
      expect(rig.now(engine)).toEqual(steps[k])
    }
    // A GRENADE beside it, 300 across and 300 under it, with no speed, whose
    // fuse runs out in the next step: its blast sweeps it there.
    const from = steps[n - 1]
    const lob = engine.grenades.drop(SKILL.GRENADE, { x: from.x - 300, y: from.y + 300, z: from.z }, 0, 0, 0)
    if (lob === null) throw new Error('no grenade to drop')
    lob.fuse = STEP_SECONDS / 2

    // Frame N: the grenade bursts; the flying one takes its own frame as it
    // would with no blast, then the push on top of it, and does NOT go off.
    // exe: weapons/fire/blast-push-projectile.md § What the push does next —
    // the effect is updated after every projectile already in flight
    // (effects/child-first-update.md, 0x4A895A), and its sweep's push lands
    // that frame (0x40A41A..0x40A468).
    const frameN = stepHeard(built)
    const grenade = frameN.filter((event) => event.effect !== rig.effect)
    expect(grenade, 'the grenade did not burst in frame N').toHaveLength(1)
    expect(frameN.filter((event) => event.effect === rig.effect), `${rig.name} went off in frame N`).toHaveLength(0)
    const pushed = rig.now(engine)
    if (pushed === null) throw new Error(`${rig.name} is gone in frame N`)
    const own = steps[n]
    expect({ x: pushed.x, y: pushed.y, z: pushed.z }).toEqual({ x: own.x, y: own.y, z: own.z })
    // exe: weapons/fire/blast-push-projectile.md, 0x40A500 — the push the
    // sweep adds, over the mass 30 (0x4321D7), where the frame left it.
    const push = sweepPush(grenade[0], pushed)
    expect(Math.hypot(push.vx, push.vy, push.vz), 'the sweep did not reach it').toBeGreaterThan(0)
    expect(pushed.vx).toBeCloseTo(own.vx + push.vx, 6)
    expect(pushed.vy).toBeCloseTo(own.vy + push.vy, 6)
    expect(pushed.vz).toBeCloseTo(own.vz + push.vz, 6)

    // Frame N + 1: the step moves it along its pushed velocity (0x4A8945, the
    // integrator 0x410DE0), the pump delivers the blast's contact, state 6
    // (0x4A8955; 0x4383F6 → 0x43845C for the pack, 0x438481 for the
    // missile), and it bursts there.
    for (let k = n + 1; k < next; k++) {
      expect(stepHeard(built), `${rig.name} went off between its frames`).toHaveLength(0)
    }
    const after = stepHeard(built).filter((event) => event.effect === rig.effect)
    expect(after, `${rig.name} did not go off in frame N + 1`).toHaveLength(1)
    // exe: weapons/fire/blast-push-projectile.md § Where the blast is centred, 0x432862..0x4328A8:
    // the burst is that point made whole (lib/game/burstPoint.ts).
    const there = burstPoint({ x: pushed.x + pushed.vx, y: pushed.y + pushed.vy, z: pushed.z + pushed.vz })
    expect(after[0].at.x).toBeCloseTo(there.x, 6)
    expect(after[0].at.y).toBeCloseTo(there.y, 6)
    expect(after[0].at.z).toBeCloseTo(there.z, 6)
    expect(rig.now(engine)).toBeNull()
  })
}

for (const rig of RIGS) {
  test(`#585 R1 a gas canister popping beside ${rig.name} sets it off the frame after, with no push`, async () => {
    // The control, as above: in which steps the flying one takes its frames,
    // and what it does with no cloud.
    const control = await launched(rig)
    const at = rig.now(control.engine)
    if (at === null) throw new Error(`${rig.name} is gone before the cloud`)
    const steps: Flight[] = []
    for (let k = 0; k < 8; k++) {
      control.engine.update(STEP_SECONDS)
      const now = rig.now(control.engine)
      if (now === null) throw new Error(`${rig.name} went off on its own`)
      steps.push(now)
    }
    const moved = (k: number): boolean => {
      const was = k === 0 ? at : steps[k - 1]
      return steps[k].x !== was.x || steps[k].y !== was.y || steps[k].z !== was.z
    }
    const n = [1, 2, 3].find(moved)
    if (n === undefined) throw new Error(`${rig.name} took no frame in three steps`)
    const next = [n + 1, n + 2, n + 3].find(moved)
    if (next === undefined) throw new Error(`${rig.name} took no frame after its frame N`)

    const built = await launched(rig)
    const { engine, heard } = built
    expect(rig.now(engine), 'the two battles do not step alike').toEqual(at)
    for (let k = 0; k < n; k++) {
      expect(stepHeard(built)).toHaveLength(0)
      expect(rig.now(engine)).toEqual(steps[k])
    }
    // A POISON canister 300 across from it, level, with no speed, whose fuse
    // runs out in the next step: its pop lets one last cloud go there.
    // exe: weapons/gas.md § The stream — the pop is one more 0x5E off the
    // canister's own row, radius 512, and no blast (0x432d83).
    const from = steps[n - 1]
    const lob = engine.grenades.drop(SKILL.POISON_GAS, { x: from.x - 300, y: from.y, z: from.z }, 0, 0, 0)
    if (lob === null) throw new Error('no canister to drop')
    lob.fuse = STEP_SECONDS / 2

    // Frame N: the cloud goes; the flying one takes its own frame exactly as
    // with no cloud, and is not pushed: a gas phantom's push gate is shut
    // (weapons/projectile-contacts.md § Meeting a blast; `[ph+0x51]` 0,
    // 0x40A30E).
    const puffs = heard.length
    const frameN = stepHeard(built)
    expect(frameN.filter((event) => event.effect === rig.effect), `${rig.name} went off in frame N`).toHaveLength(0)
    const clouds = heard.slice(puffs).flatMap((event) => (event.kind === 'gasPuffed' ? [event] : []))
    expect(clouds, 'the canister let no cloud go in frame N').toHaveLength(1)
    expect(clouds[0].radius).toBe(512)
    expect(rig.now(engine)).toEqual(steps[n])

    // Frame N + 1: the pump delivers the cloud's contact, state 6 (0x4A8955;
    // 0x4383F6 → 0x43845C for the pack, 0x438481 for the missile), and it
    // bursts one frame along its own velocity.
    for (let k = n + 1; k < next; k++) {
      expect(
        stepHeard(built).filter((event) => event.effect === rig.effect),
        `${rig.name} went off between its frames`
      ).toHaveLength(0)
    }
    const own = steps[n]
    const after = stepHeard(built).filter((event) => event.effect === rig.effect)
    expect(after, `${rig.name} did not go off in frame N + 1`).toHaveLength(1)
    // exe: weapons/fire/blast-push-projectile.md § Where the blast is centred, 0x432862..0x4328A8:
    // the burst is that point made whole (lib/game/burstPoint.ts).
    const there = burstPoint({ x: own.x + own.vx, y: own.y + own.vy, z: own.z + own.vz })
    expect(after[0].at.x).toBeCloseTo(there.x, 6)
    expect(after[0].at.y).toBeCloseTo(there.y, 6)
    expect(after[0].at.z).toBeCloseTo(there.z, 6)
    expect(rig.now(engine)).toBeNull()
  })
}
