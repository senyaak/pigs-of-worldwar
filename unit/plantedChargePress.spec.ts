// PHASE 002 (domain) — FIRE with a planted charge, as the exe routes it.
// Pure: the real attack, lobs, turn state, fire button and the two beats a
// press meets after a plant, the rest of the battle inert.
//
// Read out of the exe (weapons/laid-charge-press.md in the disasm repo): the
// shot arm of 37 TNT and 38 SUPER TNT parks the charge on the pig,
// `[pig+0x16C]` (0x47B41D), and puts the skill away (0x47CD83 → 0x4944F0);
// the mines' arm parks nothing (0x47B2C8..0x47B3AC). The handler that hands a
// press to a parked shot, 0x4947F0, runs only in modes 11 and 13 (its callers
// 0x4951CD and 0x495283): the laying clip after the press, any jump, door or
// climb in the four seconds, and the waits at the end of the turn. There it
// turns the press away at 0x494882 for both charges, whose rows carry neither
// the hand-detonate flag (+0x1D) nor the steered shot's 3 (+0x1C), and no
// other read of FIRE runs in those modes. In mode 6, the four seconds
// themselves, the press handler is called only with a skill in hand, and the
// laying put it away. So FIRE never sets a charge off, at any moment of the
// turn: it goes off on its own fuse.
//
// How the remake gets there is its own: a planted charge is left out of
// `Lobs.parked` (the ARMED control set and the press's first branch read it),
// the hand is emptied at the charge's birth (lib/game/attack.ts), and the
// beats at the end of the turn swallow every press. These specs hold the
// player's side of it: what a press does, not which branch took it. The
// jump, door and vehicle modes inside the four seconds are in
// unit/plantedChargeModes.spec.ts, the mine's own four seconds #933's.

import { test, expect } from '@playwright/test'

import { beginAftermath } from '../src/lib/game/aftermath'
import type { Anim } from '../src/lib/game/anim'
import { createAttack } from '../src/lib/game/attack'
import type { Attack } from '../src/lib/game/attack'
import { aftermathBeat } from '../src/lib/game/battle/aftermathBeat'
import type { BattleCore } from '../src/lib/game/battle/core'
import { fireButton } from '../src/lib/game/battle/firing'
import { createState } from '../src/lib/game/battle/state'
import type { BattleState } from '../src/lib/game/battle/state'
import { walkAwayBeat } from '../src/lib/game/battle/turnEnd'
import type { Bullets } from '../src/lib/game/bullets'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Heals } from '../src/lib/game/healing'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Sights } from '../src/lib/game/sights'
import { SKILL } from '../src/lib/game/skills'
import { PLANTED_SECONDS } from '../src/lib/game/spend'
import type { Strikes } from '../src/lib/game/strikes'
import type { WalkAway } from '../src/lib/game/walkAway'
import { terrain } from './fixture'
import { quietGate } from './quietGate'

const SUPER_TNT = 38
const MINE = 35
/** The SAPPER, whose kit carries the mines and the TNT (lib/game/kits.ts). */
const SAPPER = 5
/** Every clip 28 frames long: clip 77, the laying clip, is 28
 * (`weapons/fire/press-camera.md` § How long it lasts). */
const CLIPS = Array.from({ length: 90 }, () => ({ frameCount: 28 }))
/** Steps in the four seconds after the pig is handed back. */
const FOUR_SECONDS = Math.round(PLANTED_SECONDS / STEP_SECONDS)
/** Long enough for any charge's fuse to run out. */
const CAP = 60 / STEP_SECONDS

/** Whatever part of the battle a spec does not stand up: every method of it
 * answers false — nothing running, nothing live, nothing to watch. */
const inert: unknown = new Proxy({}, { get: () => () => false })

interface Rig {
  pig: Pig
  lobs: Lobs
  attack: Attack
  state: BattleState
  core: BattleCore
  /** Every blast's effect, in order. */
  blasts: number[]
  /** How many charges are in the world, and how many mines have come to rest. */
  planted: () => number
  laid: () => number
  /** How many presses reached the HEALING HANDS. */
  heals: () => number
  /** One frame in the battle's order: the end-of-turn beat when it runs,
   * else the fire button and the hands; then the engine's step of the lobs. */
  step: () => void
}

