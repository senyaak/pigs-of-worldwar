// PHASE 002 (domain) — 50 JETPACK LET GO: the pilot keeps the turn.
//
// Read whole in `weapons/jetpack-let-go.md` and `turns/kept-turn.md` (the
// disasm repo): the ride, the let-go and the canopy are all mode 13; the
// press ends nothing (50's record raises `[game+0x517]` and not
// `[game+0x518]`, 0x49432E..0x494340), and what ends a jetpack's turn is the
// pack coming down with its pilot on (0x434F81). A pilot down on dry ground
// is handed back once everything is still (0x495288..0x49531C → 0x494570 →
// 0x494729), one down in water at once (0x477208..0x477235), and either may
// fly again — after a dry landing only once 50 is chosen again.
//
// The battle's order is driven by hand with the real attack, the real
// jetpack, the real fire button, the real beats and the real listeners; the
// rest of the battle is stubbed quiet (the shape of unit/wade.spec.ts).

import { expect, test } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Attack, AttackParts } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import { aftermathBeat } from '../src/lib/game/battle/aftermathBeat'
import type { BattleCore } from '../src/lib/game/battle/core'
import { fireButton } from '../src/lib/game/battle/firing'
import { fling } from '../src/lib/game/battle/flight'
import { listen } from '../src/lib/game/battle/listeners'
import { rideBeat } from '../src/lib/game/battle/ride'
import { createState } from '../src/lib/game/battle/state'
import { steerCanopy } from '../src/lib/game/battle/steer'
import { clockBeat, spentBeat, walkAwayBeat } from '../src/lib/game/battle/turnEnd'
import { situationOf } from '../src/lib/game/battle/view'
import { wadeBeat, walkingAway } from '../src/lib/game/battle/wade'
import { NO_BODY } from '../src/lib/game/body'
import { ClockHold } from '../src/lib/game/clockHold'
import { NO_PAIRS } from '../src/lib/game/controls'
import type { Bullets } from '../src/lib/game/bullets'
import type { CanopyBody } from '../src/lib/game/canopyContact'
import { createDrowning } from '../src/lib/game/drowning'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { HandRow } from '../src/lib/game/handRow'
import type { Heals } from '../src/lib/game/healing'
import { createHiddenBarrel } from '../src/lib/game/hiddenBarrel'
import { amountOf, give } from '../src/lib/game/inventory'
import { PilotPhase, createJetpack } from '../src/lib/game/jetpack'
import type { Jetpack } from '../src/lib/game/jetpack'
import type { Lobs } from '../src/lib/game/lobs'
import { inWater } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { createOwnAim } from '../src/lib/game/ownAim'
import { createScoreboard } from '../src/lib/game/scoreboard'
import type { Sights } from '../src/lib/game/sights'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import type { Strikes } from '../src/lib/game/strikes'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { quietWalkHome, stepAshore } from './ashore'
import { bodiesOf, canopyOver, standing } from './canopyFixture'
import { terrain } from './fixture'
import { quietGate } from './quietGate'
import { noEjects, quietWalk } from './quietWalk'

/** The COMMANDO, whose kit carries one jetpack (lib/game/kits.ts). */
const COMMANDO = 4
/** 45° in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
/** Open water: type 4 under the water bit. */
const WATER = { type: TILE_WATER | 4 }
/** Flat dry ground at 0. */
const dry = (): TerrainQuery => terrain(() => 0)
/** Flat ground at 0, water past z = 3000: the take-off is on dry land, heading
 * +z, and a pilot let go past it comes down in the water. */
const lake = (): TerrainQuery => terrain(() => 0, (_x, z) => (z > 3000 ? WATER : {}))
/** Flat ground at 0 with water from z = 512 on: the take-off is on the dry tile
 * at the origin, and a pilot let go just past it comes down into the water from
 * a little way up. Behind the take-off the ground falls 30000 away, so the
 * pack, turned round at the let-go and flying back, is still falling long
 * after its pilot is down, and bursts far below it. */
