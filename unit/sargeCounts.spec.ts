// PHASE 002 (domain) — WHEN the counts behind the sergeant's end-of-turn remark
// are cleared (#919). A whole headless battle on flat ground; no installation.
//
// `turns/sarge-multiplayer.md` § The five counters in the disasm repo. What the
// turn-end pass counted goes as soon as the remark has been asked for
// (0x497885..0x49789D). The deaths at the death sites go in the new-turn block
// (0x48FDB0, 0x48FDB6), which runs the frame after START OF TURN and only for a
// turn that is played: a turn missed has its flag lowered at the handover (0x48F90A),
// and a turn lost never has it raised (0x48F837).

import { test, expect } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import { BITE, POND, SEEDS, blowApart, fell, field, files, handOverTo, play } from './sargeField'
import type { Field } from './sargeField'

test('#919 R1: a pig the poison kills as its turn comes is commiserated for certain with the turn before\'s death site', { tag: '@nodata' }, () => {
  const remarks = SEEDS.map((seed) => {
    const on = field(2, seed)
    const [, dog, fox] = on.theirs
    // Their side behind, and DOG on the poison's ten.
    dog.health = BITE
    fox.health = 5
    on.engine.poison.afflict(dog)
    const [, baker] = on.ours
    blowApart(on, baker)
    handOverTo(on, 1)
    // exe: 0x48F8F2..0x48F91F — on ten points or fewer the turn is missed: the flag
    // of the new-turn block goes down, and the pass kills the pig.
    expect(isDead(dog)).toBe(true)
    on.heard.length = 0
    on.until('our turn again', () => on.game.currentPlayer === on.game.players[0])
    return files(on).slice(0, 1)
  })
  // exe: 0x498571..0x498581 — `[0x537F18]` is still BAKER's, `[0x537F0C]` is DOG's:
  // no roll. Their file, line 5.
  expect(remarks).toEqual(SEEDS.map(() => ['Speech/Sku1/Sarge/SGEN1705.wav']))
})

test('#919 one player: the same poisoned pig\'s side is praised for the foe blown apart the turn before', { tag: '@nodata' }, () => {
  const on = field(1, 1)
  const [, dog, fox] = on.theirs
  dog.health = BITE
  on.engine.poison.afflict(dog)
  // Ours behind even so: 15 against CHARLIE's 50.
  for (const pig of on.ours) pig.health = 5
  // Told by the pig whose turn it is, FOX is a foe (0x467CFA..0x467D06), and the
  // count is not turned round when the turn passes.
  blowApart(on, fox)
  handOverTo(on, 1)
  expect(isDead(dog)).toBe(true)
  // exe: 0x4983CD — a kill from behind: our own turn ended in silence.
  expect(files(on)).toEqual([])
  on.until('our turn again', () => on.game.currentPlayer === on.game.players[0])
  // exe: 0x4983D1..0x4983E7 — their side ahead, `[0x537F14]` still 1: file 03.
  expect(files(on)).toEqual(['Speech/Sku1/Sarge/SGEN0301.wav'])
})

test('#919 a death under the card of a turn nobody could play is no part of the next one', { tag: '@nodata' }, () => {
  const remarks = SEEDS.map((seed) => {
    const on = field(2, seed)
    const [charlie] = on.theirs
    // Ours behind before their turn begins too: a side ahead may be praised as it
    // starts (0x498276), and that would be the turn's one remark (0x498325).
    for (const pig of on.ours) pig.health = 5
    for (const pig of on.theirs) on.engine.freeze.afflict(pig)
    handOverTo(on, 1)
    expect(on.engine.battle.view().missing, 'the side has lost its turn').toBe(true)
    blowApart(on, charlie)
    on.until('our turn', () => on.game.currentPlayer === on.game.players[0])
    play(on)
    // One of ours dead on land and none at a site.
    fell(on, on.ours[1])
    on.heard.length = 0
    handOverTo(on, 1)
    return files(on).slice(0, 1)
  })
  // exe: 0x48FDB6 — the played turn's block cleared `[0x537F18]`, so one turn in four
  // (0x49858C): over the seeds he is silent on some.
  expect(remarks).toContainEqual([])
})

/** What stands while the foe of the next test dies. */
enum Under {
  /** His own remark on the turn before. */
  Line,
  /** The next turn's card. */
  Card
}

for (const under of [Under.Line, Under.Card]) {
  test(`#919 a foe blown apart under ${under === Under.Line ? 'his line' : 'the card'} is not praised at the end of the next turn`, { tag: '@nodata' }, () => {
    for (const seed of SEEDS) {
      const on = field(2, seed)
      const [able, baker, easy] = on.ours
      able.health = 5
      if (under === Under.Line) {
        // Our side behind and dead both ways: he speaks, and CHARLIE goes meanwhile,
        // a foe of the side whose turn it still is.
        fell(on, baker)
        blowApart(on, easy)
        on.game.hurryTurn(STEP_SECONDS / 2)
        on.until('his line', () => on.engine.battle.view().sergeant)
        blowApart(on, on.theirs[0])
      } else {
        // EASY goes under their card.
        baker.health = 5
        handOverTo(on, 1)
        on.until('their card', () => on.game.starting)
        blowApart(on, easy)
      }
      on.until('their turn', () => on.game.currentPlayer === on.game.players[1])
      play(on)
      on.heard.length = 0
      handOverTo(on, 0)
      // exe: 0x48FDB0 — the block after the card cleared `[0x537F14]`, and with no foe
      // dead and none left hurt the side ahead hears nothing (0x4984C4..0x4984DD).
      // Only what comes before our own card is this turn's.
      const ours = on.heard.findIndex((event) => event.kind === 'turnBegan')
      const before = on.heard.slice(0, ours < 0 ? undefined : ours)
      expect(before.filter((event) => event.kind === 'sergeant'), `seed ${seed}`).toEqual([])
    }
  })
}

