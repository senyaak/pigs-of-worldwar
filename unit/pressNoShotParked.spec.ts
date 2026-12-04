// PHASE 002 (domain) — with no shot PARKED on the pig, a FIRE press is the
// pig's own, sub-shells in the air or not. Pure.
//
// Read out of the exe (weapons/missiles.md in the disasm repo, § The pad
// STEERS the shot the camera rides, 0x494829): the battle input handler reads
// the pig's `[pig+0x16C]`, the shot the fire arm parked there, and only when it
// is nil does the press go on to the pig's own controls. § Which shots one
// press reaches: an AIRBURST's end leaves that pointer nil (its arm reaches
// the destructor's tail through 0x4357F4, and the tail writes nil, 0x4358BB),
// so from the burst on nothing is parked while its five sub-shells fall —
// until one of them ends, which hands the pointer to a neighbour
// (0x4358C3..0x4358D9).
//
// What the pig's own controls then do is the remake's path with nothing in
// the air: the hand answers it (lib/game/attack.ts), and the turn's ONE BLOW
// rule (lib/game/battle/firing.ts) and the beat after a blow
// (lib/game/battle/aftermathBeat.ts) take it as they take any press. With the
// airburst still in hand that answer is nothing whichever way the press goes —
// the throw's own sequence refuses a second one until its shots are down — so
// these specs put a hand in the trotters that answers ANY press it reaches,
// and count whether it was reached.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Attack } from '../src/lib/game/attack'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { beginAftermath } from '../src/lib/game/aftermath'
import { aftermathBeat } from '../src/lib/game/battle/aftermathBeat'
import { fireButton } from '../src/lib/game/battle/firing'
import { createState } from '../src/lib/game/battle/state'
import type { BattleState } from '../src/lib/game/battle/state'
import type { BattleCore } from '../src/lib/game/battle/core'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { SKILL } from '../src/lib/game/skills'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Bullets } from '../src/lib/game/bullets'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import { terrain } from './fixture'

const AIRBURST = 31
const PYROTECH = 3
const STEP = 1 / 60
/** Frames the gauge is held before the release throws. */
const HELD_FRAMES = 30
/** Frames after the shell leaves that the press bursting it comes. */
const PRESS_AFTER = 10
const AIM = 0x300

/** Whatever part of the battle a spec does not stand up: every method of it
 * answers false — nothing running, nothing live, nothing to watch. */
const inert: unknown = new Proxy({}, { get: () => () => false })

interface Rig {
  pig: Pig
  lobs: Lobs
  attack: Attack
  state: BattleState
  core: BattleCore
  /** How many shots have left a hand, and every blast's effect, in order. */
  fired: () => number
  blasts: number[]
  /** How many presses reached the HEALING HANDS and the SUICIDE. */
  heals: () => number
  sacrifices: () => number
  /** One frame of the attack and the lobs. */
  step: () => void
}

/** A PYROTECH on flat ground holding a 31 AIRBURST, on the REAL attack, lobs,
 * turn state and fire button; the rest of the battle inert. */
function rig(): Rig {
  const blasts: number[] = []
  let fired = 0
  let heals = 0
  let sacrifices = 0
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0
    },
    (event) => {
      if (event.kind === 'fired') fired++
      if (event.kind === 'blasted') blasts.push(event.effect)
    }
  )
  const attack = createAttack({
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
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
    sacrifice: {
      begin: () => {
        sacrifices++
        return true
      }
    },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    mines: { lay: () => false },
    sights: { refuse: () => {}, angle: () => AIM } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: PYROTECH }]
  })
  const pig = game.players[0].pigs[0]
  pig.holding = AIRBURST
  const state = createState(game, terrain(() => 0), () => false)
  state.holding = AIRBURST
  const real = { game, grenades: lobs, attack, state, emit: () => {}, skipLadder: { used: () => {} } }
  const core = new Proxy(real, {
    get: (target, key) => (Reflect.has(target, key) ? Reflect.get(target, key) : inert)
  }) as unknown as BattleCore
  const step = (): void => {
    attack.update(STEP, pig, AIRBURST)
    lobs.update(STEP)
  }
  return {
    pig,
    lobs,
    attack,
    state,
    core,
    fired: () => fired,
    blasts,
    heals: () => heals,
    sacrifices: () => sacrifices,
    step
  }
}

/** The attack's own press, as the bare attack specs drive it. */
const attackPress = (one: Rig): string => {
  one.attack.press()
  return one.attack.begin(one.pig, one.pig.holding)
}

/** The turn's fire button, ONE BLOW A TURN and all. */
const buttonPress = (one: Rig): void => {
  one.attack.press()
  fireButton(one.core, one.pig)
}

/**
 * Throw the airburst with `press` and burst it with a second `press`
 * PRESS_AFTER frames after it leaves; back with its five sub-shells falling.
 */
