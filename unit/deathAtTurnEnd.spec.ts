// PHASE 002 (domain) — WHEN a pig a blow brought to nothing dies, and where its
// body lies. A whole headless engine on flat ground or flat water; no
// installation.
//
// `damage/dying-body.md` in the disasm repo: no blow kills on the spot
// (0x467D23) short of the overkill (0x467CB1). The pig flies, settles and
// stands there alive, and dies at the turn-end pass on a quiet field
// (0x497760, 0x4976E0, 0x467EC0) or at the water's bite (0x4700E5..0x4700FF).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { burst } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { MapObject } from '../src/lib/formats/pog'
import { blastReach } from '../src/lib/game/grenade'
import { crushWedged } from '../src/lib/game/crush'
import { createDrowning } from '../src/lib/game/drowning'
import { GIB_BELOW, hurtPig, isDead, kill } from '../src/lib/game/health'
import { THROWN_LIMIT, TerrainQuery } from '../src/lib/game/terrain'
import { buildWaterMask } from '../src/lib/game/watermask'
import { CRUSH_FRAMES } from '../src/lib/game/wedge'
import { terrain, terrainBlocks } from './fixture'

/** The exe's frames, as this engine's steps. */
const frames = (count: number): number => Math.round((count * FRAME_SECONDS) / STEP_SECONDS)

interface Field {
  game: Game
  engine: Engine
  bus: BattleBus
  /** Everything announced, with the step it was announced on. */
  heard: { step: number; event: BattleEvent }[]
  step: (count?: number) => void
  steps: () => number
  /** The step the first such event was heard on. */
  when: (kind: BattleEvent['kind'], pig: Pig) => number | null
  ours: Pig[]
  theirs: Pig[]
}

/** Open water everywhere: type 4 under the water bit, all-wet art. */
const OPEN_WATER = 0x24

/** Every clip 69 keyframes, the drowning's own length (exe:
 * damage/dying-body.md, clip 74), one a frame. */
const DROWNING_KEYFRAMES = 69

/** Every clip `length` keyframes long. */
const clipsOf = (length: number) =>
  Array.from({ length: 128 }, () => ({ frameCount: length, rotations: new Float32Array(length * 15 * 3) }))