const brink = (): TerrainQuery =>
  terrain(
    (_x, z) => (z <= -512 ? -30000 : 0),
    (_x, z) => (z >= 512 ? WATER : {})
  )

/** What stands under the pilot's canopy this frame. */
type Under = (pilot: Pig, other: Pig) => readonly CanopyBody[]

interface Scene {
  core: BattleCore
  pig: Pig
  attack: Attack
  jetpack: Jetpack
  heard: BattleEvent[]
  /** Press FIRE on the next step. */
  press: () => void
  /** One engine step: the battle's frame in its order, then the jetpack's. */
  step: () => void
  /** Steps until `done`, at most `limit`; throws if it never is. */
  until: (done: () => boolean, limit?: number) => number
}

/** A commando holding 50 with `jetpacks` of them at the origin, heading +z,
 * its turn begun and its clock running. */
const scene = (query: TerrainQuery, jetpacks: number, under: Under = () => []): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['pilot'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, y: 0, heading: 0, body: NO_BODY, pigClass: COMMANDO },
      { x: 9000, z: -9000, y: 0, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const pigs = game.players.flatMap((player) => player.pigs)
  const pig = pigs[0]
  const kit = amountOf(pig.carrying, SKILL.JETPACK)
  if (jetpacks > kit) give(pig.carrying, SKILL.JETPACK, jetpacks - kit)
  expect(amountOf(pig.carrying, SKILL.JETPACK)).toBe(jetpacks)
  pig.holding = SKILL.JETPACK
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const state = createState(game, query, () => false)
  state.holding = SKILL.JETPACK
  // The opening drop is long over.
  state.wasDropping = false
  // Taking 50 in hand stamped the thrown row (lib/game/handRow.ts).
  state.handRow = HandRow.Thrown
  const drowning = createDrowning({ pigs: () => pigs, query, training: false, poison: { afflict: () => {} }, players: 1 }, bus.emit)
  let core: BattleCore | null = null
  const jetpack = createJetpack(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query,
      mines: { tread: () => false },
      knock: (one) => {
        if (core !== null) fling(core, one, { vx: 0, vy: 0, vz: 0 }, false, false, one.position)
      },
      obstacles: NO_OBSTACLES,
      crates: { touching: () => null, touched: () => {} },
      canopy: canopyOver(query, {
        bodies: () => under(pigs[0], pigs[1]),
        throwOff: (one, velocity) => {
          if (core !== null) fling(core, one, velocity, true, false, one.position)
        }
      })
    },
    bus.emit
  )
  const parts: AttackParts = {
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: { parked: () => false, thrown: () => 0, live: () => 0 } as unknown as Lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: { begin: () => false } as unknown as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack,
    guided: { launch: () => false, detonate: () => false, live: () => false },
    sights: { refuse: () => {}, angle: () => AIM_45 } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {},
    shot: (who, acted) => bus.emit({ kind: 'shot', pig: who.id, skill: acted })
  }
  const attack = createAttack(parts)
  const quiet = { running: () => false, hurt: () => {} }
  core = {
    ...quietGate(),
    game,
    query,
    bus,
    emit: bus.emit,
    everyone: () => pigs,
    state,
    drowning,
    intent: { walk: 0, turn: 0, walkKeys: false, pairs: NO_PAIRS, aim: 0, sighting: false, firing: false, fired: false },
    stick: { now: [0, 0, 0, 0], last: [0, 0, 0, 0] },
    scenery: { obstacles: NO_OBSTACLES, remaining: () => [], holding: () => false, crateTurn: () => [], counting: () => false },
    anim: { setClip: () => {}, overlay: () => {}, animating: () => false, playOnce: () => {} },
    attack,
    sights: { angle: () => AIM_45, handed: () => 0 },
    heals: quiet,
    pockets: quiet,
    hides: { ...quiet, decoys: () => [] },
    sacrifice: quiet,
    firstAid: quiet,
    shockwave: quiet,
    airStrike: quiet,
    homingAim: { open: () => false, putAway: () => {} },
    blastCamera: { open: () => false },
    swings: { running: () => false, swinging: () => false, update: () => {}, hurt: () => {} },
    tumbles: { live: () => 0, has: () => false, aloft: () => false, flight: () => undefined },
    walkHome: quietWalkHome({ everyone: () => pigs, query, drowning, emit: bus.emit }),
    madRun: { holding: () => false, watching: () => null, running: () => false },
    madness: { settle: () => {} },
    reaction: { settle: () => null },
    jetpack,
    guided: { live: () => false },
    homing: { live: () => false },
    airships: { holding: () => false },
    hullWater: { holding: () => false },
    buildings: { holding: () => false },
    // …and no breakable is loose (lib/game/wokenPieces.ts).
    pickupDamage: { counting: () => false },
    woken: { awake: () => 0, counting: () => false },
    ejects: noEjects(),
    effects: { busy: () => false },
    shots: { busy: () => false, turning: () => 0, inBurst: () => false },
    grenades: { parked: () => false, laid: () => null, live: () => 0, thrown: () => 0, all: () => [] },
    mines: { live: () => 0, bedAll: () => {} },
    holds: quietWalk().holds,
    corpses: { playing: () => 0, playingOut: () => false, live: () => 0, watching: () => null, mark: () => {}, takeSpin: () => 0 },
    numbers: { live: () => 0 },
    airDrops: { falling: () => 0, live: () => [], watching: () => null },
    wokenCrates: { awake: () => 0, sinking: () => false },
    skipLadder: { used: () => {} },
    // What the control set's situation asks besides (lib/game/battle/view.ts):
    // no opening drop, no machine.
    dropIn: quietWalk().dropIn,
    computerTurn: () => false,
    computer: () => false,
    training: false,
    hiddenBarrel: createHiddenBarrel(),
    scoreboard: createScoreboard(),
    ownAim: createOwnAim()
  } as unknown as BattleCore
  const battle = core
  listen(battle)
  let pressed = false
  const step = (): void => {
    // The battle's frame, in lib/game/battle.ts's order, as far as it goes
    // for one pig and a jetpack: the water first, in every mode.
    drowning.update(STEP_SECONDS, {
      acting: pig,
      walkAway: walkingAway(state),
      aloft: () => state.loco.airborne !== null,
      attacking: () => false,
      riding: () => false
    })
    stepAshore(battle, STEP_SECONDS)
    steerCanopy(battle)
    const had =
      walkAwayBeat(battle, STEP_SECONDS) ||
      wadeBeat(battle, STEP_SECONDS) ||
      clockBeat(battle, STEP_SECONDS) ||
      aftermathBeat(battle, pig, STEP_SECONDS) ||
      spentBeat(battle, pig)
    if (!had) {
      if (pressed) attack.press()
      fireButton(battle, pig)
      if (!rideBeat(battle, pig)) {
        attack.update(STEP_SECONDS, pig, state.holding)
        attack.settled()
      }
    }
    pressed = false
    // …then the jetpack's own step (lib/game/engine.ts).
    jetpack.update(STEP_SECONDS)
  }
  const until = (done: () => boolean, limit = 20000): number => {
    let steps = 0
    while (!done() && steps < limit) {
      step()
      steps++
    }
    if (!done()) throw new Error(`not done after ${limit} steps`)
    return steps
  }
  return {
    core: battle,
    pig,
    attack,
    jetpack,
    heard,
    press: () => {
      pressed = true
    },
    step,
    until
  }
}

