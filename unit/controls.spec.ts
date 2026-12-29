// PHASE 002 (domain) — what a key MEANS in each control set. Pure, no Electron.
//
// This is the table that used to be four scattered `if`s, and the scatter is why
// the sights once ended up sharing the fire lock. `lib/game/controls.ts`.

import { test, expect } from '@playwright/test'

import { NO_PAIRS, cursorSteps, modeOf, readControls, verbOf, wakes } from '../src/lib/game/controls'
import { DRIVING_ACTIONS, HELD_ACTIONS } from '../src/renderer/src/input/actions'
import type { CursorKey, CursorStep, Held, Situation } from '../src/lib/game/controls'
import { STILL_STICK } from '../src/lib/game/stick'

const still: Held = {
  walk: 0,
  turn: 0,
  walkKeys: false,
  pairs: NO_PAIRS,
  stick: STILL_STICK,
  aim: 0,
  sighting: false,
  idle: false,
  firing: false,
  fired: false
}
const driving = (over: Partial<Held> = {}): Held => ({ ...still, walk: 1, turn: 1, walkKeys: true, ...over })

const at = (over: Partial<Situation> = {}): Situation => ({
  ending: false,
  pregame: false,
  dropping: false,
  missing: false,
  watching: false,
  starting: false,
  selecting: false,
  inventory: false,
  locked: false,
  charging: false,
  steering: false,
  armed: false,
  looking: false,
  sighting: false,
  downBarrel: false,
  ...over
})

test('the modes fall in priority order', { tag: '@nodata' }, () => {
  expect(modeOf(at())).toBe('battle')
  // exe: 0x492DF1..0x492E7A — the rifle and barrel cams for the guns, the throw
  // camera for everything else.
  expect(modeOf(at({ sighting: true, downBarrel: true }))).toBe('sights')
  expect(modeOf(at({ sighting: true }))).toBe('throwView')
  expect(modeOf(at({ downBarrel: true }))).toBe('battle')
  expect(modeOf(at({ locked: true }))).toBe('locked')
  expect(modeOf(at({ charging: true }))).toBe('charging')
  expect(modeOf(at({ inventory: true }))).toBe('inventory')
  expect(modeOf(at({ starting: true }))).toBe('starting')
  // A committed pig cannot enter the sights…
  expect(modeOf(at({ locked: true, sighting: true }))).toBe('locked')
  // …a filling gauge beats the lock, because it is what set it…
  expect(modeOf(at({ locked: true, charging: true }))).toBe('charging')
  // …a menu beats both…
  expect(modeOf(at({ inventory: true, locked: true, charging: true }))).toBe('inventory')
  // …and the beat at the top of a turn beats the lot.
  expect(modeOf(at({ starting: true, inventory: true, locked: true }))).toBe('starting')
  // …except the MISSION being over, which outlives everything: whatever the pig
  // was in the middle of, it is not doing it any more (lib/game/endOfGame.ts).
  expect(modeOf(at({ ending: true }))).toBe('ending')
  expect(modeOf(at({ ending: true, starting: true, inventory: true }))).toBe('ending')
  // …and the opening DROP sits between the two: it beats the turn's own beat,
  // whose clock has not started while the squad is in the air, and it loses to
  // a mission that is over.
  expect(modeOf(at({ dropping: true }))).toBe('dropping')
  expect(modeOf(at({ dropping: true, starting: true, locked: true }))).toBe('dropping')
  expect(modeOf(at({ dropping: true, ending: true }))).toBe('ending')
})

test('COMING DOWN answers the chute and nothing else', { tag: '@nodata' }, () => {
  // The drop stops the whole battle (lib/game/battle.ts returns out of its step
  // for every frame of it), so nothing here drives.
  expect(readControls('dropping', driving({ aim: 1, firing: true }))).toMatchObject({
    walk: 0,
    turn: 0,
    aim: 0,
    firing: false
  })
  // exe: 0x490BEC, 0x49112C — ONE key answers, FIRE // SELECT's bit 0x20 fresh,
  // and it cuts the canopies (`parachute/cut-inputs.md`). It is deliberately not the
  // beat's "any key": the GET READY card belongs to the ground, and while the
  // chute cut went through `beginTurn` it spent that card as well — then the
  // floor under the beat stopped the cut working at all.
  expect(verbOf('dropping', 'fire')).toBe('cutChute')
  expect(verbOf('dropping', 'jump')).toBe(null)
  for (const action of HELD_ACTIONS) {
    if (action === 'fire') continue
    expect(verbOf('dropping', action), action).toBe(null)
  }
  expect(verbOf('dropping', 'endTurn')).toBe(null)
  expect(verbOf('dropping', 'skills')).toBe(null)
})

