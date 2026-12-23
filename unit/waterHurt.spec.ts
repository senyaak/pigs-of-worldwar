// PHASE 002 (domain) — A PIG ONLY THE WATER HAS BITTEN is a hurt pig at the turn's
// end (#919): it brushes itself off, the camera stops on it under twenty points, and
// the sergeant's count of foes left hurt has it. A whole headless battle with a pond
// in it; no installation.
//
// Every damage adds to `[pig+0x1AC]` before `TakeDamage` asks for the cause
// (0x467B41..0x467B53), the water's bite too, which is that same call (0x4700FF,
// 0x470131). The turn-end pass asks that sum and the health and nothing else
// (0x467F5B, 0x497718..0x497725), and forgets it as it reads it (0x467EFD).

import { test, expect } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import { heal, isDead } from '../src/lib/game/health'
import { BRUSHOFF_CLIP, BRUSHOFFS, WATCHED_BELOW } from '../src/lib/game/reaction'
import { POND, POND_REACH, SEEDS, field, files, handOverTo, play } from './sargeField'
import type { Field } from './sargeField'

/** Our turn at its end, DOG on 19 points and in the pond; the rest of either side on
 * what is given. It swims ashore while the turn waits for it (mode 13), and no weapon
 * is fired. */
const swim = (seed: number, ours: number, theirs: number): Field => {
  const on = field(2, seed, { pond: true })
  for (const pig of on.ours) pig.health = ours
  for (const pig of on.theirs) pig.health = theirs
  const [, dog] = on.theirs
  dog.health = 19
  // A step or two from the shore, so that it is out before it drowns.
  dog.position = { ...POND, x: POND.x - POND_REACH + 128 }
  on.heard.length = 0
  return on
}

/** Every damage since `heard` was emptied was a bite of DOG's, and there were some. */
const onlyBitten = (on: Field): void => {
  const hurt = on.heard.flatMap((event) => (event.kind === 'hurt' ? [event.pig] : []))
  expect(new Set(hurt)).toEqual(new Set([on.theirs[1].id]))
  expect(on.heard.some((event) => event.kind === 'damaged'), 'the bite is no blow').toBe(false)
  expect(isDead(on.theirs[1])).toBe(false)
}

/** The brush-offs DOG has worn since `heard` was emptied. */
const brushes = (on: Field): number =>
  on.heard.filter(
    (event) =>
      event.kind === 'clip' &&
      event.pig === on.theirs[1].id &&
      event.index >= BRUSHOFF_CLIP &&
      event.index < BRUSHOFF_CLIP + BRUSHOFFS
  ).length

/** The turn run out, and whether the camera stopped on DOG at its end (mode 16).
 * `each` is run before every step. */
const looked = (on: Field, side: number, each: () => void = () => {}): boolean => {
  const [, dog] = on.theirs
  let seen = false
  on.game.hurryTurn(STEP_SECONDS / 2)
  on.until(`side ${side}'s turn`, () => {
    seen ||= on.engine.battle.view().hurtWatch === dog.id
    each()
    return on.game.players.indexOf(on.game.currentPlayer) === side
  })
  return seen
}

test('#919 a foe the water alone has bitten counts as left hurt: praise one turn in four ahead, silence behind', { tag: '@nodata' }, () => {
  const remarks = (ours: number, theirs: number): string[][] =>
    SEEDS.map((seed) => {
      const on = swim(seed, ours, theirs)
      handOverTo(on, 1)
      onlyBitten(on)
      // Ours, file 15: their turn has begun on the same step, and he may praise them
      // there as it does (file 17, 0x498276).
      return files(on).filter((file) => file.includes('SGEN15'))
    })
  // exe: 0x4984D6..0x4984EA — ahead with `[0x537F20]` over 0, one roll in four.
  const ahead = remarks(50, 5)
  expect(ahead).toContainEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
  expect(ahead).toContainEqual([])
  // exe: 0x498583..0x49858A — behind, a foe left hurt shuts the one in four.
  expect(remarks(5, 50)).toEqual(SEEDS.map(() => []))
})

test('#919 a pig the water alone has bitten brushes itself off, and the camera stops on it under twenty points', { tag: '@nodata' }, () => {
  const on = swim(1, 50, 50)
  expect(looked(on, 1)).toBe(true)
  onlyBitten(on)
  // exe: 0x467F5B..0x467F79 — any damage at all, one reaction.
  expect(brushes(on)).toBe(1)
})

test('#919 bitten and healed to twenty points before the turn is over, it brushes itself off and is not left hurt', { tag: '@nodata' }, () => {
  const on = swim(1, 50, 50)
  const [, dog] = on.theirs
  // Ashore, and healed there: `Pig::Heal` leaves `[pig+0x1AC]` alone
  // (0x467FD0..0x4680CC).
  let bites = 0
  let healed = false
  const seen = looked(on, 1, () => {
    const now = on.heard.filter((event) => event.kind === 'hurt').length
    if (!healed && now > 0 && now === bites) {
      heal(dog, WATCHED_BELOW)
      healed = true
    }
    bites = now
  })
  onlyBitten(on)
  expect(healed).toBe(true)
  // exe: 0x49771E..0x497725 — the walk's stop asks the health as well.
  expect(seen).toBe(false)
  expect(brushes(on)).toBe(1)
})

test('#919 bitten in one turn, it is not counted again at the end of the next', { tag: '@nodata' }, () => {
  const on = swim(1, 50, 50)
  expect(looked(on, 1)).toBe(true)
  play(on)
  on.heard.length = 0
  // exe: 0x467EFD — the first pass zeroed the sum.
  expect(looked(on, 0)).toBe(false)
  expect(brushes(on)).toBe(0)
})