const phase = (one: Scene): PilotPhase | null => {
  const pilot = one.jetpack.state().pilot
  return pilot === null ? null : pilot.phase
}

/** Take off, and let go once the pack has armed and `ready` says so — by
 * default high up, where the abandoned pack's burst is far below the canopy
 * (its blast on the pilot would be a blow that ends the turn, 0x467C56). */
const letGo = (one: Scene, ready: () => boolean = () => one.pig.position.y < -2000): void => {
  one.press()
  one.until(() => phase(one) === PilotPhase.Riding)
  one.until(() => one.jetpack.bailable() && ready())
  one.press()
  one.step()
  expect(phase(one), 'the press did not let go').toBe(PilotPhase.Canopy)
}

const landed = (one: Scene): BattleEvent[] => one.heard.filter((event) => event.kind === 'pilotLanded')

test('R1 the press of 50 spends nothing: the turn is not ended by it', { tag: '@nodata' }, () => {
  const one = scene(dry(), 2)
  one.press()
  one.step()
  expect(one.attack.busy()).toBe(true)
  // exe: weapons/jetpack-let-go.md, 0x49432E..0x494340 — the fire routine's
  // tail copies 50's flags, `[game+0x517]` = 1 and `[game+0x518]` = 0: mode
  // 13, whose wait hands the pig back rather than passing the turn.
  expect(endsTurn(SKILL.JETPACK)).toBe(false)
  expect(one.core.state.spent).toBe(false)
})

