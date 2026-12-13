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
import { TerrainQuery } from '../../src/lib/game/terrain'
import { MINE_DAMAGE, MINE_FORCE, createMines } from '../../src/lib/game/mines'
import { DAMAGE_UNIT } from '../../src/lib/game/projectile'
import { PIG_MASS, burst, flingSpeed } from '../../src/lib/game/blast'
import { BARGE_SPEED, PITCH, createTumbles, flingVelocity } from '../../src/lib/game/tumble'
import { NO_OBSTACLES, PIG_RADIUS, withPigs } from '../../src/lib/game/obstacles'
import { BLAST_CORE, blastReach, blastShare, lobOf } from '../../src/lib/game/grenade'
import { fromExeSpeed } from '../../src/lib/game/ballistics'
import { Game } from '../../src/lib/game/game'
import type { Pig } from '../../src/lib/game/game'
import { NO_BODY } from '../../src/lib/game/body'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'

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
      mines: { tread: (x, z) => mines.tread(x, z) },
      training: true,
      random: () => 0,
      // The battle routes a bowled-over pig through its own fling seam, which
      // ANNOUNCES and then decides whose state the throw lands on
      // (lib/game/battle.ts `fling`). With no battle here, everybody's throw is
      // a tumble — and the announcement is the spec's own way of watching it.
      shove: (pig, velocity) => {
        bus.emit({
          kind: 'flung',
          pig: pig.id,
          at: { ...pig.position },
          vx: velocity.vx,
          vy: velocity.vy,
          vz: velocity.vz
        })
        tumbles.fling(pig, velocity)
      }
    },
    bus.emit
  )
  const mines = createMines(
    {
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
  // of 4096 is 45°. A BLAST does not use this any more: its direction is the
  // line from the burst to the body's centre of gravity, pinned in
  // unit/blast.spec.ts (lib/game/tumble.ts `hurlVelocity`).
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

  mines.tread(from.x, from.z)
  mines.update(1)
  expect(mines.live(), 'it went off').toBe(0)

  // It is in the air THE SAME STEP the blast lands: a pig with a mine under its
  // trotters is inside the core, so it takes the whole impulse — and a burst
  // directly UNDER a body has nowhere to send it but UP. Play's own ask:
  // "чтобы свинья летала если граната ниже центра тяжести."
  expect(tumbles.live(), 'nothing was thrown').toBe(1)
  expect(tumbles.has(pig)).toBe(true)
  const launch = tumbles.at()[0]
  expect(launch.vy, 'it was not thrown upward').toBeLessThan(0)
  expect(Math.abs(launch.vx), 'a charge under the trotters has no sideways to give').toBeLessThan(1)
  expect(Math.abs(launch.vz)).toBeLessThan(1)
  // The mine's own FORCE at the core, over the pig's mass: 3900 / 30 = 130 a
  // frame, and the twenty points it takes off do not come into it.
  expect(Math.hypot(launch.vx, launch.vy, launch.vz)).toBeCloseTo(flingSpeed(MINE_FORCE, 1), 4)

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

  mines.tread(near.position.x, near.position.z)
  mines.update(1)

  expect(tumbles.live(), 'both of them').toBe(2)
  const thrown = tumbles.at()
  const one = thrown.find((each) => each.pig === near.id)!
  const other = thrown.find((each) => each.pig === far.id)!
  // AWAY from it: the far pig sits at +x of the blast and goes on out that
  // way — at the knock's own 45°, because at 800 units out the line from the
  // burst to its centre is far shallower than the floor
  // (lib/game/tumble.ts `hurlVelocity`).
  expect(other.vx, 'it was thrown back into the blast').toBeGreaterThan(0)
  expect(Math.abs(other.vz)).toBeLessThan(Math.abs(other.vx))
  expect(-other.vy, 'the knock rises at its own 45°').toBeCloseTo(
    Math.hypot(other.vx, other.vz),
    4
  )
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
  const got = Math.hypot(other.vx, other.vy, other.vz)
  // Within a normalisation's float dust: `hurlVelocity` scales a unit line.
  expect(got).toBeLessThanOrEqual(flat + 1e-6)
  expect(got / flat).toBeGreaterThan(0.9)
  expect(Math.hypot(one.vx, one.vy, one.vz)).toBeGreaterThan(
    Math.hypot(other.vx, other.vy, other.vz)
  )

  for (let i = 0; i < 600 && tumbles.live() > 0; i++) tumbles.update(STEP)
  expect(Math.hypot(far.position.x - from.x, far.position.z - from.z)).toBeGreaterThan(20)
})