test('the ENDING drives nothing, and any key puts the battle away', { tag: '@nodata' }, () => {
  expect(readControls('ending', driving({ aim: 1, firing: true }))).toMatchObject({
    walk: 0,
    turn: 0,
    aim: 0,
    firing: false
  })
  // Any key at all, which is what the exe's own way out of mode 2 is — and the
  // engine is what refuses one that comes too early (`HOLD_SECONDS`).
  for (const action of HELD_ACTIONS) expect(verbOf('ending', action)).toBe('leaveMission')
  expect(verbOf('ending', 'jump')).toBe('leaveMission')
})

test('in the BATTLE all three axes drive', { tag: '@nodata' }, () => {
  const intent = readControls('battle', driving({ aim: 1 }))
  expect(intent).toMatchObject({ walk: 1, turn: 1, aim: 1, sighting: false })
  // …and the VIEW key held over a hand that does not aim: the set is still
  // the walk's, and the key goes through as a fact about the CAMERA — the TR
  // cam over an empty hand (lib/game/sights.ts, docs/history/view.md).
  const looking = readControls('battle', driving({ sighting: true }))
  expect(looking).toMatchObject({ walk: 1, turn: 1, sighting: true })
})

test('down the SIGHTS the walk POINTS instead, and the turn still turns', { tag: '@nodata' }, () => {
  // The exe leaves LEFT and RIGHT turning the pig and puts the elevation on the
  // pad's vertical, which is what FORWARD and BACK are here.
  const intent = readControls('sights', driving())
  expect(intent.walk).toBe(0)
  expect(intent.turn).toBe(1)
  expect(intent.sighting).toBe(true)
  // exe: weapons/fire/aim-view-input.md, 0x495B83..0x495B95 — FORWARD lowers
  // the aim; 0x495C3E..0x495C4E — BACK raises it.
  expect(intent.aim).toBe(-1)
  expect(readControls('sights', driving({ walk: -1 })).aim).toBe(1)
  // exe: § The ANGLE keys are not read down the sights — 0x400 and 0x800 are
  // tested nowhere on the arm.
  expect(readControls('sights', driving({ walk: 0, aim: 1 })).aim).toBe(0)
  expect(readControls('sights', driving({ walk: 1, aim: 1 })).aim).toBe(-1)
})

test('a pair held together is told to the sights and the targeting view alone', { tag: '@nodata' }, () => {
  // exe: 0x495B30..0x495B3B — down the sights a pair leaves its ramp; 0x4962AC,
  // 0x4962AE — on the targeting cursor FORWARD wins. The axes lose both.
  const pairs = { walk: true, turn: false }
  const held = driving({ walk: 0, pairs })
  for (const mode of ['sights', 'steering'] as const) expect(readControls(mode, held).pairs, mode).toEqual(pairs)
  for (const mode of ['battle', 'throwView', 'looking', 'charging', 'locked'] as const) {
    expect(readControls(mode, held).pairs, mode).toEqual(NO_PAIRS)
  }
})

test('in the THROW camera the ANGLE keys aim and the turn turns', { tag: '@nodata' }, () => {
  // exe: weapons/fire/aim-view-input.md § The other arms, 0x495883..0x49590A.
  expect(readControls('throwView', driving({ walk: 0, aim: 1 }))).toMatchObject({ walk: 0, turn: 1, aim: 1, sighting: true })
  expect(readControls('throwView', driving({ walk: 0, aim: -1 })).aim).toBe(-1)
})

test('in the INVENTORY nothing drives', { tag: '@nodata' }, () => {
  const intent = readControls('inventory', driving())
  expect(intent).toMatchObject({ walk: 0, turn: 0, aim: 0, sighting: false })
})

test('the CURSOR takes a step a press: up or down, then left or right', { tag: '@nodata' }, () => {
  const steps = (...keys: CursorKey[]): CursorStep[] => cursorSteps((key) => keys.includes(key))
  expect(steps()).toEqual([])
  // exe: bit 1 is up (0x493096), 2 down (0x493143), 4 left (0x4931C2) and 8
  // right (0x49326D).
  expect(steps('walkForward')).toEqual([{ dx: 0, dy: -1 }])
  expect(steps('walkBack')).toEqual([{ dx: 0, dy: 1 }])
  expect(steps('turnLeft')).toEqual([{ dx: -1, dy: 0 }])
  expect(steps('turnRight')).toEqual([{ dx: 1, dy: 0 }])
  // exe: 0x4931BC — either arm of the first pair goes on to the second.
  expect(steps('turnRight', 'walkBack')).toEqual([{ dx: 0, dy: 1 }, { dx: 1, dy: 0 }])
  // exe: 0x493098, 0x4931C4 — bit 2 is asked only when bit 1 is no press, and
  // bit 8 when bit 4 is none.
  expect(steps('walkForward', 'walkBack', 'turnLeft', 'turnRight')).toEqual([{ dx: 0, dy: -1 }, { dx: -1, dy: 0 }])
})