test('R1 WHEN the pilot lets go and lands on dry ground THEN the turn goes on with it once all is still', { tag: '@nodata' }, () => {
  const one = scene(dry(), 2)
  letGo(one)
  one.until(() => landed(one).length > 0)
  // exe: weapons/jetpack-let-go.md, 0x477241 → 0x4717D0 — dry ground calls
  // no turn routine…
  expect(landed(one)).toEqual([{ kind: 'pilotLanded', pig: one.pig.id, wet: false }])
  expect(one.core.state.spent).toBe(false)
  // …and the game is still in mode 13, whose wait asks for everything to be
  // still (0x4952D4 → 0x415428): nobody drives until it is.
  expect(one.core.state.wade).not.toBeNull()
  one.until(() => one.core.state.wade === null)
  // exe: 0x49531C → 0x494570 → 0x494729 — NORMAL MODE on the same pig, the
  // camera on it: the turn goes on.
  expect(one.jetpack.live()).toBe(false)
  expect(one.core.state.walkAway).toBeNull()
  expect(one.core.state.spent).toBe(false)
  expect(one.core.game.currentPig).toBe(one.pig)
  expect(one.heard.at(-1)).toEqual({ kind: 'cameraReset' })
  expect([one.core.state.loco.x, one.core.state.loco.z]).toEqual([one.pig.position.x, one.pig.position.z])
  // exe: turns/press-flag.md § The jetpack's pilot, 0x494781..0x4947DD — with
  // jetpacks left only the flag is cleared: 50 stays in hand.
  expect(one.pig.holding).toBe(SKILL.JETPACK)
  // …and 0x494773 stamped mode 4's row the blade row on the way
  // (`weapons/fire/weapon-in-hand-stamp.md` § question 6, the 50 case).
  expect(one.core.state.handRow).toBe(HandRow.Blade)
  // The pig is the player's: nothing ends the turn for a while yet.
  for (let k = 0; k < 120; k++) one.step()
  expect(one.core.state.walkAway).toBeNull()
})

test('R1 with no jetpack left the handback puts 50 away', { tag: '@nodata' }, () => {
  const one = scene(dry(), 1)
  letGo(one)
  one.until(() => landed(one).length > 0 && one.core.state.wade === null)
  // exe: turns/press-flag.md, 0x494781 → 0x494794 — `[pig+0x2F8]` is 0: the
  // skill is put away (0x4944F0), and the turn still goes on.
  expect(one.pig.holding).toBeNull()
  expect(one.core.state.walkAway).toBeNull()
  expect(one.core.state.spent).toBe(false)
})

test('R1 ridden down to the burst, the turn ends there', { tag: '@nodata' }, () => {
  const one = scene(dry(), 2)
  one.press()
  one.until(() => phase(one) === PilotPhase.Riding)
  one.until(() => one.heard.some((event) => event.kind === 'pilotThrown'))
  // exe: weapons/jetpack.md, 0x434F81 — the destructor calls `Game::EndTurn`
  // for the acting pilot.
  expect(one.core.state.spent).toBe(true)
  // …which raises the clock's hold (0x4944B0); the spent turn is cashed on
  // the quiet once the thrown pilot is down (lib/game/battle/turnEnd.ts).
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
})

