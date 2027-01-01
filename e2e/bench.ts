// THE BENCH — a skill fired at a dummy through the real attack, and what came of
// it: the proving ground's automated half (docs/facts/proving-ground.md, docs/testing.md).
//
// The real map and the real engine with nothing else up, built the way the app
// builds them (e2e/000/proving-ground-headless.spec.ts): `loadProvingGround` →
// `musterGame` → `createEngine`. The skill goes into the hand of the player's own
// pig and the fire key goes down through `battle.setFiring`, which is the door
// the keys use (input/battleInput.ts), so the whole ladder, the fuse and the
// muzzle off a posed bone are the game's own. What is read is the bus, the same
// events the presentation reads.
//
// `openBench` and its verbs are for every bench; `fireAtDummy` is the guns' report
// on top of them, and a bench's own report otherwise lives in its spec.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'

import { GAME_DIR } from './launch'
import { loadClips, loadGameText, loadModel } from '../src/main/assets'
import { loadProvingGround } from '../src/main/provingGround'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { bodyExtent } from '../src/lib/game/body'
import { STEP_SECONDS, buildQuery, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import type { Game, Pig } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import { restingY } from '../src/lib/game/locomotion'
import { fielded, mapSquads, musterGame } from '../src/lib/game/muster'
import type { Point } from '../src/lib/game/pose'
import type { Shot } from '../src/lib/game/projectile'
import { PROVING_GROUND } from '../src/lib/game/provingGround'
import { nations } from '../src/lib/game/teams'

/** The default dress (three/soldiers.ts); the engine wants the measurement. */
const GRUNT = 'pcgru_me'
/** A sequence is given this many engine steps before the bench calls it stuck:
 * a whole minute, which the longest flight on the bench never comes near. */
const STEP_CAP = 60 * 60
/** Rounds in the hand: the bench is about what one press does, never about
 * running out. */
const ROUNDS_IN_HAND = 9
/** Where a dummy goes to be out of the line of fire: beside the strip, and short
 * of the pond (lib/game/provingTerrain.ts). */
export const OFF_THE_LINE_Z = -1500

/** A skill, as a pig holds it. */
type Skill = NonNullable<Pig['holding']>

export const benchInstalled = (): boolean => existsSync(path.join(GAME_DIR, 'warhogs_.exe'))

export interface Bench {
  engine: Engine
  game: Game
  /** Everything the bus said since the battle was built. */
  heard: BattleEvent[]
  /** The battle's bus, for a report that has to read the battle at the moment
   * an event is said rather than after the step. */
  bus: BattleBus
  /** The player's own pig, at the head of the strip, its turn running. */
  pig: Pig
  /** The second side, nearest first (`DUMMIES_AT`, lib/game/provingGround.ts). */
  dummies: Pig[]
}

/** What does not change from one battle to the next: read off the install once a
 * worker, since it is the battle that has to be fresh each time. */
const load = async () => {
  const chars = path.join(GAME_DIR, 'Chars')
  const map = await loadProvingGround((relPath) => path.join(GAME_DIR, relPath))
  return {
    map,
    clips: await loadClips(chars),
    teams: nations(await loadGameText(GAME_DIR, 'fetext')),
    art: await loadModel(path.join(chars, 'british.mad'), GRUNT)
  }
}
let loaded: ReturnType<typeof load> | null = null

/** A fresh battle on the proving ground, on the player's turn, off a fixed seed. A
 * network game's has sights that hold still (exe: 0x47FC21). */
export async function openBench({ networkGame = false }: { networkGame?: boolean } = {}): Promise<Bench> {
  loaded ??= load()
  const { map, clips, teams, art } = await loaded
  const { blocks, textures } = map.terrain
  const objects = fielded(map.objects.objects)
  const query = buildQuery(blocks, textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map: PROVING_GROUND,
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks,
      terrainArt: textures,
      objects,
      clips,
      skeleton: art.skeleton,
      map: PROVING_GROUND,
      parachutes: true
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus,
    // The app's own sides (three/battle.ts): everyone but side 0 is the machine's.
    computer: (side) => side > 0,
    networkGame
  })
  // The turn's first step puts the first card up, and the card is what is cut.
  engine.update(STEP_SECONDS)
  game.cutTurnStart()
  return { engine, game, heard, bus, pig: game.players[0].pigs[0], dummies: game.players[1].pigs }
}

