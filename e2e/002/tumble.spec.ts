// PHASE 002 — A BLAST THROWS PIGS.
//
// Play: "мины не отбрасывают — как и тнт", and then "также мины и думаю гранаты
// тоже не отбрасывают — так что это общая проблемма." One cause for all three:
// this engine had a single locomotion state, the acting pig's, so there was
// nowhere to put a velocity for anybody else (lib/game/tumble.ts).
//
// Pure. What is asserted is the flight itself — a pig NOBODY is driving leaving
// the ground, coming down somewhere else, and the turn refusing to end while it
// is up.

import { expect, test } from '../app'
import { NO_POSE } from '../../src/lib/game/pose'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR } from '../launch'
import { parsePmg, TILE_MINE, TILE_STEP } from '../../src/lib/formats/pmg'
import { sweepFalloff } from '../../src/lib/game/blastPush'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { createMines } from '../../src/lib/game/mines'
import { MINE_BLAST, MINE_DAMAGE, MINE_FORCE, TrippedBy } from '../../src/lib/game/trippedMine'
import { DAMAGE_UNIT } from '../../src/lib/game/projectile'
import { PIG_MASS, burst, flingSpeed } from '../../src/lib/game/blast'
import { PITCH, createTumbles, flingVelocity } from '../../src/lib/game/tumble'
import { NO_OBSTACLES, withPigs } from '../../src/lib/game/obstacles'
import { catchesPig } from '../../src/lib/game/blastCatch'
import { blastReach, lobOf } from '../../src/lib/game/grenade'
import { fromExeSpeed } from '../../src/lib/game/ballistics'
import { Game } from '../../src/lib/game/game'
import { DEFAULT_SEED, seeded } from '../../src/lib/game/random'
import type { Pig } from '../../src/lib/game/game'
import { NO_BODY } from '../../src/lib/game/body'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { NO_SHELLS } from '../../unit/mineWorld'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

const STEP = 1 / 60

const campQuery = (): TerrainQuery =>
  new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))

/** The first mine-flagged tile CAMP has, as a point on the ground. */
function firstMine(): { x: number; z: number } {
  const blocks = parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG')))
  for (const block of blocks) {
    for (let i = 0; i < block.tiles.length; i++) {
      if ((block.tiles[i].type & TILE_MINE) === 0) continue
      return {
        x: block.x + (i % 4) * TILE_STEP + TILE_STEP / 2,
        z: block.z + Math.floor(i / 4) * TILE_STEP + TILE_STEP / 2
      }
    }
  }
  throw new Error('CAMP has no minefield')
}

/**
 * Two pigs of one squad on the minefield, `apart` units apart in x, and the
 * mines wired to throw them.
 *
 * The second pig is what the fling is really about: it is nobody's turn, nothing
 * drives it, and before `tumble` there was no state in the engine that could
 * have moved it.
 *
 * **The second pig stands on the map's side of the first, and that matters.**
 * CAMP's first mine is at x −12032, 256 inside the line at −12288. A throw towards
 * −x carries a pig over the line, onto the rising wall ring beyond it, and back off
 * that slope (`docs/facts/map-limit.md`), so a spec about how far a throw goes
 * throws towards +x, where there is ground to land on.
 */
function fielded(apart: number): {
  game: Game
  heard: BattleEvent[]
  mines: ReturnType<typeof createMines>
  tumbles: ReturnType<typeof createTumbles>
  query: TerrainQuery
  pigs: () => Pig[]
} {
  const at = firstMine()
  const query = campQuery()
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby', 'Percy'] }],
    spawns: [
      { x: at.x, z: at.z, y: query.height(at.x, at.z), body: NO_BODY },
      { x: at.x + apart, z: at.z, y: query.height(at.x + apart, at.z), body: NO_BODY }
    ]
  })
  const pigs = (): Pig[] => game.players.flatMap((player) => player.pigs)
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const tumbles = createTumbles(
    {
      query,
      pigs,
      obstacles: NO_OBSTACLES,
      // The battle's own seam: a flight's touch on a mine tile sets it off
      // (lib/game/mineContact.ts). The mines are built below.
      mines: { tread: (x, z, by) => mines.tread(x, z, by) },
      training: true,
      random: seeded(DEFAULT_SEED)
    },
    bus.emit
  )
  const mines = createMines(
    {
      ...NO_SHELLS,
      pigs,
      targets: [],
      present: () => true,
      training: true,
      query,
      // A pure spec draws nobody, so a charge falls back on the feet
      // (lib/game/mines.ts, `lay`).
      pose: NO_POSE,
      random: () => 0,
      // Every pig here is a pig nobody is driving, which is the whole case this
      // spec is about — the battle's own seam sends the ACTING one to `loco`
      // instead (lib/game/battle.ts `fling`).
      fling: (pig, velocity) => tumbles.fling(pig, velocity)
    },
    bus.emit
  )
  return { game, heard, mines, tumbles, query, pigs }
}

