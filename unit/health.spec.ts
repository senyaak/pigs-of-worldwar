// PHASE 002 (domain) — health, damage and dying. Pure, no Electron.
//
// The numbers are the exe's: a per-class table at 0x4d02e0, death below one
// whole point for the causes that kill, a training ground that will not let a pig fall, and a heal
// with no ceiling at all. `damage/notes.md`.

import { test, expect } from '@playwright/test'

import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import {
  CLASS_HEALTH,
  Cause,
  GIB_BELOW,
  TRAINING_FLOOR,
  bleedOut,
  die,
  heal,
  hurt,
  hurtPig,
  isDead,
  kill,
  maxHealthFor
} from '../src/lib/game/health'
import { meleeOf } from '../src/lib/game/melee'

/** A pig as health sees it, and what was announced of it. */
const someone = (
  health: number
): { pig: { id: number; health: number; dead?: boolean }; heard: { all: BattleEvent[]; push: (event: BattleEvent) => void } } => {
  const all: BattleEvent[] = []
  return { pig: { id: 1, health }, heard: { all, push: (event) => void all.push(event) } }
}

test('a grunt has fifty and a heavy far more — health is the CLASS s', { tag: '@nodata' }, () => {
  expect(maxHealthFor(0)).toBe(50)
  expect(maxHealthFor(4)).toBe(130)
  // EVERY reachable class, and the top of each career is the point: the
  // table used to stop at 11, so a MEDIC, a SURGEON and a HERO all lived on
  // a grunt's fifty. Read off the exe's own record (health times 128 at
  // `+0x00` of the 128-byte row at 0x4d02e0).
  expect(CLASS_HEALTH).toHaveLength(17)
  expect(maxHealthFor(11)).toBe(60) // ORDERLY
  expect(maxHealthFor(12)).toBe(80) // MEDIC
  expect(maxHealthFor(13)).toBe(120) // SURGEON
  expect(maxHealthFor(14)).toBe(150) // HERO
  expect(maxHealthFor(16)).toBe(200) // LEGEND, the final mission's own
  // A class off the end of the table dresses as a grunt and lives like one.
  expect(maxHealthFor(99)).toBe(maxHealthFor(0))
})

test('R1 five bayonet swings bring a grunt to nothing, and it is alive still', { tag: '@nodata' }, () => {
  const bayonet = meleeOf(3)!
  const { pig, heard } = someone(maxHealthFor(0))
  for (let swing = 1; swing <= 5; swing++) {
    // exe: damage/dying-body.md § No blow kills on the spot, 0x467D23 — cause 0
    // goes to the tail, the fifth swing with the others: the pig is left at 0.
    expect(hurtPig(pig, bayonet.damage, false, heard.push, Cause.Blow)).toBe('hurt')
    expect(isDead(pig)).toBe(false)
  }
  expect(pig.health).toBe(0)
})

test('the training ground will not let a pig fall', { tag: '@nodata' }, () => {
  const pig = { health: 10 }
  expect(hurt(pig, 50, true)).toBe('spared')
  expect(pig.health).toBe(TRAINING_FLOOR)
})

test('R2 sixty points past dead the blow kills on the spot, and not at sixty', { tag: '@nodata' }, () => {
  // The exe's test is STRICTLY below −0x1e00 (0x467cb1 is a `jge` out), so
  // exactly sixty under is a pig still alive.
  const edge = someone(10)
  expect(hurtPig(edge.pig, 10 - GIB_BELOW, false, edge.heard.push, Cause.Blow)).toBe('hurt')
  expect(isDead(edge.pig)).toBe(false)
  // exe: damage/kill-handler.md, 0x467E33 — the handler adds the health left,
  // negative, to the tally: it is left where it fell.
  expect(edge.pig.health).toBe(-60)
  const { pig, heard } = someone(10)
  expect(hurtPig(pig, 10 - GIB_BELOW + 1, false, heard.push, Cause.Blow)).toBe('gibbed')
  expect(isDead(pig)).toBe(true)
  expect(pig.health).toBe(-61)
  // A hard landing is cause 4, the other one that gibs (exe: 0x467CA8).
  const fallen = someone(GIB_BELOW + 2)
  expect(hurtPig(fallen.pig, 4, false, fallen.heard.push, Cause.Landing)).toBe('gibbed')
})