test('R1 a clock that ran out under the canopy passes the turn instead', { tag: '@nodata' }, () => {
  const one = scene(dry(), 2)
  letGo(one)
  one.core.game.hurryTurn(STEP_SECONDS)
  one.step()
  one.step()
  // exe: turns/clock-hold.md, 0x4900FF..0x4901D8 — `[game+0x518]` up…
  expect(one.core.state.spent).toBe(true)
  one.until(() => landed(one).length > 0)
  // exe: weapons/jetpack-let-go.md § The turn, 0x494676 → 0x497760 — …and the
  // wait passes the turn rather than handing the pig back.
  expect(one.core.state.wade).toBeNull()
  one.until(() => one.core.state.walkAway !== null)
})

test('R3 WHEN the pilot lands on dry ground THEN FIRE does nothing until 50 is chosen again', { tag: '@nodata' }, () => {
  const one = scene(dry(), 2)
  letGo(one)
  one.until(() => landed(one).length > 0 && one.core.state.wade === null)
  // exe: weapons/jetpack-let-go.md, 0x471835 — the landing empties the back,
  // and `Pig::MayAct` refuses 50 without the pack (0x467A49..0x467A61).
  expect(one.jetpack.worn(one.pig)).toBe(false)
  one.press()
  for (let k = 0; k < 60; k++) one.step()
  expect(one.jetpack.live()).toBe(false)
  expect(one.attack.busy()).toBe(false)
  expect(amountOf(one.pig.carrying, SKILL.JETPACK)).toBe(1)
  // exe: 0x49339E → 0x493BB0(1) → `Pig::ReadyWeapon(1)`, whose event 45 puts
  // the pack back on (0x474674): chosen again from the menu…
  one.core.emit({ kind: 'chose', skill: SKILL.JETPACK })
  expect(one.jetpack.worn(one.pig)).toBe(true)
  // …and the draw stamps mode 4's thrown row again (0x493C89,
  // `weapons/fire/weapon-in-hand-stamp.md`).
  expect(one.core.state.handRow).toBe(HandRow.Thrown)
  // …FIRE flies it again (`turns/kept-turn.md` § FIRE again).
  one.press()
  one.until(() => phase(one) === PilotPhase.Riding)
  expect(amountOf(one.pig.carrying, SKILL.JETPACK)).toBe(0)
})

test('R4 WHEN the pilot lands in water with jetpacks left THEN it is handed back at once, the pack on its back', { tag: '@nodata' }, () => {
  const one = scene(lake(), 2)
  letGo(one, () => one.pig.position.z > 4000)
  // A let-go pilot comes straight down where it let go: over the water.
  one.until(() => landed(one).length > 0)
  expect(landed(one)).toEqual([{ kind: 'pilotLanded', pig: one.pig.id, wet: true }])
  // exe: weapons/jetpack-let-go.md, 0x471CE2..0x471CFE — drawn, 50 in hand
  // and rounds left: `[pig+0x5C]` = 0x19, the pack back on.
  expect(one.jetpack.worn(one.pig)).toBe(true)
  // exe: 0x477208..0x477235 — the water arm calls 0x494570 at once: normal
  // mode, standing in the water, no wait.
  expect(one.core.state.wade).toBeNull()
  expect(one.core.state.spent).toBe(false)
  expect(one.core.state.handRow).toBe(HandRow.Blade)
  expect(one.pig.holding).toBe(SKILL.JETPACK)
  expect(inWater(one.core.query, one.pig.position.x, one.pig.position.z, one.pig.position.y)).toBe(true)
  expect(one.core.state.loco.swimming).toBe(true)
  expect(one.heard.at(-1)).toEqual({ kind: 'cameraReset' })
})

test('R4 …and with none left the back stays empty and 50 is put away', { tag: '@nodata' }, () => {
  const one = scene(lake(), 1)
  letGo(one, () => one.pig.position.z > 4000)
  one.until(() => landed(one).length > 0)
  expect(landed(one)).toEqual([{ kind: 'pilotLanded', pig: one.pig.id, wet: true }])
  // exe: 0x471C12 empties the back and 0x471CF2 finds no rounds; the
  // handback's flag arm puts the skill away (0x494781 → 0x494794).
  expect(one.jetpack.worn(one.pig)).toBe(false)
  expect(one.pig.holding).toBeNull()
  expect(one.core.state.spent).toBe(false)
})