function burstInFlight(one: Rig, press: (one: Rig) => unknown): void {
  const { attack, lobs, fired, blasts, step } = one
  attack.hold(true)
  press(one)
  expect(attack.charging()).toBe(true)
  let leftAt: number | null = null
  for (let frame = 0; frame < 600 && blasts.length === 0; frame++) {
    if (frame === HELD_FRAMES) attack.hold(false)
    if (leftAt === null && fired() === 1) leftAt = frame
    if (leftAt !== null && frame - leftAt === PRESS_AFTER) press(one)
    step()
  }
  // exe: weapons/missiles.md, 0x494839 → 0x435B90 — row 0 carries +0x1D, so
  // the second press bursts it where it flies (its 0x5A; unit/handDetonate.spec.ts)
  expect(blasts).toEqual([0x5a])
  // exe: weapons/cluster.md, 0x4333DC — and its five sub-shells are out
  expect(lobs.thrown()).toBe(5)
  // exe: weapons/missiles.md § Which shots one press reaches — the AIRBURST's
  // arm ends at 0x4357F4, so the tail leaves `[pig+0x16C]` nil (0x4358BB)
  expect(lobs.parked(one.pig.id)).toBe(false)
}

test('R1: with the sub-shells falling and nothing parked, a press reaches the pig’s own controls', { tag: '@nodata' }, () => {
  // What the pig's own controls do with a press and nothing in the air: SKIP
  // TURN in the trotters answers it.
  const empty = rig()
  empty.pig.holding = SKILL.SKIP_TURN
  expect(attackPress(empty)).toBe('skip')

  const one = rig()
  burstInFlight(one, attackPress)
  one.pig.holding = SKILL.SKIP_TURN
  // exe: weapons/missiles.md, 0x494829 — `[pig+0x16C]` nil, so the press goes
  // to the pig's own controls and not to a shot: answered as with nothing in
  // the air (the sub-shells swallowed it before)
  expect(attackPress(one)).toBe('skip')
  // …and none of the sub-shells was set off by it.
  expect(one.blasts).toEqual([0x5a])
  expect(one.lobs.thrown()).toBe(5)
})

test('UNCHANGED: through the turn’s fire button that press meets the one blow already struck', { tag: '@nodata' }, () => {
  // With nothing in the air: a pig that has struck has its press swallowed,
  // whatever it holds but the four exempt hands (lib/game/battle/firing.ts).
  const empty = rig()
  empty.state.struck = true
  empty.pig.holding = SKILL.SUICIDE
  buttonPress(empty)
  expect(empty.sacrifices()).toBe(0)

  const one = rig()
  burstInFlight(one, buttonPress)
  // The throw struck the turn's one blow.
  expect(one.state.struck).toBe(true)
  // exe: weapons/missiles.md, 0x494829 — the press is the pig's own, and the
  // pig's own controls with the turn's blow struck take it as with nothing in
  // the air: swallowed, the hand never reached
  one.pig.holding = SKILL.SUICIDE
  buttonPress(one)
  expect(one.sacrifices()).toBe(0)
  // …and with the airburst back in hand no second one is charged or thrown,
  // while the five sub-shells come down on their own.
  one.pig.holding = AIRBURST
  one.attack.hold(true)
  buttonPress(one)
  expect(one.attack.charging()).toBe(false)
  for (let frame = 0; frame < 600 && one.lobs.thrown() > 0; frame++) one.step()
  expect(one.fired()).toBe(1)
  expect(one.blasts).toEqual([0x5a, 0x4a, 0x4a, 0x4a, 0x4a, 0x4a])
})

test('UNCHANGED: in the beat after a blow that press is swallowed, sub-shells falling or not', { tag: '@nodata' }, () => {
  const one = rig()
  burstInFlight(one, attackPress)
  one.state.aftermath = beginAftermath({ x: 0, y: 0, z: 0 })
  // A hand the beat's exemption would reach (HEALING HANDS answers any press).
  one.pig.holding = SKILL.HEALING_HANDS
  one.attack.press()
  // exe: weapons/missiles.md, 0x494829 — nothing parked, so the press is not
  // the hand-detonator's: the beat takes it as it takes any press of the
  // pig's, and the hand is never reached
  expect(aftermathBeat(one.core, one.pig, STEP)).toBe(true)
  expect(one.heals()).toBe(0)
  expect(one.blasts).toEqual([0x5a])
})

test('UNCHANGED: once a sub-shell has ended the pointer is on its neighbour, and the press goes to that shell', { tag: '@nodata' }, () => {
  const one = rig()
  burstInFlight(one, attackPress)
  for (let frame = 0; frame < 600 && one.lobs.thrown() === 5; frame++) one.step()
  expect(one.lobs.thrown()).toBeGreaterThan(0)
  expect(one.lobs.thrown()).toBeLessThan(5)
  // exe: weapons/missiles.md § Which shots one press reaches — a sub-shell's
  // arm (kind 11, 0x433249) reaches the tail with its flag set, so its end
  // parks its previous, else its next, on the pig (0x4358C3..0x4358D9)
  expect(one.lobs.parked(one.pig.id)).toBe(true)
  const shells = one.blasts.length
  one.pig.holding = SKILL.SKIP_TURN
  // exe: weapons/missiles.md, 0x494839 and 0x494872 — the press goes to that
  // shell, whose row 11 has no +0x1D and is no powered shot, and stops there:
  // nothing goes off, and the pig's own controls are not reached
  expect(attackPress(one)).toBe('none')
  expect(one.blasts).toHaveLength(shells)
})