test('LOCKED stops everything, fire included — it is not a lock with a hole', { tag: '@nodata' }, () => {
  const intent = readControls('locked', driving({ aim: 1, firing: true }))
  expect(intent).toMatchObject({ walk: 0, turn: 0, aim: 0, firing: false })
})

test('CHARGING is the fire key and nothing else — play: "там просто другой контроллер"', { tag: '@nodata' }, () => {
  // The gauge's own set. Its whole job is to see the button come UP, which is what
  // the exe's split needs (0x493796: the press charges, the release throws), and
  // it steers with nothing.
  const intent = readControls('charging', driving({ aim: 1, firing: true }))
  expect(intent).toMatchObject({ walk: 0, turn: 0, aim: 0 })
  expect(intent.firing).toBe(true)
})

test('the fire key is held where a mode has one, and dropped where it does not', { tag: '@nodata' }, () => {
  for (const mode of ['battle', 'sights', 'throwView', 'charging'] as const) {
    expect(readControls(mode, { ...still, firing: true }).firing).toBe(true)
  }
  for (const mode of ['inventory', 'locked', 'starting'] as const) {
    expect(readControls(mode, { ...still, firing: true }).firing).toBe(false)
  }
})

test('the PRESS travels beside the hold, and never comes out of it', { tag: '@nodata' }, () => {
  // A mode that reads the fire key gets both; one that does not gets neither.
  for (const mode of ['battle', 'sights', 'throwView', 'charging', 'armed'] as const) {
    expect(readControls(mode, { ...still, firing: true, fired: true }).fired).toBe(true)
  }
  for (const mode of ['inventory', 'locked', 'starting'] as const) {
    expect(readControls(mode, { ...still, firing: true, fired: true }).fired).toBe(false)
  }
  // And the point of carrying it separately: a key that is DOWN without having
  // just gone down is not a press. Leaving a set that reads the key as up — the
  // lock, while a shot is in the air — would otherwise look like one, and the
  // grenade that came out the far side went off the frame it appeared.
  expect(readControls('armed', { ...still, firing: true }).fired).toBe(false)
})

test('STARTING has one rule: any key starts the turn, whatever the key is', { tag: '@nodata' }, () => {
  // And it cannot simply CONSUME the key, which is the trap: a held key never
  // produces a one-shot verb, so a set that swallowed the axes could not be ended
  // by them. The caller starts the turn and then re-reads the same input in the
  // set that follows (`liveMode` in ui/battle.ts).
  for (const action of ['jump', 'fire', 'skills', 'endTurn', 'walkForward']) {
    expect(verbOf('starting', action)).toBe('beginTurn')
  }
})

test('…and the beat needs INPUT to end it, which is what a poll cannot assume', { tag: '@nodata' }, () => {
  // The gate the per-frame poll needs. A poll runs whether the player touched
  // anything or not, so without this `starting` resolves on the first frame of
  // every turn and the beat is never seen — one of the three things the first
  // attempt at polling died on (`input/battleInput.ts`).
  expect(wakes(still, 0)).toBe(false)
  expect(wakes(driving(), 0)).toBe(true)
  // A one-shot press counts even though nothing is HELD — that is the whole
  // point of counting them separately.
  expect(wakes(still, 1)).toBe(true)
  // …and so does every axis on its own, plus both of the held verbs — and a
  // bound key that does nothing else: the beat tests the whole word
  // (exe: 0x4911FC; `frontend/battle-input-bits.md` § The readers that take any key).
  for (const over of [{ walk: -1 }, { turn: 1 }, { aim: -1 }, { firing: true }, { sighting: true }, { idle: true }]) {
    expect(wakes({ ...still, ...over }, 0)).toBe(true)
  }
})

test('the JUMP key jumps and does nothing else', { tag: '@nodata' }, () => {
  // exe: `frontend/control-bindings.md` — JUMP is word 6, bit 0x40, and FIRE //
  // SELECT word 5, bit 0x20: two keys, so the menu's SELECT and the canopies'
  // knife are never the jump's.
  expect(verbOf('battle', 'jump')).toBe('jump')
  // exe: 0x4928DC — the aim view reaches no jump from its own input branch.
  expect(verbOf('sights', 'jump')).toBeNull()
  expect(verbOf('throwView', 'jump')).toBeNull()
  for (const mode of ['inventory', 'locked', 'charging', 'steering', 'armed', 'looking'] as const) {
    expect(verbOf(mode, 'jump'), mode).toBeNull()
  }
})

