// PHASE 002 (domain) — the turn clock is held from the press to the shot.
//
// Read whole in `turns/clock-hold.md` (the disasm repo): the turn clock holds
// in modes 0..4, 8 and 9 by their number and otherwise only while the game's
// flag `[game+0x4D8]` is up. A press of FIRE raises it (0x493B50), `Pig::Shoot`
// lets it go for a skill whose record has no wait and does not watch the hurt
// (0x479FAF), the planted charges' wait arm lets it go when it hands the pig
// back (0x494607), and `Game::EndTurn` raises it (0x4944B0). The battle's
// order is driven by hand — the clock's beat, the fire button, the press's own
// sequence — with the real attack (lib/game/attack.ts) and the rest of the
// battle stubbed quiet.

import { expect, test } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Attack, AttackParts } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import type { BattleCore } from '../src/lib/game/battle/core'
import { fireButton } from '../src/lib/game/battle/firing'
import { listen } from '../src/lib/game/battle/listeners'
import { createState } from '../src/lib/game/battle/state'
import { clockBeat } from '../src/lib/game/battle/turnEnd'
import type { Bullets } from '../src/lib/game/bullets'
import { NO_BODY } from '../src/lib/game/body'
import { ClockHold, letsGoAtShot } from '../src/lib/game/clockHold'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createHealing } from '../src/lib/game/healing'
import type { Heals } from '../src/lib/game/healing'
import { createHiddenBarrel } from '../src/lib/game/hiddenBarrel'
import type { Lobs } from '../src/lib/game/lobs'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { createPockets } from '../src/lib/game/pickpocket'
import { createScoreboard } from '../src/lib/game/scoreboard'
import type { Sights } from '../src/lib/game/sights'
import { SKILL } from '../src/lib/game/skills'
import { PLANTED_SECONDS } from '../src/lib/game/spend'
import type { Strikes } from '../src/lib/game/strikes'
import { terrain } from './fixture'
import { quietGate } from './quietGate'

/** The COMMANDO, whose kit carries the jetpack (lib/game/kits.ts). */
const COMMANDO = 4
/** The ORDERLY, whose kit carries the healing hands (unit/healing.spec.ts). */
const ORDERLY = 11
/** A MINE, the sapper's (lib/game/mines.ts). */
const MINE = 35
/** Every clip 28 frames long — clip 77, the laying clip, is 28
 * (`weapons/fire/press-camera.md`); the rest only need to be long enough. */
const CLIPS = Array.from({ length: 90 }, () => ({ frameCount: 28 }))

interface Scene {
  core: BattleCore
  game: Game
  pig: Pig
  attack: Attack
  heard: BattleEvent[]
  /** Whether the jetpack is up. */
  riding: () => boolean
  /** Press FIRE on the next step. */
  press: () => void
  /** One engine step in the battle's order: the clock's beat, the fire
   * button, then the press's own sequence. */
  step: () => void
}

/**
 * A pig of `pigClass` holding `skill`, alone on flat ground, its turn begun,
 * and nothing else in the world. `other` stands a second pig of the other side
 * 200 in front of it.
 */
