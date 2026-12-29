// PHASE 002 — 24 FREEZE in a whole battle: a frozen pig's side MISSES the turn
// that pig's slot comes up on, the card ">S MISSES A TURN!" holds the battle,
// and the next side plays. Plain Node, no app, no renderer.
//
// `weapons/gas.md` § FREEZE in the disasm repo. The bit, the card's clock and
// the touch are unit/freeze.spec.ts and unit/gas.spec.ts; this is the wiring —
// the handover asking the side's next pig (lib/game/battle/handover.ts), the
// per-turn pass that thaws it, the card's beat (lib/game/battle/missedTurn.ts)
// and the heal — on a real map with every side the machine's, each told to do
// nothing but pass. The bit's other setter, 18 TRANQUILLISER DART, is fired
// through the engine's own guns here too (`weapons/medic.md` § 18
// TRANQUILLISER DART; unit/bullets.spec.ts). What it looks like is
// e2e/002/freeze-paint.spec.ts, its clouds e2e/002/gas-cloud.spec.ts. A poisoned
// pig on ten points or fewer (0x48F8F2..0x48F902) loses the turn at the same
// handover, with no card, and is here too.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import type { AiFacts } from '../../src/lib/game/ai'
import type { BrainPort, Decision } from '../../src/lib/game/brainPort'
import type { Game, Pig } from '../../src/lib/game/game'
import { passOrder } from '../../src/lib/game/orders'
import { POISON_PER_TURN } from '../../src/lib/game/poison'
import { isDead } from '../../src/lib/game/health'
import { MISSED_TURN_FLOOR_SECONDS, MISSED_TURN_SECONDS } from '../../src/lib/game/missedTurn'
import { birthOffset } from '../../src/lib/game/bullets'
import { HAND_BONE } from '../../src/lib/game/pose'

const MAP = 'TRENCH'
const FRAME = 1 / 15
const GRUNT = 'pcgru_me'

/** A brain that only ever passes (lib/game/orders.ts, `passOrder`), keeping
 * the facts it was asked with. */
const passing = (game: Game, asked: AiFacts[]): BrainPort => {
  let answer: Decision | null = null
  return {
    ask(facts) {
      asked.push(facts)
      // A pass is no plan: nothing for the late drop to cut.
      answer = { order: passOrder(game.currentPig.holding), thought: null, lateDroppable: false, replan: null }
    },
    answer() {
      const given = answer
      answer = null
      return given
    },
    thinking: () => false,
    drop() {
      answer = null
    },
    reset() {
      answer = null
    },
    close() {}
  }
}

interface Built {
  engine: Engine
  game: Game
  bus: BattleBus
  heard: BattleEvent[]
  asked: AiFacts[]
}

const build = async (): Promise<Built> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, `${MAP}.PMG`))
  const loaded = await loadMapObjects(path.join(maps, `${MAP}.POG`))
  const clips = await loadClips(chars)
  const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
  const art = await loadModel(path.join(chars, 'british.mad'), GRUNT)
  const objects = fielded(loaded.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map: MAP,
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const heard: BattleEvent[] = []
  const asked: AiFacts[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrain.blocks,
      terrainArt: terrain.textures,
      objects,
      clips,
      skeleton: art.skeleton,
      map: MAP,
      parachutes: false
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus,
    computer: () => true,
    brain: passing(game, asked)
  })
  while (engine.dropIn.running()) engine.update(FRAME)
  return { engine, game, bus, heard, asked }
}

/** Step until `done` says so, at most `seconds` of battle; true if it did. */
const stepUntil = (engine: Engine, done: () => boolean, seconds: number): boolean => {
  for (let f = 0; f < seconds / FRAME; f++) {
    if (done()) return true
    engine.update(FRAME)
  }
  return done()
}

test.beforeEach(() => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) test.skip(true, `no game install at ${GAME_DIR}`)
})