/** Two pigs a side, the turn's card cut, the first of ours to play. */
const field = (wet = false, pigClass = 0, keyframes = DROWNING_KEYFRAMES): Field => {
  const spot = (x: number, z: number) => ({ x, z, body: NO_BODY, pigClass, record: pigClass })
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [spot(0, 0), spot(1024, 0), spot(4096, 4096), spot(6144, 4096)]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: Field['heard'] = []
  let steps = 0
  bus.on((event) => heard.push({ step: steps, event }))
  const flat = (): number => 0
  const blocks = wet ? terrainBlocks(flat, () => ({ type: OPEN_WATER, texture: 0 })) : terrainBlocks(flat)
  const query = wet
    ? new TerrainQuery(
        blocks,
        buildWaterMask(blocks, [
          {
            width: 2,
            height: 2,
            rgba: new Uint8Array(2 * 2 * 4),
            palette: Uint16Array.from([0x8000 | 0x1234]),
            indices: Uint8Array.from([0, 0, 0, 0])
          }
        ])
      )
    : terrain(flat)
  const engine = createEngine({
    world: { game, blocks, terrainArt: [], objects: [], clips: clipsOf(keyframes), skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query
  })
  return {
    game,
    engine,
    bus,
    heard,
    step: (count = 1) => {
      for (let at = 0; at < count; at++) {
        steps++
        engine.update(STEP_SECONDS)
      }
    },
    steps: () => steps,
    when: (kind, pig) => heard.find(({ event }) => event.kind === kind && 'pig' in event && event.pig === pig.id)?.step ?? null,
    ours: game.players[0].pigs,
    theirs: game.players[1].pigs
  }
}

/** A blow on `pig` that leaves it on `health` points, as any weapon's deals it. */
const blow = (on: Field, pig: Pig, health: number): void => {
  const amount = pig.health - health
  const outcome = hurtPig(pig, amount, false, on.bus.emit)
  on.bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
  if (outcome === 'gibbed') on.bus.emit({ kind: 'killed', pig: pig.id, gibbed: true })
}

/** The turn's clock at its end: the next step opens the end of the turn. */
const outOfTime = (game: Game): void => {
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
}

/** Steps until `done`, or a failure after twenty seconds of battle. */
const until = (on: Field, what: string, done: () => boolean): void => {
  for (let at = 0; at < 20 / STEP_SECONDS; at++) {
    if (done()) return
    on.step()
  }
  throw new Error(`never came: ${what}`)
}

test('R1 a pig a blow left under a point stands alive until the turn-end pass, and dies there', { tag: '@nodata' }, () => {
  const on = field()
  const [charlie] = on.theirs
  blow(on, charlie, -10)
  // exe: damage/dying-body.md § No blow kills on the spot, 0x467D23 — alive,
  // and for as long as the turn lasts.
  on.step(frames(100))
  expect(isDead(charlie)).toBe(false)
  expect(on.when('killed', charlie)).toBeNull()
  const [able] = on.ours
  outOfTime(on.game)
  until(on, 'the death', () => isDead(charlie))
  // exe: 0x497760, 0x4976E0, 0x467EC0 — the pass at the end of mode 13's wait,
  // the turn still ABLE's: the kill is the pig's whose turn is ending
  // (damage/kill-handler.md, 0x467DB9..0x467E11).
  expect(on.game.currentPig).toBe(able)
  expect(on.engine.battle.kills(able.id)).toBe(1)
  // exe: 0x49778A — marked in the same call, so its next update starts the
  // dying: state 7 (0x46F62B, 0x46F732). Mode 3 puts the camera on it; the
  // scene's goes there on the `dying` (three/battle/listeners.ts).
  on.step()
  const killed = on.when('killed', charlie)
  const dying = on.when('dying', charlie)
  if (killed === null || dying === null) throw new Error('no death was announced')
  expect(dying - killed).toBeLessThanOrEqual(1)
  // exe: turns/aftermath.md § After a death, 0x495340 — the turn is handed on
  // after the body is gone, and not before.
  until(on, 'the remains', () => on.when('remains', charlie) !== null)
  expect(on.game.currentPig).toBe(able)
  until(on, 'the next turn', () => on.game.currentPig !== able)
})

test('R1 two pigs die one after the other, each on a quiet field of its own', { tag: '@nodata' }, () => {
  const on = field()
  const [charlie, dog] = on.theirs
  blow(on, dog, 0)
  blow(on, charlie, 0)
  outOfTime(on.game)
  until(on, 'the first body gone', () => on.when('remains', charlie) !== null)
  expect(isDead(dog), 'alive through the first one’s dying').toBe(false)
  // The remake's beats hold while the bang is still drawn as well
  // (docs/facts/turns.md, "A running effect holds every beat"), so the quiet is
  // counted from the last of it.
  let smoke = 0
  until(on, 'the second death', () => {
    if (on.engine.effects.busy()) smoke = on.steps()
    return isDead(dog)
  })
  const next = on.when('killed', dog)
  if (next === null) throw new Error('no second death was announced')
  // exe: damage/dying-body.md, 0x497727..0x497739 — the walk stops on the first
  // corpse, in the pigs' order and not the blows'; the next is found by the
  // pass after mode 14's wait, fifteen quiet frames from the first one's end
  // (turns/aftermath.md, 0x495340, 0x49539E).
  expect(next - smoke).toBeGreaterThanOrEqual(frames(15) - 1)
  expect(next - smoke).toBeLessThanOrEqual(frames(15) + 2)
})

test('#849 the turn’s end puts the camera on each dying pig in turn, and leaves it there after the last', { tag: '@nodata' }, () => {
  const on = field()
  const [able, baker] = on.ours
  const [charlie] = on.theirs
  blow(on, charlie, 0)
  blow(on, baker, 0)
  on.step(frames(50))
  expect(on.engine.snapshot().visited, 'nobody while the turn runs').toBeNull()
  outOfTime(on.game)
  /** Every step from the first corpse's on: who the camera was on. */
  const seen: (number | null)[] = []
  until(on, 'the next turn', () => {
    const { visited } = on.engine.snapshot()
    const over = on.game.currentPig !== able || on.engine.battle.view().sergeant
    if (over) return true
    if (visited !== null) expect(visited.fallen, 'dead from the first step of it').toBe(true)
    if (visited !== null || seen.length > 0) seen.push(visited === null ? null : visited.pig)
    return false
  })
  // exe: damage/dying-camera.md — the pass makes each corpse the subject of
  // mode 3 as it finds it, in the pigs' order (0x49780B..0x497821), and neither
  // the dying nor the wait after it moves the camera (modes 15 and 14).
  expect(seen.filter((pig, at) => at === 0 || pig !== seen[at - 1])).toEqual([baker.id, charlie.id])
  // …held for the wait after the last body is gone, fifteen quiet frames
  // (0x495340, 0x49539E).
  const gone = on.when('remains', charlie)
  if (gone === null) throw new Error('the last body never went')
  expect(on.steps() - gone).toBeGreaterThanOrEqual(frames(15) - 1)
  until(on, 'the next turn', () => on.game.currentPig !== able)
  expect(on.engine.snapshot().visited, 'the next turn has its own camera').toBeNull()
})

test('#779 a pause that ends over a dying pig is counted for its camera, and cuts no press view', { tag: '@nodata' }, () => {
  const on = field()
  const [charlie] = on.theirs
  blow(on, charlie, 0)
  outOfTime(on.game)
  until(on, 'the visit', () => on.engine.snapshot().visited !== null)
  on.step(frames(20))
  const before = on.engine.snapshot().visited
  if (before === null) throw new Error('the camera left the dying pig')
  on.engine.battle.pauseOpened()
  expect(on.engine.battle.view().visited, 'nothing until it closes').toEqual(before)
  on.engine.battle.pauseClosed()
  // exe: frontend/pause-camera.md, 0x491F61, 0x49219E — the mode it was in is
  // asked for once more, which the rig cuts on (unit/passCamera.spec.ts).
  expect(on.engine.battle.view().visited).toEqual({ ...before, returns: before.returns + 1 })
  expect(on.engine.battle.view().pressCut).toBeNull()
})

test('#849 a pig that drowns while the turn runs does not take the camera', { tag: '@nodata' }, () => {
  const on = field(true)
  const [charlie] = on.theirs
  blow(on, charlie, 0)
  // exe: damage/dying-body.md § The camera on a dying pig — a corpse in the
  // water marks itself (0x46F60D), and no pass ever makes it the subject.
  until(on, 'its dying', () => on.when('dying', charlie) !== null)
  for (let at = 0; at < frames(60); at++) {
    expect(on.engine.snapshot().visited).toBeNull()
    on.step()
  }
})

test('#849 a pig left badly hurt is the camera’s, alive', { tag: '@nodata' }, () => {
  const on = field()
  const [charlie] = on.theirs
  blow(on, charlie, 10)
  outOfTime(on.game)
  until(on, 'the visit', () => on.engine.snapshot().visited !== null)
  // exe: turns/sarge-multiplayer.md, 0x49771E..0x497725; 0x49780B..0x497821.
  expect(on.engine.snapshot().visited).toMatchObject({ pig: charlie.id, fallen: false, inside: false })
  // Nobody died, so the sergeant says nothing (0x4983CD) and the next turn is
  // what takes the camera off it.
  const [able] = on.ours
  until(on, 'the next turn', () => {
    expect(on.engine.battle.view().sergeant).toBe(false)
    return on.game.currentPig !== able
  })
  expect(on.engine.snapshot().visited).toBeNull()
})

/** The shortest death clips, 70 and 73, and the longest, 61 and 69, in
 * keyframes (exe: damage/dying-camera.md, `Chars/mcap.mad` entries 57..73). */
const SHORTEST_DEATH = 36
const LONGEST_DEATH = 101

/**
 * The turn runs out on CHARLIE at nothing; steps on through the pass that
 * kills it, then until mode 14's wait stands (the battle's `walkAway` again),
 * calling `key` on each step after the kill. The steps from the kill, and from
 * the body's going, to that wait.
 */
const toWait = (on: Field, key: (since: number) => boolean = () => false): { fromKill: number; fromGone: number } => {
  const [charlie] = on.theirs
  blow(on, charlie, 0)
  outOfTime(on.game)
  until(on, 'the death', () => on.when('killed', charlie) !== null)
  const killed = on.when('killed', charlie)
  if (killed === null) throw new Error('no death was announced')
  until(on, 'mode 14', () => {
    const view = on.engine.battle.view()
    if (view.walkAway !== null) return true
    // exe: 0x4977FC — mode 15 watches the pig the pass marked.
    expect(view.hurtWatch, 'mode 15 on the dying pig').toBe(charlie.id)
    if (key(on.steps() - killed)) on.engine.battle.cutHurtWatch()
    return false
  })
  const gone = on.when('remains', charlie)
  if (gone === null) throw new Error('mode 14 before the body went')
  return { fromKill: on.steps() - killed, fromGone: on.steps() - gone }
}

test('R1 a pig dying faster than the watch is watched for 2.98 s with no key', { tag: '@nodata' }, () => {
  const { fromKill, fromGone } = toWait(field(false, 0, SHORTEST_DEATH))
  // exe: 0x491974, `[game+0x4A4]` 298 hundredths (turns/notes.md) — the watch
  // runs out on the 75th step of 40 ms, the body long gone by then.
  expect(fromGone, 'the body went well before').toBeGreaterThan(frames(30))
  expect(fromKill).toBeGreaterThanOrEqual(frames(75) - 1)
  expect(fromKill).toBeLessThanOrEqual(frames(75) + 1)
})

test('R1 a pig dying slower than the watch is watched until it is gone', { tag: '@nodata' }, () => {
  const { fromKill, fromGone } = toWait(field(false, 0, LONGEST_DEATH))
  // exe: 0x49198A..0x4919B0 — past the watch, mode 14 on the step the pig is
  // in state 8, which the dispatcher writes as its clip ends (0x468232).
  expect(fromKill).toBeGreaterThan(frames(75))
  expect(fromGone).toBeLessThanOrEqual(1)
})

test('R1 a key past 1.49 s ends the watch, and none before it does', { tag: '@nodata' }, () => {
  const early = toWait(field(false, 0, SHORTEST_DEATH), (since) => since < frames(35))
  // exe: 0x49195E — no key is read up to half of 298 hundredths.
  expect(early.fromKill, 'keys in the first 1.4 s').toBeGreaterThanOrEqual(frames(75) - 1)
  const late = toWait(field(false, 0, SHORTEST_DEATH), (since) => since >= frames(45))
  // exe: 0x491966..0x491972 — past the half any key ends it, the body being
  // gone (0x49198A).
  expect(late.fromKill, 'keys from 1.8 s').toBeGreaterThanOrEqual(frames(45))
  expect(late.fromKill, 'keys from 1.8 s').toBeLessThanOrEqual(frames(45) + 2)
})

test('R3 after the watch, mode 14 waits for the quiet and the pass goes on', { tag: '@nodata' }, () => {
  const on = field(false, 0, SHORTEST_DEATH)
  const [able] = on.ours
  toWait(on)
  const start = on.steps()
  // exe: 0x4919B0, 0x495340 — fifteen quiet frames (0x49539C) and the pass
  // 0x497760 (0x4953E6), which finds nobody: the next turn (0x4978B1).
  until(on, 'the next turn', () => on.game.currentPig !== able)
  expect(on.steps() - start).toBeGreaterThanOrEqual(frames(15))
})

test('R1 the battle is decided only once its last pig has died in the pass', { tag: '@nodata' }, () => {
  const on = field()
  for (const pig of on.theirs) blow(on, pig, 0)
  // exe: damage/dying-body.md, 0x467D23 — a side of pigs at nothing is a side
  // still alive: nothing ends on the blow.
  on.step(frames(50))
  expect(on.engine.battle.view().ending).toBeNull()
  outOfTime(on.game)
  until(on, 'the ending', () => on.engine.battle.view().ending !== null)
  for (const pig of on.theirs) expect(on.when('remains', pig)).not.toBeNull()
})

test('R1 the poison kills at the top of the turn, and the pass at that turn’s end clears the body', { tag: '@nodata' }, () => {
  const on = field()
  // The pig of theirs whose turn comes next.
  const dog = on.theirs[1]
  on.engine.poison.afflict(dog)
  blow(on, dog, 5)
  outOfTime(on.game)
  until(on, 'the poison', () => isDead(dog))
  // exe: damage/dying-body.md, 0x47041E — cause 3 kills at once, the turn its
  // own…
  expect(on.game.currentPig).toBe(dog)
  expect(on.when('dying', dog)).toBeNull()
  until(on, 'the remains', () => on.when('remains', dog) !== null)
  // …and CHARLIE could act, so the turn is not a lost one and ends in mode 13, whose
  // pass marks the corpse (turns/lost-turn-corpse.md, 0x467D4F, 0x4944DA,
  // 0x49778A) before ABLE's side has the next.
  expect(on.game.currentPig).toBe(dog)
  until(on, 'the next turn', () => on.ours.includes(on.game.currentPig))
})

test('R2 an overkill dies at the hit, in pieces, whatever the field is doing', { tag: '@nodata' }, () => {
  const on = field()
  const [charlie] = on.theirs
  blow(on, charlie, GIB_BELOW)
  // exe: damage/kill-handler.md, 0x467CB1 — `< −0x1E00`, strictly: sixty under
  // is still alive…
  expect(isDead(charlie)).toBe(false)
  blow(on, charlie, GIB_BELOW - 1)
  // …and one more is the body gone on the spot (0x467CCD, 0x467D10).
  expect(isDead(charlie)).toBe(true)
  expect(charlie.gone).toBe(true)
  expect(on.when('remains', charlie)).toBe(on.when('killed', charlie))
  expect(on.when('dying', charlie)).toBeNull()
})

test('R3 in the water the pig dies at its first bite, mid-turn', { tag: '@nodata' }, () => {
  const on = field(true)
  const [charlie] = on.theirs
  blow(on, charlie, 0)
  expect(isDead(charlie)).toBe(false)
  on.step(2)
  const killed = on.when('killed', charlie)
  // exe: damage/dying-body.md § Who kills it, 0x4700E5..0x4700FF — cause 1 at
  // the first update with the feet down, and its dying in the same update
  // (0x46F5C7..0x46F614): no pass and no quiet field asked.
  expect(isDead(charlie)).toBe(true)
  expect(on.heard.map(({ event }) => event)).toContainEqual({ kind: 'killed', pig: charlie.id, drowned: true })
  expect(killed).not.toBeNull()
  expect(on.when('dying', charlie)).toBe(killed)
  expect(on.engine.corpses.playingOut(charlie)).toBe(true)
})

test('R3 not while it flies: the water’s bite waits for the feet', { tag: '@nodata' }, () => {
  const on = field(true)
  const [charlie] = on.theirs
  blow(on, charlie, 0)
  on.engine.battle.fling(charlie, { vx: 0, vy: -2000, vz: 0 })
  on.step(frames(10))
  // exe: damage/dying-body.md, 0x470012..0x47003F — states 3..7 take no bite,
  // and a thrown pig is in state 5 (0x470C88).
  expect(on.engine.tumbles.aloft(charlie), 'still thrown').toBe(true)
  expect(isDead(charlie)).toBe(false)
  until(on, 'its landing', () => isDead(charlie))
  expect(on.engine.tumbles.aloft(charlie)).toBe(false)
})

test('R3 a class the water spares alone in the battle takes the token bite once it is at nothing', { tag: '@nodata' }, () => {
  // Class 14, HERO, one of the four a one-player game's water leaves alone
  // (exe: water/notes.md, 0x470098..0x4700B4).
  const heard: BattleEvent[] = []
  const query = terrain(
    () => 0,
    () => ({ type: OPEN_WATER })
  )
  const heroAt = (health: number): Pig =>
    ({ ...field(false, 14).ours[0], pigClass: 14, health, position: { x: 0, y: 0, z: 0 } }) as Pig
  const soak = (pig: Pig): void => {
    const drowning = createDrowning(
      { pigs: () => [pig], query, players: 1, training: false, poison: { afflict: () => {} } },
      (event) => heard.push(event)
    )
    for (let at = 0; at < frames(25); at++) drowning.update(STEP_SECONDS, { acting: null, walkAway: false, aloft: () => false, attacking: () => false, riding: () => false })
  }
  const well = heroAt(1)
  soak(well)
  expect(well.health, 'a whole point, 0x80, and the water leaves it alone').toBe(1)
  // exe: damage/dying-body.md, 0x4700BC..0x4700CE — `TakeDamage(1, 1)` at 0x7F
  // or under, a 128th of a point, and it dies of it.
  const spent = heroAt(0)
  soak(spent)
  expect(isDead(spent)).toBe(true)
  expect(heard).toContainEqual({ kind: 'hurt', pig: spent.id, amount: 1 / 128 })
  expect(heard.filter((event) => event.kind === 'killed')).toHaveLength(1)
})

test('R4 a blast’s corpse in the water lies where it settled while its dying plays', { tag: '@nodata' }, () => {
  const on = field(true)
  const [charlie] = on.theirs
  blow(on, charlie, 0)
  // Thrown by a real burst a step off it, its damage nothing: the pig is on
  // nothing already, and the sweep's push is what is asked for.
  burst(
    { x: charlie.position.x - 200, y: charlie.position.y, z: charlie.position.z },
    { damage: 0, reach: blastReach(0x400), force: 0xcb2 },
    {
      pigs: () => [charlie],
      targets: [],
      present: () => true,
      training: false,
      fling: (pig, velocity) => on.engine.battle.fling(pig, velocity),
      wake: (pig) => on.engine.corpses.wake(pig)
    },
    on.bus.emit
  )
  expect(isDead(charlie), 'thrown alive').toBe(false)
  until(on, 'its dying', () => on.when('dying', charlie) !== null)
  const settled = { ...charlie.position }
  // exe: damage/dying-body.md § Who kills it ("so a pig that dies in the water
  // is in state 7 by the end of the update that killed it, its body asleep
  // where it settled") — no part of the dying moves it.
  let playing = 0
  while (!charlie.gone) {
    expect(charlie.position).toEqual(settled)
    on.step()
    playing++
  }
  expect(playing, 'the clip’s whole length').toBeGreaterThanOrEqual(frames(69) - 1)
  expect(charlie.position).toEqual(settled)
})

// The credit: every kill hands the acting pig the health the dead one had at
// that moment (exe: damage/kill-handler.md, 0x467E33..0x467E38), and only then
// is it zeroed (0x467D34 before 0x467D96).

test('a pig that dies in the water credits what it had, not all the blow took', { tag: '@nodata' }, () => {
  const on = field(true)
  const [able] = on.ours
  const [charlie, dog] = on.theirs
  const dogHad = dog.health
  charlie.health = 50
  blow(on, charlie, -15)
  expect(on.engine.battle.tally.dealt(able.id)).toBe(65)
  on.step(2)
  expect(isDead(charlie)).toBe(true)
  // exe: 0x467E33..0x467E38 — 65 for the blow (0x467C38), the bite's own share,
  // and then the health below nought it dies on: the 50 it had. The field is
  // all water, so the other enemy's bites are credited beside it.
  expect(on.engine.battle.tally.dealt(able.id)).toBeCloseTo(50 + (dogHad - dog.health), 9)
  // exe: 0x467D96 — and the health goes after it.
  expect(charlie.health).toBe(0)
})

test('the same blow on land credits the whole of it: the pass puts the health up to nought first', { tag: '@nodata' }, () => {
  const on = field()
  const [able] = on.ours
  const [charlie] = on.theirs
  charlie.health = 50
  blow(on, charlie, -15)
  outOfTime(on.game)
  until(on, 'the death', () => isDead(charlie))
  // exe: damage/dying-body.md, 0x467ECE..0x467EED, then cause 5 (0x467EF2).
  expect(on.engine.battle.tally.dealt(able.id)).toBe(65)
})

test('a pig thrown off the map credits its whole health', { tag: '@nodata' }, () => {
  const on = field()
  const [able] = on.ours
  const [charlie] = on.theirs
  charlie.health = 40
  charlie.position = { ...charlie.position, x: THROWN_LIMIT + 100 }
  on.step()
  expect(isDead(charlie)).toBe(true)
  // exe: terrain/boundary.md, 0x46D044 — the kill handler with its whole health.
  expect(on.engine.battle.tally.dealt(able.id)).toBe(40)
})

test('a crushed pig credits its whole health', { tag: '@nodata' }, () => {
  const on = field()
  const [able] = on.ours
  const [charlie, dog] = on.theirs
  // Out of the reach of the crushed body's bang, which would add its own.
  dog.position = { ...dog.position, x: -6144 }
  charlie.health = 40
  crushWedged(charlie, { wedgedFrames: CRUSH_FRAMES + 1, wedgeCarry: 0 }, on.bus.emit)
  expect(isDead(charlie)).toBe(true)
  // exe: damage/kill-handler.md § Its five callers, 0x46D85F — no hurt before it.
  expect(on.engine.battle.tally.dealt(able.id)).toBe(40)
})

test('#712 the training ground\'s one pig, crushed, is handed no turn again: its side misses every one', { tag: '@nodata' }, () => {
  // The crush has no training floor (0x46D7BB; lib/game/crush.ts), and the
  // training ground's game goes on while a dummy stands (tutorial/notes.md,
  // 0x4966A0). exe: turns/lost-turn-corpse.md § The lost turn, way 2 — every
  // pig of the side in state 8 is nobody who can act (0x499131..0x49915E), and
  // `NextTurn` writes mode 3 (0x48F95B), which ends in `NextTurn` (0x4910A1).
  const game = new Game({ players: [{ name: 'OURS', pigNames: ['ABLE'] }], spawns: [{ x: 2048, z: 2048 }] })
  const bus = createBus()
  const heard: BattleEvent['kind'][] = []
  bus.on((event) => heard.push(event.kind))
  const flat = (): number => 0
  const dummy = {
    name: 'DUMMY',
    id: 7,
    type: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 64, y: 64, z: 64 },
    flags: 0x3f,
    contents: null,
    fields: new Int16Array(31)
  } as unknown as MapObject
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [dummy], clips: [], skeleton: [], map: 'CAMP', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  engine.update(STEP_SECONDS)
  game.cutTurnStart()
  heard.length = 0
  kill(game.players[0].pigs[0], bus.emit, { crushed: true })
  for (let at = 0; at < 20 / STEP_SECONDS; at++) engine.update(STEP_SECONDS)
  expect(heard).not.toContain('turnBegan')
  expect(heard).not.toContain('missionOver')
  // One card after another, each its 498 hundredths (0x491093).
  expect(heard.filter((kind) => kind === 'turnMissed').length).toBeGreaterThan(1)
})