/** A SAPPER on flat ground holding `skill`, its turn begun. */
function rig(skill: number): Rig {
  const blasts: number[] = []
  let laid = 0
  let heals = 0
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: {
        tread: () => false,
        put: () => {
          laid++
          return null
        }
      } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0
    },
    (event) => {
      if (event.kind === 'blasted') blasts.push(event.effect)
    }
  )
  const attack = createAttack({
    shots: { fire: () => false, live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: {
      begin: () => {
        heals++
        return true
      }
    } as unknown as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    sights: { refuse: () => {}, angle: () => 0 } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: CLIPS,
    bark: () => {}
  })
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: SAPPER }]
  })
  game.cutTurnStart()
  const pig = game.players[0].pigs[0]
  pig.holding = skill
  const query = terrain(() => 0)
  const state = createState(game, query, () => false)
  state.holding = skill
  const real = {
    ...quietGate(),
    // No swing running, and none to step in the beat after a blow.
    swings: inert,
    clips: CLIPS,
    game,
    query,
    grenades: lobs,
    attack,
    state,
    emit: () => {},
    skipLadder: { used: () => {} }
  }
  const core = new Proxy(real, {
    get: (target, key) => (Reflect.has(target, key) ? Reflect.get(target, key) : inert)
  }) as unknown as BattleCore
  const step = (): void => {
    if (!walkAwayBeat(core, STEP_SECONDS)) {
      fireButton(core, pig)
      attack.update(STEP_SECONDS, pig, state.holding)
      state.holding = pig.holding
    }
    lobs.update(STEP_SECONDS)
  }
  return {
    pig,
    lobs,
    attack,
    state,
    core,
    blasts,
    planted: () => lobs.all().length,
    laid: () => laid,
    heals: () => heals,
    step
  }
}

/** The frame the charge went down, the frame it went off, and what the hand
 * held after the plant — the whole turn of a pig that planted `skill`. */
interface Turn {
  bornAt: number
  burstAt: number
  blasts: number[]
  uses: number
  hand: Set<number | null>
  /** Whether the four seconds were reached with the charge still lying. */
  lyingThroughFour: boolean
}

/**
 * Plant `skill` and play the turn out: the laying clip (mode 11), the four
 * seconds (mode 6), then the beat at the end of the turn until the charge
 * goes off (mode 13). With `pressing`, FIRE goes down again on every frame
 * after the first.
 */
function plantAndPlay(skill: number, pressing: boolean): Turn {
  const one = rig(skill)
  const turn: Turn = { bornAt: -1, burstAt: -1, blasts: one.blasts, uses: 0, hand: new Set(), lyingThroughFour: false }
  let frame = 0
  const next = (): void => {
    if (pressing) one.attack.press()
    one.step()
    frame++
    if (turn.bornAt < 0 && one.planted() > 0) turn.bornAt = frame
    if (turn.bornAt >= 0) turn.hand.add(one.pig.holding)
    if (turn.burstAt < 0 && one.blasts.length > 0) turn.burstAt = frame
  }
  // The laying press.
  one.attack.press()
  one.step()
  // Mode 11: the fuse and the laying clip, to the pig handed back.
  while (one.attack.busy() && frame < CAP) next()
  // Mode 6: the four seconds.
  for (let i = 0; i < FOUR_SECONDS; i++) next()
  turn.lyingThroughFour = turn.burstAt < 0 && one.planted() === 1
  // Mode 13: the turn's end waits for the charge.
  one.state.walkAway = { update: () => false } as unknown as WalkAway
  while (turn.burstAt < 0 && frame < CAP) next()
  turn.uses = one.state.weaponUses
  return turn
}

for (const [name, skill] of [
  ['TNT', SKILL.TNT],
  ['SUPER TNT', SUPER_TNT]
] as const) {
  test(`R1 R2 ${name}: FIRE pressed on every frame of the turn after the plant does nothing`, { tag: '@nodata' }, () => {
    const quiet = plantAndPlay(skill, false)
    const pressed = plantAndPlay(skill, true)
    // The turn with no press: one charge, born in the clip, lying through the
    // four seconds and going off in the beat at the turn's end on its fuse.
    expect(quiet.bornAt).toBeGreaterThan(0)
    expect(quiet.lyingThroughFour).toBe(true)
    expect(quiet.blasts).toHaveLength(1)
    expect(quiet.uses).toBe(1)
    // exe: weapons/laid-charge-press.md, 0x47CD83 → 0x4944F0 — the laying puts
    // the skill away: nothing is in hand from the charge's birth on
    expect([...quiet.hand]).toEqual([null])
    // exe: weapons/laid-charge-press.md § What 0x4947F0 does with it, 0x494882
    // — in modes 11 and 13 (the clip, the turn's end) the press goes to the
    // parked charge and is turned away: not set off, not steered, and no other
    // read of FIRE runs there; § The four seconds in mode 6 — there the press
    // handler runs only with a skill in hand (0x49156F..0x491580), and the
    // menu is shut (0x492A36). So the turn pressed on every frame is the turn
    // with no press: the same charge, the same birth, the same blast on the
    // same frame of its own fuse, nothing more used and nothing in hand.
    expect(pressed.bornAt).toBe(quiet.bornAt)
    expect(pressed.lyingThroughFour).toBe(true)
    expect(pressed.burstAt).toBe(quiet.burstAt)
    expect(pressed.blasts).toEqual(quiet.blasts)
    expect(pressed.uses).toBe(1)
    expect([...pressed.hand]).toEqual([null])
  })
}