test('a frozen pig\'s side misses the turn its slot comes up on, the pass thaws it, and the next side plays', async () => {
  test.setTimeout(120_000)
  const { engine, game, heard } = await build()
  expect(game.players.length, `${MAP} fields two sides or more`).toBeGreaterThan(1)
  // Side 0 is playing; every pig of side 1 is frozen, so whichever its slot
  // holds is, and one of them poisoned as well.
  const side = game.players[1]
  for (const pig of side.pigs) engine.freeze.afflict(pig)
  for (const pig of side.pigs) engine.poison.afflict(pig)
  const healthBefore = new Map(side.pigs.map((pig) => [pig.id, pig.health]))

  const from = heard.length
  const missedAt = (): number => heard.findIndex((event, at) => at >= from && event.kind === 'turnMissed')
  expect(stepUntil(engine, () => missedAt() >= 0, 60), 'side 1 missed a turn').toBe(true)
  const missed = heard[missedAt()]
  if (missed.kind !== 'turnMissed') throw new Error('not the missed turn')
  // exe: weapons/gas.md § FREEZE, 0x48F8E0 — `Pig::CanTakeTurn` on the side's
  // next pig is false, mode 3: it is side 1's turn and that pig's slot.
  expect(missed.player).toBe(1)
  expect(game.currentPig.id).toBe(missed.pig)
  // …and NO turn begins for it: mode 4's card and `Pig::React(7)` are only
  // for a pig that can act (0x4911E0).
  expect(heard.slice(from).some((event) => event.kind === 'turnBegan' && event.player === 1)).toBe(false)
  // (The first turn's own card, side 0's, went up as the drop ended.)
  // exe: 0x48F91F — the per-turn pass runs on the frozen pig: its freeze arm
  // clears the bit (0x4703D2..0x470403) and the poison's bites (0x47040A).
  const pig = game.currentPig
  expect(engine.freeze.frozen(pig), 'the pass thawed it').toBe(false)
  expect(pig.health).toBe((healthBefore.get(pig.id) ?? 0) - POISON_PER_TURN)
  for (const other of side.pigs) if (other !== pig) expect(engine.freeze.frozen(other), other.name).toBe(true)
  // The card is up, and it is not GET READY.
  expect(engine.battle.situation()).toMatchObject({ missing: true, starting: false })
  expect(engine.battle.view().missing).toBe(true)

  // exe: 0x491093 — nobody presses anything, so the card leaves at 498
  // hundredths, through `Game::NextTurn` (0x4910A1): the NEXT SIDE's turn.
  let waited = 0
  const cardAt = missedAt()
  const began = (): boolean => heard.slice(cardAt).some((event) => event.kind === 'turnBegan')
  while (!began() && waited < 10) {
    engine.update(FRAME)
    waited += FRAME
  }
  expect(began(), 'a turn began after the card').toBe(true)
  expect(waited).toBeGreaterThan(MISSED_TURN_SECONDS - FRAME)
  expect(waited).toBeLessThan(MISSED_TURN_SECONDS + 2 * FRAME)
  const next = heard.slice(cardAt).find((event) => event.kind === 'turnBegan')
  if (next?.kind !== 'turnBegan') throw new Error('no turn began')
  expect(next.player, 'the whole side lost its turn').toBe(2 % game.players.length)
  expect(engine.battle.view().missing).toBe(false)
})

test('a key cuts the card past two seconds and not before; a heal thaws a frozen pig', async () => {
  test.setTimeout(120_000)
  const { engine, game, bus, heard } = await build()
  for (const pig of game.players[1].pigs) engine.freeze.afflict(pig)
  expect(stepUntil(engine, () => engine.battle.view().missing, 60), 'side 1 missed a turn').toBe(true)
  const from = heard.length
  // exe: weapons/gas.md § FREEZE, 0x491079 — no input counts in the first 200
  // hundredths.
  let up = 0
  while (up < MISSED_TURN_FLOOR_SECONDS - 4 * FRAME) {
    engine.update(FRAME)
    up += FRAME
  }
  engine.battle.cutMissedTurn()
  engine.update(FRAME)
  expect(engine.battle.view().missing, 'a key before two seconds is turned away').toBe(true)
  // …past them, any input leaves (0x491085..0x4910A1).
  for (let f = 0; f < 6; f++) engine.update(FRAME)
  engine.battle.cutMissedTurn()
  engine.update(FRAME)
  expect(engine.battle.view().missing, 'a key past two seconds cuts the card').toBe(false)
  expect(heard.slice(from).some((event) => event.kind === 'turnBegan')).toBe(true)

  // exe: 0x4680A6 — `Pig::Heal`'s tail zeroes the status word: any heal thaws,
  // at full health too (the heals gate on a deficit OR a status, 0x467FE3).
  const frozen = game.players[1].pigs.find((one) => engine.freeze.frozen(one))
  expect(frozen, 'a side-1 pig still frozen').toBeDefined()
  if (!frozen) return
  bus.emit({ kind: 'healed', at: frozen.position, amount: 0, pig: frozen.id })
  expect(engine.freeze.frozen(frozen)).toBe(false)
})

const MEDIC_DART = 17
const TRANQUILLISER_DART = 18

/** Clear of the pig's box, 80 from its middle, so the round goes in by its face: one
 * born inside is out again unmet (exe: weapons/fire/muzzle-in-box.md). */
const AHEAD = 200

/** Fire `skill` level from `shooter` with `target` stood `AHEAD` of where the round
 * is born, and step until it lands: what it landed in. */