test('#600 R1 WHEN the let-go pilot lands in water while its pack still flies THEN the controls come back on that frame, and its burst does not end the turn',{ tag: '@nodata' }, () => {
  const one = scene(brink(), 2)
  // Let go over the water, as low as the pack allows: just armed, past z = 512.
  letGo(one, () => one.pig.position.z > 600)
  one.until(() => landed(one).length > 0)
  expect(landed(one)).toEqual([{ kind: 'pilotLanded', pig: one.pig.id, wet: true }])
  // The abandoned pack is still in the air, flying back over the drop.
  expect(one.jetpack.state().pack).toMatchObject({ cut: true, sinking: 0 })
  // exe: weapons/jetpack-let-go.md § The turn, 0x477208..0x477235 → 0x494570
  // → 0x494729 — down in water the pig is handed back at once, "the pack, if
  // it is still flying, flying on": normal mode, which holds the pig for
  // nothing of the shot's (the let-go cleared it, 0x435DC3).
  expect(one.core.state.wade).toBeNull()
  expect(one.attack.busy()).toBe(false)
  expect(one.attack.firing()).toBeNull()
  expect(situationOf(one.core).locked).toBe(false)
  expect(one.heard.at(-1)).toEqual({ kind: 'cameraReset' })
  const down = one.heard.length
  // The pack flies on and bursts on its own, far below.
  one.until(() => one.jetpack.state().pack === null)
  const after = one.heard.slice(down)
  expect(after.some((event) => event.kind === 'blasted')).toBe(true)
  // exe: weapons/jetpack.md, 0x434F81 — the burst ends the turn only with the
  // acting pig on it; let go, it ends nothing…
  expect(after.some((event) => event.kind === 'pilotThrown')).toBe(false)
  expect(one.core.state.spent).toBe(false)
  expect(one.core.state.wade).toBeNull()
  // The remake's beat after a blow shows the burst (lib/game/battle/aftermathBeat.ts),
  // and the turn is still the pilot's once it is over.
  one.until(() => one.core.state.aftermath === null)
  expect(one.core.state.spent).toBe(false)
  expect(one.core.state.walkAway).toBeNull()
  expect(one.core.game.currentPig).toBe(one.pig)
  expect(situationOf(one.core).locked).toBe(false)
})

test('#600 R1 WHEN a doused pilot lands in the water while its pack still sinks THEN the controls come back on that frame', { tag: '@nodata' }, () => {
  const one = scene(lake(), 2)
  one.press()
  one.until(() => one.heard.some((event) => event.kind === 'pilotDoused'))
  one.until(() => one.core.state.wade === null)
  // The doused pack is still going down its 25 frames
  // (`weapons/jetpack-doused.md` § The pack sinks and is gone, 0x435F8E).
  expect(one.jetpack.state().pack).toMatchObject({ cut: false })
  expect(one.jetpack.live()).toBe(true)
  // exe: weapons/jetpack-doused.md § The turn comes back in the water,
  // 0x4714B4..0x4714E0 → 0x494570 → 0x494729 — the pig is the player's the
  // moment it lands: the sinking pack holds it for nothing.
  expect(one.attack.busy()).toBe(false)
  expect(situationOf(one.core).locked).toBe(false)
  expect(one.heard.at(-1)).toEqual({ kind: 'cameraReset' })
  const down = one.heard.length
  one.until(() => !one.jetpack.live())
  expect(one.heard.slice(down).some((event) => event.kind === 'cameraReset')).toBe(false)
  expect(one.core.state.spent).toBe(false)
  expect(situationOf(one.core).locked).toBe(false)
})