const scene = (skill: number, pigClass = COMMANDO, other = false): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, y: 0, heading: 0, body: NO_BODY, pigClass },
      { x: 0, z: other ? 200 : 5000, y: 0, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const pigs = game.players.flatMap((player) => player.pigs)
  const pig = pigs[0]
  pig.holding = skill
  const query = terrain(() => 0)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const state = createState(game, query, () => false)
  state.holding = skill
  const heals = createHealing({ pigs: () => pigs, clips: CLIPS, afflicted: () => false }, bus.emit)
  let up = false
  const parts: AttackParts = {
    shots: { fire: () => true, busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: {
      parked: () => false,
      thrown: () => 0,
      live: () => 0,
      plant: () => true,
      throwOne: () => true
    } as unknown as Lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: heals as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack: {
      begin: () => {
        up = true
        return true
      },
      bailable: () => false,
      bail: () => false,
      live: () => up
    },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    mines: { lay: () => true },
    ejects: { begin: () => true },
    sights: { refuse: () => {}, angle: () => 0 } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: CLIPS,
    bark: () => {},
    // The battle's own wiring (lib/game/battle/core.ts).
    shot: (who, acted) => bus.emit({ kind: 'shot', pig: who.id, skill: acted })
  }
  const attack = createAttack(parts)
  const quiet = { running: () => false }
  const core = {
    ...quietGate(),
    game,
    query,
    bus,
    emit: bus.emit,
    everyone: () => pigs,
    state,
    attack,
    heals,
    pockets: quiet,
    hides: quiet,
    sacrifice: quiet,
    firstAid: quiet,
    shockwave: quiet,
    airStrike: quiet,
    homingAim: { open: () => false },
    swings: { running: () => false },
    grenades: { parked: () => false, laid: () => null, thrown: () => 0 },
    shots: { busy: () => false, bursting: () => false },
    // The pack is on the back until a let-go pilot lands (lib/game/jetpack.ts
    // `worn`); nobody lets go here.
    jetpack: { bailable: () => false, live: () => up, worn: () => true, holds: () => up },
    guided: { live: () => false },
    skipLadder: { used: () => {} },
    scenery: { obstacles: NO_OBSTACLES },
    walkHome: { struck: () => {}, hurt: () => {} },
    training: false,
    hiddenBarrel: createHiddenBarrel(),
    scoreboard: createScoreboard()
  } as unknown as BattleCore
  listen(core)
  let pressed = false
  return {
    core,
    game,
    pig,
    attack,
    heard,
    riding: () => up,
    press: () => {
      pressed = true
    },
    step: () => {
      clockBeat(core, STEP_SECONDS)
      if (pressed) attack.press()
      pressed = false
      fireButton(core, pig)
      attack.update(STEP_SECONDS, pig, state.holding)
      heals.update(STEP_SECONDS, pig)
      attack.settled()
    }
  }
}

/** Steps until `done`, at most `limit`; how many it took. */
const until = (one: Scene, done: () => boolean, limit = 2000): number => {
  let steps = 0
  while (!done() && steps < limit) {
    one.step()
    steps++
  }
  if (!done()) throw new Error(`not done after ${limit} steps`)
  return steps
}

test('R1 the clock runs until a pig presses FIRE, and an ordinary weapon holds it from the press to the end of the turn', { tag: '@nodata' }, () => {
  const one = scene(SKILL.RIFLE)
  const start = one.game.timeLeft
  for (let k = 0; k < 30; k++) one.step()
  // exe: turns/clock-hold.md, 0x48FECD..0x48FEFC — NORMAL MODE (6) with the
  // flag down: the stamp is left alone and the clock runs.
  expect(one.game.timeLeft).toBeCloseTo(start - 30 * STEP_SECONDS, 9)
  one.press()
  one.step()
  // The clock's beat comes before the fire button in a step
  // (lib/game/battle.ts), so it is held from the step after the press.
  const pressedAt = one.game.timeLeft
  // exe: 0x493A98, 0x493B50 — a skill with no gauge writes a charge of 1 and
  // the hold goes up in the same press.
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  // The round leaves and the shot is over…
  until(one, () => !one.attack.busy())
  for (let k = 0; k < 200; k++) one.step()
  // exe: 0x479F98, 0x479FA2 — 7 RIFLE's record watches the hurt, so its shot
  // does not let the hold go, and nothing but `Game::EndTurn` /
  // `Game::NextTurn` writes it again (`turns/clock-hold.md` § who raises it).
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  expect(one.game.timeLeft).toBe(pressedAt)
})

test('R1 a gauge press stops the clock from the first frame of the charge', { tag: '@nodata' }, () => {
  const one = scene(SKILL.GRENADE)
  one.attack.hold(true)
  one.press()
  one.step()
  const pressedAt = one.game.timeLeft
  // exe: 0x493AD8..0x493AE1, 0x493B50 — the gauge charges 0x50 a frame and
  // the hold goes up while the charge is above nought.
  expect(one.attack.charging()).toBe(true)
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  for (let k = 0; k < 20; k++) one.step()
  expect(one.game.timeLeft).toBe(pressedAt)
})

test('R1 WHEN a pig takes off with 50 THEN the turn clock runs during the ride', { tag: '@nodata' }, () => {
  const one = scene(SKILL.JETPACK)
  one.press()
  one.step()
  const pressedAt = one.game.timeLeft
  // exe: 0x493B50 — the press raises the hold; the ten-frame fuse runs under it.
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  until(one, one.riding)
  expect(one.game.timeLeft).toBe(pressedAt)
  // exe: turns/clock-hold.md, 0x479FAF — 50's record (0x4D82A0) has +0x18 = 0
  // and +0x1D = 0, so the take-off lets the hold go…
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  // …and the clock runs through the ride, the shot still busy under it.
  const tookOffAt = one.game.timeLeft
  for (let k = 0; k < 60; k++) one.step()
  expect(one.attack.busy()).toBe(true)
  expect(one.game.timeLeft).toBeCloseTo(tookOffAt - 60 * STEP_SECONDS, 9)
})

test('R1 a clock that runs out during the ride does not cut it: the turn ends once the ride is over', { tag: '@nodata' }, () => {
  const one = scene(SKILL.JETPACK)
  one.press()
  until(one, one.riding)
  one.core.game.hurryTurn(STEP_SECONDS)
  one.step()
  one.step()
  // exe: turns/clock-hold.md, 0x4900FF..0x4901D8 — running out with the press
  // still busy: the clock holds at its end and `[game+0x517]` marks the turn
  // for mode 13 when it is over, which is not entered on the spot.
  expect(one.game.timeLeft).toBeLessThanOrEqual(0)
  expect(one.core.state.walkAway).toBeNull()
  expect(one.core.state.spent).toBe(true)
})

test('R1 a mine lets the clock go at the laying clip key-frame', { tag: '@nodata' }, () => {
  const one = scene(MINE)
  one.press()
  one.step()
  const pressedAt = one.game.timeLeft
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  until(one, () => one.heard.some((event) => event.kind === 'shot'))
  // exe: weapons/fire/press-camera.md — event 65 of clip 77 calls
  // `Pig::Shoot`, and 35's record has neither a wait nor "watch the hurt"
  // (`turns/notes.md` § The per-SKILL wait), so 0x479FAF lets the hold go…
  expect(one.game.timeLeft).toBe(pressedAt)
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  // …and the clock runs through the rest of the clip.
  const laidAt = one.game.timeLeft
  one.step()
  expect(one.attack.busy()).toBe(true)
  expect(one.game.timeLeft).toBeLessThan(laidAt)
})

test('R1 TNT holds the clock until it is laid and the pig handed back, then its four seconds run', { tag: '@nodata' }, () => {
  const one = scene(SKILL.TNT)
  one.press()
  one.step()
  // The planted charge's seconds, set at the press (lib/game/spend.ts) — unchanged.
  expect(one.game.timeLeft).toBe(PLANTED_SECONDS)
  until(one, () => one.heard.some((event) => event.kind === 'shot'))
  // exe: 0x479FA2 — 37's record carries a wait of 400 (+0x18), so its shot
  // does not let the hold go…
  expect(one.core.state.clockHold).toBe(ClockHold.UpUntilHandBack)
  until(one, () => !one.attack.busy())
  expect(one.game.timeLeft).toBe(PLANTED_SECONDS)
  // exe: 0x494607 — …the wait's arm does, handing the pig back once its clip
  // is spent (mode 11), and the four seconds run from there.
  one.step()
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  one.step()
  expect(one.game.timeLeft).toBeLessThan(PLANTED_SECONDS)
})

test('R1 the healing hands hold the clock from the press until the hands land', { tag: '@nodata' }, () => {
  const one = scene(SKILL.HEALING_HANDS, ORDERLY, true)
  const patient = one.game.players[1].pigs[0]
  patient.health = 10
  one.press()
  one.step()
  const pressedAt = one.game.timeLeft
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  until(one, () => one.heard.some((event) => event.kind === 'healed'))
  expect(one.game.timeLeft).toBe(pressedAt)
  // exe: weapons/fire/press-camera.md — the hands land at clip 78's event 65,
  // which calls `Pig::Shoot`; 52's record has neither a wait nor "watch the
  // hurt", so 0x479FAF lets the hold go.
  expect(one.heard).toContainEqual({ kind: 'shot', pig: one.pig.id, skill: SKILL.HEALING_HANDS })
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  one.step()
  expect(one.game.timeLeft).toBeLessThan(pressedAt)
})

test('R1 a picked pocket is the shot at the clip end, whatever the verdict', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['thief'] }],
    spawns: [{ x: 0, z: 0, heading: 0 }]
  })
  const thief = game.players[0].pigs[0]
  thief.carrying.push({ skill: SKILL.PICK_POCKET, amount: 2 })
  const heard: BattleEvent[] = []
  const pockets = createPockets({ pigs: () => [thief], clips: CLIPS, random: () => 0 }, (event) =>
    heard.push(event)
  )
  expect(pockets.begin(thief)).toBe(true)
  expect(heard.some((event) => event.kind === 'shot')).toBe(false)
  while (pockets.running()) pockets.update(STEP_SECONDS, thief)
  // exe: weapons/espionage.md, 0x47361D — the end of 54's clip calls
  // `Pig::Shoot`, nobody in reach or not; its head lets the hold go (0x479FAF).
  expect(heard).toContainEqual({ kind: 'shot', pig: thief.id, skill: SKILL.PICK_POCKET })
  expect(letsGoAtShot(SKILL.PICK_POCKET)).toBe(true)
})