test('FIRE // SELECT takes the skill in the menu, ACTION // CANCEL shuts it', { tag: '@nodata' }, () => {
  // exe: 0x4932E4..0x4934A6 — the menu's SELECT is FIRE's bit 0x20;
  // 0x4934B7..0x4934F3 — bit 0x10 shuts it with the skill kept.
  expect(verbOf('inventory', 'fire')).toBe('choose')
  expect(verbOf('inventory', 'action')).toBe('closeInventory')
  // exe: 0x493020, read whole, never tests WEAPONS MENU's own bit
  // (`turns/kept-turn.md` § Choosing from the menu).
  expect(verbOf('inventory', 'skills')).toBeNull()
  expect(verbOf('inventory', 'endTurn')).toBeNull()
})

test('ACTION is the door or the put-away, and the put-away alone in the aim view', { tag: '@nodata' }, () => {
  // exe: 0x49293C..0x4929D9 the door in the walking handler, 0x4936D1..0x49372B
  // the put-away in the press handler, which is run in the aim view too
  // (0x491580) where the first is not.
  expect(verbOf('battle', 'action')).toBe('action')
  expect(verbOf('sights', 'action')).toBe('putAway')
  expect(verbOf('throwView', 'action')).toBe('putAway')
  // exe: 0x4936D1..0x4936FD — and with a targeting view up, which it closes
  // (`weapons/targeting.md`); lib/game/battle/actionKey.ts keeps it off a
  // missile in flight and a canopy, which share the set.
  expect(verbOf('steering', 'action')).toBe('putAway')
  // exe: 0x492958, 0x4936E5 — neither while a charge builds.
  for (const mode of ['locked', 'charging', 'armed', 'looking'] as const) {
    expect(verbOf(mode, 'action'), mode).toBeNull()
  }
  // …and it is a one-shot: the press is a FRESH bit and nothing about it is held.
  expect(HELD_ACTIONS).not.toContain('action')
  expect(DRIVING_ACTIONS).not.toContain('action')
})

test('a locked or charging pig cannot open its inventory or end its turn', { tag: '@nodata' }, () => {
  for (const mode of ['locked', 'charging'] as const) {
    expect(verbOf(mode, 'skills')).toBeNull()
    expect(verbOf(mode, 'endTurn')).toBeNull()
    // exe: the canopy cut is modes 1 and 4 alone, so a pig that is not coming
    // down cuts nothing (`parachute/notes.md` § The player can cut the canopy).
    expect(verbOf(mode, 'fire')).toBeNull()
  }
})

test('ending a turn goes through the SKILL, and only on FIRE', { tag: '@nodata' }, () => {
  // Play, twice: "закончить ход вообще можно только через умение", then "пропуск
  // хода должен применяться на стрелять — а не на выборе". So the verb only takes
  // skill 65 IN HAND; the scene's fire handler is what applies it. There is no key
  // bound to it at all now — the dashboard button is the only thing that gets here.
  expect(verbOf('battle', 'endTurn')).toBe('holdSkipTurn')
})

test('the aim view cannot open the inventory', { tag: '@nodata' }, () => {
  // Play: "инвентарь работает во время прицеливания" — it should not.
  expect(verbOf('sights', 'skills')).toBeNull()
  expect(verbOf('throwView', 'skills')).toBeNull()
})

test('a live grenade gets its OWN set, or it could never be set off', { tag: '@nodata' }, () => {
  // Play found this the moment `locked` stopped letting fire through: "пока
  // граната летит — не могу взорвать её". `armed` beats the lock and passes the
  // one key that matters.
  expect(modeOf(at({ armed: true, locked: true }))).toBe('armed')
  expect(readControls('armed', driving({ firing: true }))).toMatchObject({
    walk: 0,
    turn: 0,
    aim: 0,
    firing: true
  })
})

test('the camera a blast took gets its own set: the aim-view key and the walk keys, nothing else', { tag: '@nodata' }, () => {
  // exe: weapons/fire/follow-camera.md § By hand — in the wait the sights
  // input runs while the aim-view key is held (0x495275), and in camera mode 2
  // its arm turns and tilts the view with the walk keys (0x49647C); it is the
  // turn's end, so nothing else is driven. It beats the lock the spent turn
  // holds.
  expect(modeOf(at({ looking: true, locked: true }))).toBe('looking')
  expect(modeOf(at({ looking: true, armed: true }))).toBe('armed')
  expect(readControls('looking', driving({ aim: 1, sighting: true, firing: true }))).toMatchObject({
    walk: 1,
    turn: 1,
    walkKeys: true,
    sighting: true,
    aim: 0,
    firing: false
  })
  expect(verbOf('looking', 'skills')).toBeNull()
})

test('the sights are NOT a lock — play caught that one', { tag: '@nodata' }, () => {
  // "там должен включаться другой контрол сет — выключаться должно когда выстрел
  // нажал, не прицел."
  const sighted = readControls('sights', driving())
  expect(sighted.turn).not.toBe(0)
  expect(sighted.aim).not.toBe(0)
  expect(verbOf('sights', 'endTurn')).toBe('holdSkipTurn')
})