test('R2 in the beat after a blow, with a planted charge lying, a press reaches neither the charge nor the hand', { tag: '@nodata' }, () => {
  const one = rig(SKILL.TNT)
  one.attack.press()
  one.step()
  while (one.attack.busy()) one.step()
  expect(one.planted()).toBe(1)
  // A blow in the four seconds (a mine trodden while running away): the beat
  // after it is a wait of mode 13, 0x495240.
  one.state.aftermath = beginAftermath({ x: 0, y: 0, z: 0 })
  // A hand that answers any press it is given (HEALING HANDS), so a press that
  // reached the pig's own controls would show.
  one.pig.holding = SKILL.HEALING_HANDS
  const lying = one.lobs.all()[0]
  one.attack.press()
  // exe: weapons/laid-charge-press.md, 0x495283 → 0x4947F0 → 0x494882 — mode
  // 13 hands the press to the parked charge, which turns it away; nothing
  // else in mode 13 reads FIRE (0x495275)
  expect(aftermathBeat(one.core, one.pig, STEP_SECONDS)).toBe(true)
  expect(one.heals()).toBe(0)
  expect(one.lobs.all()).toEqual([lying])
  expect(one.blasts).toEqual([])
})

test('R3 a laid mine is not parked: the next press is the pig’s own', { tag: '@nodata' }, () => {
  const one = rig(MINE)
  one.attack.press()
  one.step()
  while (one.attack.busy()) one.step()
  expect(one.laid()).toBe(1)
  // exe: weapons/laid-charge-press.md § Which laid charge is parked — the
  // mines' arm (0x47B2C8..0x47B3AC) leaves without writing `[pig+0x16C]`:
  // nothing is parked on the pig, and nothing it fired lies in the lobs
  expect(one.lobs.parked(one.pig.id)).toBe(false)
  expect(one.lobs.parkedShot(one.pig.id)).toBeNull()
  expect(one.lobs.all()).toEqual([])
  expect(one.attack.elsewhere(one.pig)).toBe(false)
  // A first mine keeps the turn with the menu open (turns/mine-four-seconds.md):
  // the pig takes TNT out and presses again.
  one.pig.holding = SKILL.TNT
  one.state.holding = SKILL.TNT
  one.attack.press()
  one.step()
  // exe: weapons/laid-charge-press.md — with the pointer what it was before
  // the mine (nil), the press in mode 6 goes to the press handler with a
  // skill in hand (0x491580): the TNT is laid
  expect(one.state.weaponUses).toBe(2)
  while (one.attack.busy()) one.step()
  expect(one.planted()).toBe(1)
})

test('R4 in the four seconds a planted charge takes no press: the pig keeps its own controls', { tag: '@nodata' }, () => {
  for (const skill of [SKILL.TNT, SUPER_TNT]) {
    const one = rig(skill)
    one.attack.press()
    one.step()
    while (one.attack.busy()) one.step()
    expect(one.planted(), `${skill}`).toBe(1)
    for (let i = 0; i < FOUR_SECONDS; i++) {
      // exe: weapons/laid-charge-press.md § Where 0x4947F0 runs — only from
      // modes 11 and 13 (0x4951CD, 0x495283); the four seconds are mode 6,
      // whose input goes to the battle input handler 0x492820 (0x4916F6): the
      // walk, the turn, the aim, the jump and the doors. So nothing routes a
      // press to the charge, and the ARMED control set, which freezes the
      // walk keys for a parked shot (lib/game/battle/view.ts), stays down.
      expect(one.lobs.parked(one.pig.id), `${skill} step ${i}`).toBe(false)
      expect(one.attack.elsewhere(one.pig), `${skill} step ${i}`).toBe(false)
      one.step()
    }
    expect(one.planted(), `${skill}`).toBe(1)
  }
})