test('#519 R1 WHEN a ridden pack is doused THEN its pilot is handed back the moment it lands in the water',{ tag: '@nodata' }, () => {
  const one = scene(lake(), 2)
  one.press()
  one.until(() => one.heard.some((event) => event.kind === 'pilotDoused'))
  // exe: weapons/jetpack-doused.md, 0x437CCE — a pack meeting water plunging
  // is put out: no blast, no end of turn; still mode 13 while the pilot falls.
  expect(one.heard.some((event) => event.kind === 'pilotThrown')).toBe(false)
  expect(one.core.state.wade).not.toBeNull()
  one.until(() => one.core.state.wade === null)
  // exe: § The turn comes back in the water, 0x4714B4..0x4714E0 → 0x494570 →
  // 0x494729 — normal mode on the same pig, standing in the water, nobody
  // walking it out (`Pig::MakeForShore` is mode 13's only, 0x470072).
  expect(one.core.state.walkAway).toBeNull()
  expect(one.core.state.spent).toBe(false)
  expect(one.core.game.currentPig).toBe(one.pig)
  expect(inWater(one.core.query, one.pig.position.x, one.pig.position.z, one.pig.position.y)).toBe(true)
  // exe: turns/press-flag.md § The jetpack's pilot, 0x494781..0x4947DD — one
  // jetpack left: 50 stays in hand, the pack on its back.
  expect(one.pig.holding).toBe(SKILL.JETPACK)
  expect(one.jetpack.worn(one.pig)).toBe(true)
  expect(one.core.state.handRow).toBe(HandRow.Blade)
  // The pilot stays where it came down: nothing swims it ashore.
  const at = { x: one.pig.position.x, z: one.pig.position.z }
  for (let k = 0; k < 120; k++) one.step()
  expect([one.pig.position.x, one.pig.position.z]).toEqual([at.x, at.z])
  expect(one.core.state.walkAway).toBeNull()
})

test('#519 R1 standing in the water, FIRE does nothing and the skill menu stays shut; out of it, FIRE flies again', { tag: '@nodata' }, () => {
  const one = scene(lake(), 2)
  one.press()
  one.until(() => one.heard.some((event) => event.kind === 'pilotDoused'))
  one.until(() => one.core.state.wade === null)
  // The doused pack sunk and the shot over.
  one.until(() => !one.jetpack.live() && !one.attack.busy())
  expect(one.core.drowning.soaked(one.pig)).toBeGreaterThan(0)
  // exe: turns/kept-turn.md § The skill menu opens again — 0x468B90 refuses
  // `[pig+0x384]` above 0 (0x492A29): the input layer reads it off the
  // situation (input/battleInput.ts).
  expect(situationOf(one.core).menuShut).toBe(true)
  // exe: weapons/fire/may-act.md, 0x467A88 — `Pig::MayAct` refuses the press
  // while the frames in water are above 0 (asked at 0x493739).
  one.press()
  for (let k = 0; k < 60; k++) one.step()
  expect(one.jetpack.live()).toBe(false)
  expect(one.attack.busy()).toBe(false)
  expect(amountOf(one.pig.carrying, SKILL.JETPACK)).toBe(1)
  // Out of the water — staged: put on the dry shore, as the walk out would.
  one.pig.position = { x: one.pig.position.x, y: 0, z: 0 }
  one.step()
  expect(one.core.drowning.soaked(one.pig)).toBe(0)
  expect(situationOf(one.core).menuShut).toBe(false)
  // exe: turns/kept-turn.md § FIRE again — the pack is on its back, and FIRE
  // flies it.
  one.press()
  one.until(() => phase(one) === PilotPhase.Riding)
  expect(amountOf(one.pig.carrying, SKILL.JETPACK)).toBe(0)
})

// —— senyaak/pigs-of-worldwar#659: the canopy ends on another body ——
//
// `parachute/object-landing.md`; what each touch is, case by case, is
// unit/canopyTouch.spec.ts. Here: the pack, and the turn after it.

/** The other pig, standing wherever the canopy comes down. */
const under: Under = (pilot, other) => {
  other.position = { ...pilot.position, y: 0 }
  return bodiesOf({ pigs: [pilot, other] })(pilot, pilot.position.x, pilot.position.z)
}