const nearShot = (engine: Engine, heard: BattleEvent[], shooter: Pig, target: Pig, skill: number): string => {
  const offset = birthOffset(skill)
  if (!offset) throw new Error(`no muzzle for skill ${skill}`)
  const born = engine.pose.boneToWorld(shooter, HAND_BONE, offset)
  if (!born) throw new Error('the shooter has no posed hand')
  target.position = {
    x: born.x + Math.sin(shooter.heading) * AHEAD,
    y: born.y + target.body.footOffset,
    z: born.z + Math.cos(shooter.heading) * AHEAD
  }
  shooter.holding = skill
  const from = heard.length
  expect(engine.shots.fire(shooter, 0), `skill ${skill} fires`).toBe(true)
  const land = (): BattleEvent | undefined => heard.slice(from).find((event) => event.kind === 'shotLanded')
  stepUntil(engine, () => land() !== undefined, 1)
  const landed = land()
  if (landed?.kind !== 'shotLanded') throw new Error(`skill ${skill}: the round did not land`)
  return landed.hit
}

test("18 TRANQUILLISER DART from the engine's gun freezes the pig it hits; a medic dart wakes it", async () => {
  test.setTimeout(120_000)
  const { engine, game, heard } = await build()
  const shooter = game.currentPig
  const target = game.players[1].pigs.find((one) => !one.hidden)
  expect(target, 'side 1 fields a pig in the open').toBeDefined()
  if (!target) return
  const before = target.health
  expect(before, 'the target outlives one dart').toBeGreaterThan(20)

  const from = heard.length
  expect(nearShot(engine, heard, shooter, target, TRANQUILLISER_DART)).toBe('flesh')
  // exe: weapons/medic.md § 18 TRANQUILLISER DART — kind 0x36's 2560, twenty
  // points (0x478835), and then FREEZE's bit (0x47893E): the engine's freeze,
  // the one the handover asks (lib/game/battle/handover.ts).
  expect(target.health).toBe(before - 20)
  expect(engine.freeze.frozen(target)).toBe(true)
  const order = heard
    .slice(from)
    .flatMap((event) =>
      (event.kind === 'damaged' || event.kind === 'frozen') && event.pig === target.id ? [event.kind] : []
    )
  expect(order).toEqual(['damaged', 'frozen'])

  // exe: weapons/medic.md § 18 TRANQUILLISER DART, "How long, and what ends
  // it" — any heal wakes it: the medic dart's heal (0x4787F8) and `Pig::Heal`'s
  // tail zeroing the status word (0x4680A6).
  expect(nearShot(engine, heard, shooter, target, MEDIC_DART)).toBe('flesh')
  expect(target.health).toBe(before)
  expect(engine.freeze.frozen(target)).toBe(false)
})

test('a poisoned pig on ten points or fewer dies as its turn comes, with no card, and the turn walks away', async () => {
  test.setTimeout(120_000)
  const { engine, game, heard } = await build()
  // Every pig of side 1 is poisoned on exactly ten points, none frozen.
  const side = game.players[1]
  for (const pig of side.pigs) {
    engine.poison.afflict(pig)
    pig.health = POISON_PER_TURN
  }
  const from = heard.length
  const killedAt = (): number => heard.findIndex((event, at) => at >= from && event.kind === 'killed')
  expect(stepUntil(engine, () => killedAt() >= 0, 60), 'the poison killed one').toBe(true)
  const killed = heard[killedAt()]
  if (killed.kind !== 'killed') throw new Error('not the death')
  // exe: weapons/gas.md § FREEZE, 0x48F8F2..0x48F902 — the poison's bit and
  // health at or under 0x500 (ten points) lose the turn though the pig can act,
  // and the pass on it takes the ten (0x48F91F, 0x47040A): side 1's turn, that
  // pig's slot.
  const pig = game.currentPig
  expect(game.currentPlayer).toBe(side)
  expect(killed.pig).toBe(pig.id)
  expect(isDead(pig), 'the pass killed it').toBe(true)
  // exe: turns/lost-turn-corpse.md § The lost turn, way 1 (0x467D4F,
  // 0x4944B6..0x4944DA) — the death writes mode 13 over mode 3: no card, and
  // the wait of any turn's end.
  expect(engine.battle.view()).toMatchObject({ missing: false, walkAway: {} })
  expect(engine.battle.situation()).toMatchObject({ missing: false, starting: false })

  // exe: 0x49772F, 0x49778A, 0x4978B1 — that beat's pass marks the corpse, it
  // dies, and the NEXT SIDE plays: the side never had its turn, nor a card.
  const diedAt = killedAt()
  const began = (): boolean => heard.slice(diedAt).some((event) => event.kind === 'turnBegan')
  expect(stepUntil(engine, began, 30), 'the next side began').toBe(true)
  const since = heard.slice(diedAt)
  expect(since.some((event) => event.kind === 'turnMissed')).toBe(false)
  expect(since.find((event) => event.kind === 'turnBegan')).toMatchObject({ player: 2 % game.players.length })
  expect(since.some((event) => event.kind === 'remains' && event.pig === pig.id), 'its death played out').toBe(true)
  expect(pig.gone).toBe(true)
})