test('THE RIM IS THE RANGE: past it a blast does nothing at all', () => {
  // Play, of TNT: "радиус слишком большой — я отхожу задом все 4 секунды, а меня
  // всё равно задевает на 4 урона." Measured, they were about 2400 units out.
  //
  // `0x48CBA0` is a ramp from the core to a QUARTER at exactly `past = range`,
  // and this engine went on evaluating it past its own divisor to where the line
  // crosses zero — `512 + 4·range/3`. For a GRENADE the two land on the same
  // number and nothing ever looked wrong; for TNT, at twice the range, they are
  // hundreds of units apart, and those hundreds are what play walked through.
  const tnt = blastReach(2048)
  const grenade = blastReach(1024)
  // At the core, everything. At the rim, the exe's quarter and not nothing.
  expect(blastShare(0, tnt)).toBe(1)
  expect(blastShare(BLAST_CORE, tnt)).toBe(1)
  expect(blastShare(BLAST_CORE + tnt, tnt)).toBeCloseTo(0.25, 6)
  // …and one unit past it, nothing.
  expect(blastShare(BLAST_CORE + tnt + 1, tnt)).toBe(0)
  expect(blastShare(2400, tnt), 'four seconds of backing away is out of it').toBe(0)

  // And the change is SIZED by the range, which is why only TNT was ever
  // complained about: measured against what this engine used to reach — the
  // line's zero crossing, `512 + 4·range/3`, off the old range with no striker
  // term in it — a grenade loses under a hundred units and TNT loses four
  // hundred.
  const wasReaching = (blast: number): number => BLAST_CORE + (4 * (blast - BLAST_CORE)) / 3
  expect(wasReaching(1024) - (BLAST_CORE + grenade)).toBeLessThan(100)
  expect(wasReaching(2048) - (BLAST_CORE + tnt)).toBeGreaterThan(400)
  expect(blastShare(1500, grenade), 'and a grenade past its own rim is nothing').toBe(0)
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

test("a body in the air BOWLS OVER the pig it runs into — 0x40 at 45°, the exe's own", () => {
  // `Pig::OnHitObject`'s prologue: a body in either airborne regime — the plain
  // fall `[pig+0x1FD]` or the FLYING `[pig+0x21C]` — that contacts a body of
  // type 0x1357 throws it, `0x4A9100(0x40, 0x200, own heading + rand & 0xFF, 0)`
  // at 0x477842. So a pig blown into his mate takes the mate with him, and the
  // knock is a fifth of what a core hit hands out (`BARGE_SPEED` against
  // `flingSpeed(lobOf(19)!.force, 1)`).
  const { tumbles, pigs, heard } = fielded(2 * PIG_RADIUS + 15)
  const flyer = pigs()[0]
  const bowled = pigs()[1]
  const stood = { ...bowled.position }
  const from = { ...flyer.position }

  tumbles.fling(flyer, flingVelocity(flingSpeed(lobOf(19)!.force, 1), Math.PI / 2))
  for (let i = 0; i < 400 && tumbles.live() > 0; i++) tumbles.update(STEP)

  const shove = heard.filter(
    (event) => event.kind === 'flung' && (event as { pig: number }).pig === bowled.id
  ) as { vx: number; vy: number; vz: number }[]
  expect(shove, 'the pig in the way was thrown, once').toHaveLength(1)
  expect(
    Math.hypot(shove[0].vx, shove[0].vy, shove[0].vz),
    "at the exe's own 0x40 a frame"
  ).toBeCloseTo(BARGE_SPEED, 6)
  // 45° up, which is every knock in this game: the rise equals the run.
  expect(-shove[0].vy).toBeCloseTo(Math.hypot(shove[0].vx, shove[0].vz), 6)
  expect(
    Math.hypot(bowled.position.x - stood.x, bowled.position.z - stood.z),
    'and it went somewhere'
  ).toBeGreaterThan(PIG_RADIUS)

  // **AND THE FLYER KEEPS ITS OWN KNOCK.** The shove is a SET, and a bowled
  // pig is a pig in the air — which is the state that qualifies to shove back.
  // Keyed by direction rather than by PAIR, the mate would shove 960 straight
  // back into a body carrying 2700 and the blast's knock would be gone.
  expect(
    Math.hypot(flyer.position.x - from.x, flyer.position.z - from.z),
    'the one doing the bowling was not bowled back'
  ).toBeGreaterThan(4 * PIG_RADIUS)
})

test('…but a body ALREADY IN THE AIR is not bowled over — two pigs of one blast keep their knocks', () => {
  // `[CHECK — remake]`, and it is here because a measurement put it here. One
  // blast throws everything in reach the same way at the same instant, so the
  // bodies leave together and overlap on the way out — and the barge is a SET.
  // With airborne victims in, whichever body was stepped first cut the other
  // from a core hit's 2700 down to `BARGE_SPEED`'s 960, and the blast's own
  // knock was gone: `002/knockback.spec.ts` went red on 420 units of travel
  // where the arithmetic wanted 486. The exe cannot settle it — the prologue
  // arm at 0x477390 has never been transcribed — so the reading that keeps the
  // knock is the one built.
  //
  // Nothing here goes through the barge's own seam, so ANY `flung` heard is a
  // barge: a plain `tumbles.fling` announces nothing (lib/game/tumble.ts).
  const { tumbles, pigs, heard } = fielded(2 * PIG_RADIUS + 15)
  const [one, two] = pigs()
  const first = { x: one.position.x, z: one.position.z }
  const second = { x: two.position.x, z: two.position.z }
  tumbles.fling(one, flingVelocity(flingSpeed(lobOf(19)!.force, 1), Math.PI / 2))
  tumbles.fling(two, flingVelocity(flingSpeed(lobOf(19)!.force, 1), Math.PI / 2))

  // Half a second, which is the part of the arc that matters: both are up, both
  // are overlapping, and neither may touch the other's velocity. What happens
  // after one has LANDED is a different contact and not this rule — a body that
  // is back on its feet is a body that can be bowled over again.
  for (let i = 0; i < 30; i++) tumbles.update(STEP)
  expect(tumbles.live(), 'both are still in the air, which is what is being tested').toBe(2)
  expect(
    heard.filter((event) => event.kind === 'flung'),
    'neither body shoved the other: both were already going somewhere'
  ).toEqual([])

  for (let i = 0; i < 400 && tumbles.live() > 0; i++) tumbles.update(STEP)
  expect(
    Math.hypot(one.position.x - first.x, one.position.z - first.z),
    'the one in front kept the whole of its own knock'
  ).toBeGreaterThan(4 * PIG_RADIUS)
  expect(
    Math.hypot(two.position.x - second.x, two.position.z - second.z),
    '…and so did the one behind it'
  ).toBeGreaterThan(4 * PIG_RADIUS)
})

test('a body thrown AT another still travels — a pig is not a WALL in the air', () => {
  // The sibling of the test below, and the one play actually met. That one is
  // about starting INSIDE a body (a bayonet, at melee range); this one is about
  // being thrown at one from just OUTSIDE it, which is every grenade that goes
  // off between two pigs — and it survived the fix that one bought.
  //
  // **It cost two separate mistakes, in order.** `withPigs` blocks at exactly
  // 2·PIG_RADIUS = 170, so a pig standing 185 away is clear at the launch by
  // fifteen units and inside on the very first substep, which carries
  // thirty-two. The flight then ZEROED the horizontal for good, and since
  // nothing ever writes one back the pig went straight up and came straight
  // down: eight units of travel on a thirty-point core hit
  // (`e2e/002/knockback.spec.ts`, which is where it was caught and where the
  // rule that replaced it is still pinned end to end). And then the wall
  // itself turned out not to belong in the air at all — the exe's answer to a
  // body meeting a body is the BARGE above, and a flyer held off at
  // 2·PIG_RADIUS can never reach the contact that fires it. So what this now
  // says is the simpler thing: thrown at a mate, a body goes where it was
  // thrown.
  const { tumbles, pigs } = fielded(2 * PIG_RADIUS + 15)
  const thrown = pigs()[0]
  const standing = { ...pigs()[1].position }
  const from = { ...thrown.position }
  expect(
    Math.hypot(from.x - standing.x, from.z - standing.z),
    'it starts clear of the body it is thrown at, and only just'
  ).toBeGreaterThan(2 * PIG_RADIUS)

  // Thrown straight AT the other one: bearing +x, which is where it stands.
  tumbles.fling(thrown, flingVelocity(flingSpeed(lobOf(19)!.force, 1), Math.PI / 2))
  for (let i = 0; i < 400 && tumbles.live() > 0; i++) tumbles.update(STEP)
  const went = Math.hypot(thrown.position.x - from.x, thrown.position.z - from.z)
  expect(went, 'the knock was delivered, not eaten by the mate it was aimed at').toBeGreaterThan(
    4 * PIG_RADIUS
  )
  // …past the pig it was thrown at, and not back the other way.
  expect(thrown.position.x).toBeGreaterThan(standing.x)
})

test('a body thrown while it is INSIDE another still travels', () => {
  // Play, on a bayonet: "свинья будто на месте летит пол секунды вместо
  // настоящего отбрасывания — похоже застревания какието", and the arithmetic
  // agreed before the game did: a walking pig is stopped at exactly 2·PIG_RADIUS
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
  expect(went, 'it was thrown, not held').toBeGreaterThan(PIG_RADIUS * 4)
  // …and along the bearing it was given, which is +x.
  expect(thrown.position.x - from.x).toBeGreaterThan(0)
  expect(query).toBeDefined()
})