/** A hull as wide as the map, in the air. */
const tossed: Under = (pilot) => {
  const hull = standing(1, { x: 0, z: 0 }, { across: 30000, tall: 400 })
  return bodiesOf({ objects: [hull], tossed: [hull.id] })(pilot, 0, 0)
}

/** The pilot lets go high up, and comes down until the canopy has ended. */
const downOn = (one: Scene): void => {
  letGo(one)
  one.until(() => phase(one) === null)
}

test('#659 R3 WHEN a pilot comes down on a pig THEN it is thrown off, the point is the pilot\'s, and the turn goes on', { tag: '@nodata' }, () => {
  const one = scene(dry(), 2, under)
  const { pig, core } = one
  const other = core.everyone()[1]
  const health = other.health
  downOn(one)
  expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'dropLanded', pig: pig.id, wet: false }))
  expect(one.heard).toContainEqual({ kind: 'pilotFallen', pig: pig.id })
  expect(landed(one)).toEqual([])
  // exe: parachute/object-landing.md § Landed on a pig — 0x477695, then
  // 0x470C70: in the air again, up and across.
  expect(core.state.loco.airborne).not.toBeNull()
  expect(core.state.loco.airborne?.vy).toBeLessThan(0)
  // exe: § The pig under, 0x467C08 and 0x467C17..0x467C38 — one point, dealt
  // by the acting pig, the pilot; the turn is ended only for the pig under
  // (0x467C56).
  expect(other.health).toBe(health - 1)
  expect(core.scoreboard.dealt(pig.id)).toBe(1)
  expect(core.state.spent).toBe(false)
  // exe: 0x477652 — the pack back on.
  expect(one.jetpack.worn(pig)).toBe(true)
  // …and once it is at rest the pilot is the player's, in the same turn, by
  // mode 13's wait like any landing on dry ground (weapons/jetpack-let-go.md).
  expect(core.state.wade).not.toBeNull()
  one.until(() => core.state.wade === null)
  expect(core.state.loco.airborne).toBeNull()
  expect(core.state.spent).toBe(false)
  expect(core.state.walkAway).toBeNull()
  expect(core.game.currentPig).toBe(pig)
})

test('#659 R3 the pack goes back on after a pig with no round of it left, and after a lost canopy only with one', { tag: '@nodata' }, () => {
  const onPig = (jetpacks: number): Scene => {
    const one = scene(dry(), jetpacks, under)
    downOn(one)
    return one
  }
  const lost = (jetpacks: number): Scene => {
    const one = scene(dry(), jetpacks, tossed)
    downOn(one)
    return one
  }
  // exe: parachute/object-landing.md § Landed on a pig, 0x477652 — no rounds
  // test.
  const spent = onPig(1)
  expect(amountOf(spent.pig.carrying, SKILL.JETPACK)).toBe(0)
  expect(spent.jetpack.worn(spent.pig)).toBe(true)
  // exe: § Not landed, 0x471BA4..0x471BBE — drawn, and rounds left.
  const left = lost(2)
  expect(left.jetpack.worn(left.pig)).toBe(true)
  const none = lost(1)
  expect(none.jetpack.worn(none.pig)).toBe(false)
})

test('#659 R2 WHEN a pilot loses its canopy THEN it falls as a thrown pig and the turn goes on', { tag: '@nodata' }, () => {
  const one = scene(dry(), 2, tossed)
  const { pig, core } = one
  downOn(one)
  expect(one.heard.some((event) => event.kind === 'dropLanded')).toBe(false)
  expect(one.heard).toContainEqual({ kind: 'pilotFallen', pig: pig.id })
  // exe: § Not landed, 0x470C70 — FLYING, on down at the speed it had
  // (weapons/jetpack-airborne-pig.md § 3).
  expect(core.state.loco.airborne).toMatchObject({ vx: 0, vz: 0, hurled: true, ejected: true })
  expect(core.state.loco.airborne?.vy).toBeGreaterThan(0)
  one.until(() => core.state.wade === null && phase(one) === null)
  expect(core.state.loco.airborne).toBeNull()
  expect(core.state.spent).toBe(false)
  expect(core.game.currentPig).toBe(pig)
})