test('R1 62 EJECT PIG holds the clock to the end of the turn: its arm never reaches the shot', { tag: '@nodata' }, () => {
  const one = scene(SKILL.EJECT_PIG)
  one.press()
  one.step()
  const pressedAt = one.game.timeLeft
  for (let k = 0; k < 200; k++) one.step()
  // exe: 0x493A98, 0x493B50 raise it at the press; 62's arm 0x46A3FD..0x46A4C4
  // (`skills/menu.md`) calls no `Pig::Shoot`, and 0x495200 after it writes
  // only the mode — of the flag's writers (`turns/clock-hold.md`) none but
  // `Game::NextTurn` is left.
  expect(one.heard.some((event) => event.kind === 'shot')).toBe(false)
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  expect(one.game.timeLeft).toBe(pressedAt)
})

test('R1 the shot lets the hold go only for a record with neither a wait nor "watch the hurt"', { tag: '@nodata' }, () => {
  // exe: turns/notes.md § The per-SKILL wait — +0x1D is clear on 0, 35..38,
  // 50, 52, 54, 60..64, and +0x18 is 400 on 37 and 38 alone.
  for (const skill of [0, 35, 36, 50, 52, 54, 60, 61, 62, 63, 64]) expect(letsGoAtShot(skill), `${skill}`).toBe(true)
  // 37 and 38 carry the wait; 55 HIDE, 57 SPECIAL OPS, 65 and 66 watch the
  // hurt; the guns and the throws watch it too.
  for (const skill of [7, 19, 29, 37, 38, 51, 53, 55, 56, 57, 58, 65, 66]) expect(letsGoAtShot(skill), `${skill}`).toBe(false)
})

test('R1 a blow on the acting pig raises the hold its shot let go', { tag: '@nodata' }, () => {
  const one = scene(SKILL.JETPACK)
  one.press()
  until(one, one.riding)
  expect(one.core.state.clockHold).toBe(ClockHold.Down)
  one.core.emit({ kind: 'damaged', at: { x: 0, y: 0, z: 0 }, pig: one.pig.id, amount: 5, blow: true })
  // exe: 0x467C56 → `Game::EndTurn`, which raises the hold (0x4944B0).
  expect(one.core.state.clockHold).toBe(ClockHold.Up)
  const hitAt = one.game.timeLeft
  one.step()
  expect(one.game.timeLeft).toBe(hitAt)
})

test('R1 the start of the turn holds the clock (mode 4)', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['acting'] }],
    spawns: [{ x: 0, z: 0, heading: 0 }]
  })
  const full = game.timeLeft
  expect(game.starting).toBe(true)
  // exe: turns/clock-hold.md, 0x48FECD — mode 4, START OF TURN, holds.
  expect(game.tick(1)).toBe(false)
  expect(game.timeLeft).toBe(full)
})