/** Step until `done`; a sequence that never gets there fails here, with `what`. */
export function stepUntil({ engine }: Bench, done: () => boolean, what: string, each: () => void = () => {}): void {
  let steps = 0
  while (!done()) {
    expect(steps++, what).toBeLessThan(STEP_CAP)
    engine.update(STEP_SECONDS)
    each()
  }
}

/** The skill in the pig's hand and the weapon up: the press is not answered while
 * it is still being readied. */
export function inHand(bench: Bench, skill: Skill): void {
  const { engine, pig } = bench
  give(pig.carrying, skill, ROUNDS_IN_HAND)
  pig.holding = skill
  engine.update(STEP_SECONDS)
  stepUntil(bench, () => engine.battle.view().readying <= 0, 'the weapon comes up')
}

/** One press of the fire key and its release, the way the keys make it. */
export function pressFire({ engine }: Bench): void {
  engine.battle.setFiring(true, true)
  engine.update(STEP_SECONDS)
  engine.battle.setFiring(false, false)
}

/** Stand a dummy at (x, z) on the ground there. */
export function standAt({ engine }: Bench, dummy: Pig, x: number, z: number): void {
  dummy.position = { x, y: restingY(engine.query, x, z), z }
}

/** How far this spot is from the nearest of what goes off, as a blast's sweep reaches a
 * pig over flat ground: the farther of the two along the world's axes.
 * exe: movement/box-sphere.md § What the player sees, 0x404200 — a square. */
const nearest = (from: Point[], x: number, z: number): number =>
  Math.min(...from.map((at) => Math.max(Math.abs(x - at.x), Math.abs(z - at.z))))

/**
 * Stand a dummy off to one side of `end`, as far along z as keeps it
 * this far from the nearest of `from`, on whatever ground is there: how a bench puts
 * one just inside a blast's rim and one just outside it.
 */
export function standOff(bench: Bench, dummy: Pig, from: Point[], end: Point, side: number, distance: number): void {
  const away = (off: number): number => nearest(from, end.x, end.z + side * off)
  let off = 0
  while (away(off + 1) <= distance) off += 1
  standAt(bench, dummy, end.x, end.z + side * off)
}

const firedAny = (heard: BattleEvent[]): boolean => heard.some((event) => event.kind === 'fired')

/** A straight line in the world: where a press's rounds left from and the way
 * they went, as a unit vector. */
interface Line {
  x: number
  y: number
  z: number
  ux: number
  uz: number
}

/** A battle with no dummy in the way: what one press looses and how far it goes
 * before it starts to fall. */
async function flightOf(skill: Skill): Promise<{ rounds: number; reach: number; line: Line }> {
  const bench = await openBench()
  const { engine, heard, pig, dummies } = bench
  for (const dummy of dummies) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
  inHand(bench, skill)
  // The way it faces as the key goes down, before a burst turns it.
  const facing = { x: Math.sin(pig.heading), z: Math.cos(pig.heading) }
  pressFire(bench)

  let line: Line | null = null
  /** How nearly that line runs the way the press faced: 1 is dead along it. */
  let straightest = -Infinity
  /** Where every round that flew left from, by its id: a burst's rounds leave
   * over many frames, each from wherever the muzzle is by then. */
  const left = new Map<Shot['id'], Point>()
  /** The furthest from there a round got within its life, which is how far it
   * flies straight (lib/game/roundFlight.ts). */
  let reach = 0
  stepUntil(
    bench,
    () => firedAny(heard) && !engine.shots.busy(),
    `skill ${skill} goes off and its rounds come down`,
    () => {
      const live = engine.shots.live()
      const fresh = live.filter((shot) => !left.has(shot.id))
      for (const shot of live) {
        // Back along its own flight to where it left: `age` is in the exe's frames.
        const ago = shot.age * FRAME_SECONDS
        const from = left.get(shot.id) ?? { x: shot.x - shot.vx * ago, y: shot.y - shot.vy * ago, z: shot.z - shot.vz * ago }
        left.set(shot.id, from)
        if (shot.age <= shot.life + 1e-6) reach = Math.max(reach, Math.hypot(shot.x - from.x, shot.y - from.y, shot.z - from.z))
      }
      if (fresh.length === 0) return
      // Back along its own flight to where it left: `age` is in the exe's frames.
      const [first] = fresh
      const back = first.age * FRAME_SECONDS
      // A fan's jitter goes either side, so its middle is the line of the sights.
      const vx = fresh.reduce((sum, shot) => sum + shot.vx, 0)
      const vz = fresh.reduce((sum, shot) => sum + shot.vz, 0)
      const flat = Math.hypot(vx, vz)
      // A burst that sweeps its shooter puts its rounds to both sides of where the
      // press faced (`weapons/fire/burst.md`): the line is the round's that went
      // straight on, and the first round's of a gun that turns nobody.
      const straight = (vx * facing.x + vz * facing.z) / flat
      if (straight <= straightest + 1e-9) return
      straightest = straight
      line = {
        x: first.x - first.vx * back,
        y: first.y - first.vy * back,
        z: first.z - first.vz * back,
        ux: vx / flat,
        uz: vz / flat
      }
    }
  )
  if (line === null) throw new Error(`skill ${skill} loosed nothing that flew`)
  const landed = heard.flatMap((event) => (event.kind === 'shotLanded' ? [event] : []))
  return { rounds: landed.length, reach, line }
}