/** What he says between the start of a missed turn, its pig just dead of the poison,
 * and the next side's turn. */
const missedEnd = (on: Field, side: number): string[] => {
  on.heard.length = 0
  on.until(`side ${side}'s turn`, () => on.game.players.indexOf(on.game.currentPlayer) === side)
  return files(on).slice(0, 1)
}

/** This pig on the poison's ten: dead as its turn comes. */
const doom = (on: Field, pig: Pig): void => {
  pig.health = BITE
  on.engine.poison.afflict(pig)
}

test('#919 two turns missed in a row start no count again', { tag: '@nodata' }, () => {
  const remarks = SEEDS.map((seed) => {
    const on = field(2, seed)
    const [able, baker, easy] = on.ours
    const [, dog] = on.theirs
    doom(on, dog)
    // BAKER blown apart in our turn; the two left are both on the poison, so that
    // whichever comes next is missed too.
    blowApart(on, baker)
    for (const pig of [able, easy]) {
      doom(on, pig)
      pig.health = 5
    }
    handOverTo(on, 1)
    expect(isDead(dog)).toBe(true)
    missedEnd(on, 0)
    expect([able, easy].filter(isDead).length, 'our turn is missed too').toBe(1)
    return missedEnd(on, 1)
  })
  // exe: `refs 537F18` — nothing but the block zeroes it (0x48FDB6), so BAKER is in it
  // still, and the dead of the pass before is not a foe here: its count went with
  // that turn's remark (0x49788B). Certain, line 5, or 6 when the first turn's own
  // one in four had taken 5.
  for (const remark of remarks) expect(remark[0]).toMatch(/SGEN150[56]\.wav$/)
})

test('#919 the poisoned pig dying in water is a site death itself: no certainty', { tag: '@nodata' }, () => {
  const remarks = SEEDS.map((seed) => {
    const on = field(2, seed, { pond: true })
    const [charlie, dog, fox] = on.theirs
    doom(on, dog)
    for (const pig of [charlie, fox]) pig.health = 5
    blowApart(on, on.ours[1])
    handOverTo(on, 1)
    expect(isDead(dog)).toBe(true)
    // Dead this step and not yet stepped as a corpse: it lies in the pond.
    dog.position = { ...POND }
    const said = missedEnd(on, 0)
    expect(on.heard.some((event) => event.kind === 'dying' && event.wet), 'it drowns').toBe(true)
    return said
  })
  // exe: 0x46F5FD — `[0x537F18]` is 2 and `[0x537F0C]` 0: one in four (0x49858C).
  expect(remarks).toContainEqual([])
})

/** A foe of ours, FOX, blown apart in our turn, then their own pig dead of the poison
 * as their turn comes. The remark, over the seeds; under SELECT PIG at the pick. */
const lossCountedAsFoe = (theyLead: boolean, selectPig: boolean): string[][] =>
  SEEDS.map((seed) => {
    const on = field(2, seed, { selectPig })
    const [charlie, dog, fox] = on.theirs
    // SELECT PIG keeps the cursor on the side's first pig (0x48F870..0x48F8BB).
    const [doomed, left] = selectPig ? [charlie, dog] : [dog, charlie]
    doom(on, doomed)
    if (theyLead) for (const pig of on.ours) pig.health = 5
    else left.health = 5
    blowApart(on, fox)
    handOverTo(on, 1)
    const said = missedEnd(on, 0)
    expect(isDead(doomed)).toBe(true)
    return said
  })

test('#919 a side ahead is praised for the loss of its own pig in the turn before', { tag: '@nodata' }, () => {
  // exe: 0x4984C4..0x4984CB — FOX is in `[0x537F14]` since our turn: no roll.
  expect(lossCountedAsFoe(true, false)).toEqual(SEEDS.map(() => ['Speech/Sku1/Sarge/SGEN1701.wav']))
  // exe: 0x49855F..0x498566 — and behind, the same count leaves it to the roll.
  expect(lossCountedAsFoe(false, false)).toContainEqual([])
})

test('#919 under SELECT PIG the counts are cleared before the pick, so that praise is not given', { tag: '@nodata' }, () => {
  // exe: 0x48F86E goes past the missed turn's test, the block clears the counts and
  // goes to mode 5 (0x48FE61), and the pass kills the pig at the pick (0x491524).
  expect(lossCountedAsFoe(true, true)).toEqual(SEEDS.map(() => []))
})

test('#919 one player: a corpse a lost turn left on land is counted by the next turn\'s pass', { tag: '@nodata' }, () => {
  const on = field(1, 1)
  const [, dog] = on.theirs
  for (const pig of on.theirs) on.engine.freeze.afflict(pig)
  doom(on, dog)
  handOverTo(on, 1)
  expect(on.engine.battle.view().missing, 'the side has lost its turn').toBe(true)
  expect(isDead(dog)).toBe(true)
  on.until('our turn', () => on.game.currentPlayer === on.game.players[0])
  expect(files(on), 'a lost turn has no remark').toEqual([])
  play(on)
  expect(dog.gone, 'it lies there still').toBe(false)
  handOverTo(on, 1)
  // exe: 0x49772F, 0x4977C8..0x4977DF — the pass finds it in state 6 and counts it a
  // foe of ours then, ahead: file 03, line 1.
  expect(files(on)).toEqual(['Speech/Sku1/Sarge/SGEN0301.wav'])
})