test('R1 which causes kill a pig left under a point, and which leave it alive', { tag: '@nodata' }, () => {
  // exe: damage/dying-body.md § No blow kills on the spot, 0x467D15..0x467D28 —
  // health at 0x7F or under and the cause neither 0 nor 4.
  const left = (cause: Cause): boolean => {
    const { pig, heard } = someone(5)
    hurtPig(pig, 5, false, heard.push, cause)
    return !isDead(pig)
  }
  expect(left(Cause.Blow), 'a blow, cause 0').toBe(true)
  expect(left(Cause.Landing), 'a hard landing, cause 4').toBe(true)
  expect(left(Cause.Water), 'the water, cause 1').toBe(false)
  expect(left(Cause.Poison), 'the poison, cause 3').toBe(false)
  // exe: 0x467CA8 — only causes 0 and 4 can gib: the water's overkill is the
  // ordinary death.
  const drowned = someone(1)
  expect(hurtPig(drowned.pig, 100, false, drowned.heard.push, Cause.Water)).toBe('died')
})

test('a death is announced with the health the pig died on, and zeroed after', { tag: '@nodata' }, () => {
  // exe: damage/kill-handler.md, 0x467D34 — the kill handler is called first, and
  // adds the health as it stands (0x467E33); 0x467D96 — the zero comes after it.
  const { pig } = someone(-15)
  const heard: [dead: boolean, health: number][] = []
  kill(pig, () => heard.push([isDead(pig), pig.health]), { drowned: true })
  expect(heard).toEqual([[true, -15]])
  expect(pig.health).toBe(0)
})

test('R1 the wound pass kills a pig under a point, and nobody at one', { tag: '@nodata' }, () => {
  const under = someone(-30)
  expect(bleedOut(under.pig, under.heard.push)).toBe(true)
  expect(isDead(under.pig)).toBe(true)
  // exe: damage/dying-body.md § Who kills it, and when, 0x467ECE..0x467EED — a
  // negative health is put up to 0, and the kill is TakeDamage(0, 5), an
  // amount of nothing (0x467EF2..0x467F03): no number comes off the pig.
  expect(under.pig.health).toBe(0)
  expect(under.heard.all).toEqual([{ kind: 'killed', pig: 1 }])
  // exe: damage/dying-body.md, 0x467D15 — 0x80, a whole point, is spared; 0x7F is not.
  const whole = someone(1)
  expect(bleedOut(whole.pig, whole.heard.push)).toBe(false)
  expect(isDead(whole.pig)).toBe(false)
  expect(bleedOut(someone(127 / 128).pig, () => {})).toBe(true)
})

test('healing has no ceiling, because the exe has none', { tag: '@nodata' }, () => {
  const pig = { health: 40 }
  heal(pig, 50)
  expect(pig.health).toBe(90)
  expect(pig.health).toBeGreaterThan(maxHealthFor(0))
  // Nothing happens for nothing.
  heal(pig, 0)
  expect(pig.health).toBe(90)
})

test('the dead are stepped over, by pig and by side', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['a1', 'a2'] },
      { name: 'B', pigNames: ['b1', 'b2'] }
    ],
    spawns: [0, 1, 2, 3].map(() => ({ x: 0, z: 0 }))
  })
  expect(game.currentPig.name).toBe('a1')
  // B's first pig falls: B's turn should field b2, not a corpse.
  die(game.players[1].pigs[0])
  game.endTurn()
  expect(game.currentPlayer.name).toBe('B')
  expect(game.currentPig.name).toBe('b2')
  // And with the whole of B gone, A keeps playing and the battle is not over.
  die(game.players[1].pigs[1])
  game.endTurn()
  expect(game.currentPlayer.name).toBe('A')
  expect(game.over).toBe(false)
  // Everyone down is everyone down.
  for (const player of game.players) for (const pig of player.pigs) die(pig)
  expect(game.over).toBe(true)
})