/** A battle with the nearest dummy on that line, at its own distance down the
 * strip, and the rest out of the way: what the press did to it. */
async function blowOf(skill: Skill, line: Line): Promise<Omit<GunReport, 'rounds' | 'reach'>> {
  const bench = await openBench()
  const { engine, heard, dummies } = bench
  const [target, ...others] = dummies
  for (const dummy of others) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
  const along = (target.position.x - line.x) * line.ux + (target.position.z - line.z) * line.uz
  standAt(bench, target, line.x + line.ux * along, line.z + line.uz * along)
  const healthy = target.health
  /** What each throw put on top of the speed the dummy already had. The bus says
   * `flung` before the throw lands on the body (lib/game/battle/flight.ts
   * `fling`), so the body's motion read then is the speed it had. */
  const knock: number[] = []
  const thrown: number[] = []
  const unhear = bench.bus.on((event) => {
    if (event.kind !== 'flung' || event.pig !== target.id) return
    const had = engine.battle.motion(target)
    knock.push(Math.hypot(event.vx - had.vx, event.vy - had.vy, event.vz - had.vz) / fromExeSpeed(1))
    thrown.push(Math.hypot(event.vx, event.vy, event.vz) / fromExeSpeed(1))
  })
  inHand(bench, skill)
  pressFire(bench)
  stepUntil(
    bench,
    () => firedAny(heard) && !engine.shots.busy(),
    `skill ${skill} goes off and its rounds come down`
  )
  unhear()
  return {
    damage: heard.flatMap((event) =>
      event.kind === 'damaged' && event.pig === target.id ? [event.amount] : []
    ),
    knock,
    thrown,
    lost: healthy - target.health
  }
}

/** What one press of a gun came to. */
export interface GunReport {
  /** How many rounds that one press loosed. */
  rounds: number
  /** How far a round flies straight, before its life is up and it falls, in world
   * units: an exe unit a frame is one of these a frame, so this is the exe's
   * speed × its life, or less where the map's edge ends it first. */
  reach: number
  /** Each round's points off the dummy, in the order they landed, a round that
   * took none leaving no entry. */
  damage: number[]
  /** The points the dummy is down at the end: `damage` as its health has it. */
  lost: number
  /** What each round's knock ADDED to the speed the dummy had when it landed, in
   * exe units a frame: the exe's knock is an add (0x4A9260). */
  knock: number[]
  /** …and the speed each throw left the dummy with, the adds summed onto its
   * flight. */
  thrown: number[]
}

/** Fire this gun down the strip at a dummy, once to see its reach and once at the
 * dummy. Two battles on one seed, so both presses are the same press. */
export async function fireAtDummy(skill: Skill): Promise<GunReport> {
  const { rounds, reach, line } = await flightOf(skill)
  return { rounds, reach, ...(await blowOf(skill, line)) }
}