test('the MELEE throws 45° UP along its bearing — the exe\'s own pitch', () => {
  // `0x4a9100(speed, 0x200, bearing, 0)` at every DECODED site that throws a
  // pig about — the melee's knockback, one body shoving another — and 0x200
  // of 4096 is 45°. A BLAST does not use this: its push is the force
  // builder's, across along the bearing and up twice as hard, pinned in
  // unit/blast.spec.ts (lib/game/blast.ts `blastThrow`).
  expect(PITCH).toBeCloseTo(Math.PI / 4, 10)

  const speed = fromExeSpeed(0x40)
  const up = flingVelocity(speed, 0)
  // Up is −Y, and at 45° the climb and the run are the same number.
  expect(up.vy).toBeLessThan(0)
  expect(Math.hypot(up.vx, up.vz)).toBeCloseTo(-up.vy, 6)
  expect(Math.hypot(up.vx, up.vy, up.vz)).toBeCloseTo(speed, 6)
  // Bearing 0 faces +Z, which is the convention the walk and the jump's own
  // push already use.
  expect(up.vz).toBeGreaterThan(0)
  expect(up.vx).toBeCloseTo(0, 6)
  const east = flingVelocity(speed, Math.PI / 2)
  expect(east.vx).toBeGreaterThan(0)
  expect(east.vz).toBeCloseTo(0, 6)

  // …and how HARD: **the row's own FORCE over the body's MASS**, which is the
  // exe's arithmetic (0x40A500) and not this repo's any more. The model it
  // replaced was `6 × the damage in points`, and play measured that in the
  // one unit that shows: "граната откидывает через чур далеко, раза в 3-4
  // дальше чем надо". A throw is ballistic, so the distance goes as the
  // SQUARE of the launch speed — 180 against 86.7 is 4.3 times the ground.
  expect(PIG_MASS).toBe(30)
  expect(flingSpeed(MINE_FORCE, 1), "a mine's core").toBeCloseTo(fromExeSpeed(3900 / 30), 6)
  expect(flingSpeed(lobOf(19)!.force, 1), "a grenade's").toBeCloseTo(fromExeSpeed(2600 / 30), 6)
  expect(flingSpeed(lobOf(37)!.force, 1), "TNT's").toBeCloseTo(fromExeSpeed(5200 / 30), 6)
  // **The MINE throws harder than the GRENADE while hurting less** — twenty
  // points against thirty — which is the whole point of the force being a
  // column of its own.
  expect(flingSpeed(lobOf(19)!.force, 1)).toBeLessThan(flingSpeed(MINE_FORCE, 1))
  expect(flingSpeed(MINE_FORCE, 1)).toBeLessThan(flingSpeed(lobOf(37)!.force, 1))
  // …and it scales by the falloff it is handed, so standing back saves the footing.
  expect(flingSpeed(lobOf(19)!.force, 0.25)).toBeCloseTo(flingSpeed(lobOf(19)!.force, 1) / 4, 6)
  // A weapon with no force throws NOBODY: the gases and the medicine ball
  // carry a real zero in that column.
  expect(flingSpeed(lobOf(26)!.force, 1), 'the poison canister').toBe(0)
  expect(flingSpeed(lobOf(33)!.force, 1), 'the medicine ball').toBe(0)
})