test('a poisoned pig over ten points plays its turn, the ten taken', async () => {
  test.setTimeout(120_000)
  const { engine, game, heard } = await build()
  const side = game.players[1]
  for (const pig of side.pigs) {
    engine.poison.afflict(pig)
    pig.health = POISON_PER_TURN + 1
  }
  const from = heard.length
  const beganAt = (): number =>
    heard.findIndex((event, at) => at >= from && event.kind === 'turnBegan' && event.player === 1)
  expect(stepUntil(engine, () => beganAt() >= 0, 60), 'side 1 began a turn').toBe(true)
  // exe: weapons/gas.md § FREEZE, 0x48F902 — over 0x500 the `jg` skips mode 3:
  // an ordinary turn.
  expect(heard.slice(from).some((event) => event.kind === 'turnMissed')).toBe(false)
  expect(engine.battle.view().missing).toBe(false)
  // exe: turns/top-of-turn-pass.md § The five calls, 0x48FE8C — the poison's
  // ten (0x47040A) the frame after its card has gone, one point left.
  const pig = game.currentPig
  expect(pig.health, 'under the card').toBe(POISON_PER_TURN + 1)
  expect(stepUntil(engine, () => !game.starting, 30), 'the card is over').toBe(true)
  engine.update(FRAME)
  expect(game.currentPig).toBe(pig)
  expect(pig.health, 'after it').toBe(1)
})

test('a side all frozen loses its turn, the poison kills the pig passed over, and its corpse lies on into the next side\'s turn', async () => {
  test.setTimeout(120_000)
  const { engine, game, heard, asked } = await build()
  // `turns/lost-turn-corpse.md`: every pig of side 1 frozen, so nobody on it
  // can act (0x499120 at 0x48F830), and each poisoned on ten points.
  const side = game.players[1]
  for (const pig of side.pigs) {
    engine.freeze.afflict(pig)
    engine.poison.afflict(pig)
    pig.health = POISON_PER_TURN
  }
  const from = heard.length
  const missedAt = (): number => heard.findIndex((event, at) => at >= from && event.kind === 'turnMissed')
  expect(stepUntil(engine, () => missedAt() >= 0, 60), 'side 1 missed a turn').toBe(true)
  // exe: 0x48F946 — the pass runs on the pig the cursor moved to, and its
  // poison kills it (0x470413..0x47041E); mode 3 is written after (0x48F95B):
  // the card is up.
  const pig = game.currentPig
  expect(isDead(pig), 'the pass killed it').toBe(true)
  expect(engine.battle.view().missing).toBe(true)

  // exe: 0x4910A1 — the card's end hands over with no pass, so the next side's
  // turn begins with the corpse still lying on dry ground, state 6: not dying,
  // not gone (turns/lost-turn-corpse.md § The corpse stays).
  const cardAt = missedAt()
  const beganAt = (): number => heard.findIndex((event, at) => at >= cardAt && event.kind === 'turnBegan')
  expect(stepUntil(engine, () => beganAt() >= 0, 10), 'the next side began').toBe(true)
  const dyingOf = (event: BattleEvent): boolean => event.kind === 'dying' && event.pig === pig.id
  expect(heard.slice(from).some(dyingOf), 'no dying through the card').toBe(false)
  expect(pig.gone).toBe(false)

  // exe: 0x44A803..0x44A82C — the enemy list's test skips states 8 and 1 only:
  // the computer's first think of that turn has the corpse on its field.
  const thinkAt = asked.length
  expect(stepUntil(engine, () => asked.length > thinkAt, 10), 'the next side thought').toBe(true)
  expect(asked[thinkAt].field.some((one) => one.id === pig.id), 'the corpse on the field').toBe(true)

  // exe: 0x497760, 0x4976E0 — that turn ends the ordinary way, and its pass
  // finds the corpse and marks it (0x49772F, 0x49778A): it dies then, before
  // the turn after begins.
  const nextAt = beganAt()
  const remainsAt = (): number => heard.findIndex((event) => event.kind === 'remains' && event.pig === pig.id)
  expect(stepUntil(engine, () => remainsAt() >= 0, 60), 'the corpse was cleared').toBe(true)
  expect(heard.findIndex(dyingOf)).toBeGreaterThan(nextAt)
  const after = heard.findIndex((event, at) => at > nextAt && event.kind === 'turnBegan')
  expect(after < 0 || after > remainsAt(), 'cleared before the turn after').toBe(true)
  expect(pig.gone).toBe(true)
})