test('a mine THROWS the pig that trod on it — straight UP, and down again', () => {
  const { game, mines, tumbles, query } = fielded(4000)
  const pig = game.currentPig
  const from = { ...pig.position }
  const ground = query.height(from.x, from.z)

  mines.tread(from.x, from.z, TrippedBy.Pig)
  mines.update(1)
  expect(mines.live(), 'it went off').toBe(0)

  // It is in the air THE SAME STEP the blast lands, thrown straight UP: the
  // push's vertical is twice its strength whatever the bearing, and a burst
  // on the body's own line has no across to give.
  expect(tumbles.live(), 'nothing was thrown').toBe(1)
  expect(tumbles.has(pig)).toBe(true)
  const launch = tumbles.at()[0]
  expect(launch.vy, 'it was not thrown upward').toBeLessThan(0)
  expect(Math.abs(launch.vx), 'a charge under the trotters has no sideways to give').toBeLessThan(1)
  expect(Math.abs(launch.vz)).toBeLessThan(1)
  // The mine's own FORCE, over the pig's mass: 3900 / 30 = 130 a frame at the
  // burst itself, and up twice that; the twenty points it takes off do not come
  // into it. exe: weapons/fire/blast-push-projectile.md, 0x40A500, 0x40A82A —
  // the vertical is 2M whatever the bearing. This pig has no body, so its centre
  // is the ground it stands on, and the burst is on the mine's own centre, 32
  // over it (weapons/tripped-mine.md, 0x437FC0..0x438048).
  const share = sweepFalloff(32, MINE_BLAST)
  expect(-launch.vy).toBeCloseTo(2 * flingSpeed(MINE_FORCE, share), 4)

  // …and then it FLIES. Game space is Y-down, so off the ground is a smaller y.
  let highest = pig.position.y
  for (let i = 0; i < 60; i++) {
    tumbles.update(STEP)
    highest = Math.min(highest, pig.position.y)
  }
  expect(ground - highest, 'it never left the ground').toBeGreaterThan(50)

  // It comes down — and having gone straight up, it comes down where it stood.
  for (let i = 0; i < 600 && tumbles.live() > 0; i++) tumbles.update(STEP)
  expect(tumbles.live(), 'it is still in the air after ten seconds').toBe(0)
  const moved = Math.hypot(pig.position.x - from.x, pig.position.z - from.z)
  expect(moved, 'a vertical throw drifted sideways').toBeLessThan(50)
  expect(pig.position.y, 'it did not come back down').toBeCloseTo(
    query.height(pig.position.x, pig.position.z),
    0
  )
})

test('…and the pig NEXT to it is thrown too, away from the blast and less hard', () => {
  // Far enough out to be past the 512-unit core and inside a mine's reach, so the
  // falloff has something to take off.
  const apart = 800
  const { game, mines, tumbles } = fielded(apart)
  const [near, far] = game.players[0].pigs
  const from = { ...far.position }

  mines.tread(near.position.x, near.position.z, TrippedBy.Pig)
  mines.update(1)

  expect(tumbles.live(), 'both of them').toBe(2)
  const thrown = tumbles.at()
  const one = thrown.find((each) => each.pig === near.id)!
  const other = thrown.find((each) => each.pig === far.id)!
  // AWAY from it: the far pig sits at +x of the blast and goes on out that
  // way, across along the bearing from the burst — and UP at twice the push's
  // strength, so never more across than half its climb. exe:
  // weapons/fire/blast-push-projectile.md, 0x40A500, 0x40A82A.
  expect(other.vx, 'it was thrown back into the blast').toBeGreaterThan(0)
  expect(Math.abs(other.vz)).toBeLessThan(Math.abs(other.vx))
  expect(other.vy, 'it was not thrown up').toBeLessThan(0)
  expect(Math.hypot(other.vx, other.vz)).toBeLessThanOrEqual(-other.vy / 2 + 1e-6)
  // …and less hard the farther out, which is what makes standing back worth
  // doing: the one under it keeps nearly the whole impulse.
  // exe: weapons/fire/phantom-sweep.md, 0x40A500; weapons/fire/blast-push-projectile.md,
  // 0x40A726..0x40A7D5 — the row's FORCE falls off from the burst itself,
  // 1 − 3d/4R over the mine's radius 1024, with no core. Under the
  // flat-distance figure, because the distance is measured in three dimensions
  // from the blast to the body's own origin, which stands above the soles
  // (lib/game/body.ts).
  const share = 1 - (3 * apart) / (4 * 1024)
  const flat = fromExeSpeed((MINE_FORCE / 30) * share)
  // The push's strength is half the climb (0x40A82A).
  const got = -other.vy / 2
  expect(got).toBeLessThanOrEqual(flat + 1e-6)
  expect(got / flat).toBeGreaterThan(0.9)
  expect(-one.vy).toBeGreaterThan(-other.vy)

  for (let i = 0; i < 600 && tumbles.live() > 0; i++) tumbles.update(STEP)
  expect(Math.hypot(far.position.x - from.x, far.position.z - from.z)).toBeGreaterThan(20)
})

test('THE RIM: past it a blast does nothing at all', () => {
  // Play, of TNT: "радиус слишком большой — я отхожу задом все 4 секунды, а меня
  // всё равно задевает на 4 урона." Measured, they were about 2400 units out.
  //
  // exe: movement/box-sphere.md § What the player sees, 0x404200 — a square of the
  // row's radius and 80 along the world's axes, so half again as far on a diagonal. The
  // damage on the way out is `unit/reach.spec.ts`, the rest `unit/blastCatch.spec.ts`.
  const caught = (radius: number, x: number, z = 0): boolean =>
    catchesPig({ at: { x: 0, y: 0, z: 0 }, radius }, { position: { x, y: 0, z } })
  expect(caught(2048, 2048 + 79)).toBe(true)
  expect(caught(2048, 2048 + 80)).toBe(false)
  expect(caught(2048, 2400), 'four seconds of backing away is out of it').toBe(false)
  expect(caught(1024, 1500), 'and a grenade past its own rim is nothing').toBe(false)
  expect(caught(1024, 1060, 1060), '…but as far off on a diagonal it is caught').toBe(true)
})

test('a blast with nobody to throw it to still hurts — the fling is optional', () => {
  // Which is what the pure specs about damage rely on: no bodies to move, no
  // ground to land on, and `burst` must not care (lib/game/blast.ts).
  const query = campQuery()
  const at = firstMine()
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
    spawns: [{ x: at.x, z: at.z, y: query.height(at.x, at.z), body: NO_BODY }]
  })
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const pig = game.currentPig
  burst(
    { x: pig.position.x, y: pig.position.y, z: pig.position.z },
    { damage: 2560, reach: blastReach(1024) },
    { pigs: () => [pig], targets: [], present: () => true, training: true },
    bus.emit
  )
  expect(pig.health).toBe(30)
  expect(heard.filter((one) => one.kind === 'blasted')).toHaveLength(1)
})

test('a body thrown while it is INSIDE another still travels', () => {
  // Play, on a bayonet: "свинья будто на месте летит пол секунды вместо
  // настоящего отбрасывания — похоже застревания какието", and the arithmetic
  // agreed before the game did: a walking pig is stopped at exactly 2·PIG_SIDE
  // from the one it is walking at, `withPigs` blocks at exactly that distance,
  // and a blocked step in the air ZEROES the horizontal velocity for good
  // (lib/game/locomotion.ts). So a body struck at melee range began its flight
  // already on the boundary and never left the spot.
  //
  // The two pigs here stand ONE unit apart — as deep inside each other as two
  // bodies can be — which is the worst case of the same thing.
  const { game, tumbles, pigs, query } = fielded(1)
  const thrown = pigs()[1]
  const from = { ...thrown.position }
  const obstacles = withPigs(
    NO_OBSTACLES,
    [{ ...game.currentPig.position }],
    { ...thrown.position }
  )
  expect(
    obstacles.blocks(from.x + 10, from.z, from.y, 0),
    'the body it is inside is not in its way'
  ).toBe(false)

  tumbles.fling(thrown, flingVelocity(flingSpeed(lobOf(19)!.force, 1), Math.PI / 2))
  for (let i = 0; i < 200 && tumbles.live() > 0; i++) tumbles.update(STEP)
  const went = Math.hypot(thrown.position.x - from.x, thrown.position.z - from.z)
  expect(went, 'it was thrown, not held').toBeGreaterThan(PIG_SIDE * 4)
  // …and along the bearing it was given, which is +x.
  expect(thrown.position.x - from.x).toBeGreaterThan(0)
  expect(query).toBeDefined()
})
