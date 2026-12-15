// PHASE 002 (domain) — what a pig says as `Pig::Fire` takes the press of a
// hand-thrown weapon: its attack line, or the medicine ball's sniff. Pure, no
// Electron.
//
// The read is `weapons/fire/throw-sounds.md` § Where the throw is heard
// instead: `Pig::Fire`'s switch (byte map 0x4695CC, table 0x469588) sends 19..22
// and 24..27 to 0x46946D, which asks for the pig's ATTACK line (0x46949C), and
// 33 MEDICINE BALL to 0x4694C5, which plays sound 0x56 at 100/100 at the pig
// (0x4694F4) and says no line.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { AttackParts } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import type { Bullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Heals } from '../src/lib/game/healing'
import type { Lobs } from '../src/lib/game/lobs'
import { pressVoice } from '../src/lib/game/pressVoice'
import type { Sights } from '../src/lib/game/sights'
import { SKILL } from '../src/lib/game/skills'
import type { Strikes } from '../src/lib/game/strikes'

/** exe: weapons/fire/throw-sounds.md § The family — the hand-thrown skills
 * whose press takes the attack-line arm 0x46946D. */
const LINE_THROWS = [19, 20, 21, 22, 24, 25, 26, 27]

const pigHolding = (skill: number): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 300, z: 400, heading: 0, pigClass: 0 }]
  })
  const pig = game.players[0].pigs[0]
  pig.holding = skill
  return pig
}

/** What the press says, for the skill: the lines asked for and the events. */
const said = (skill: number): { lines: number; events: BattleEvent['kind'][] } => {
  const pig = pigHolding(skill)
  let lines = 0
  const events: BattleEvent['kind'][] = []
  pressVoice(pig, skill, () => lines++, (event) => events.push(event.kind))
  return { lines, events }
}

test('R1 a thrown grenade says the attack line at the press', { tag: '@nodata' }, () => {
  // exe: 0x46946D, the call at 0x46949C — category 1, the pig's next line
  for (const skill of LINE_THROWS) expect(said(skill), `skill ${skill}`).toEqual({ lines: 1, events: [] })
})

test('R1 the medicine ball sniffs at the pig and says no line', { tag: '@nodata' }, () => {
  // exe: 0x4694C5 — Sound::Play(0x56, 100, 100, …, x, z) at 0x4694F4 and no 0x43AF70 call
  expect(SKILL.MEDICINE_BALL).toBe(33)
  expect(said(33)).toEqual({ lines: 0, events: ['sniffed'] })
  const pig = pigHolding(33)
  const events: BattleEvent[] = []
  pressVoice(pig, 33, () => {}, (event) => events.push(event))
  expect(events).toEqual([{ kind: 'sniffed', pig: pig.id, at: expect.objectContaining({ x: 300, z: 400 }) }])
})

test('R1 the throw\'s release hands the skill in hand to the press\'s voice', { tag: '@nodata' }, () => {
  // The gauge's release is `Pig::Fire` for a thrown weapon (weapons/fire/gauge.md,
  // 0x493b39): the attack asks the voice once, with what is in the hand.
  for (const skill of [SKILL.GRENADE, SKILL.MEDICINE_BALL]) {
    const asked: Pig['holding'][] = []
    const parts: AttackParts = {
      shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
      grenades: { parked: () => false, live: () => 0 } as unknown as Lobs,
      swings: { begin: () => false } as unknown as Strikes,
      heals: { begin: () => false } as unknown as Heals,
      pockets: { begin: () => false },
      hides: { begin: () => false },
      sacrifice: { begin: () => false },
      firstAid: { begin: () => false },
      shockwave: { begin: () => false },
      jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
      guided: { launch: () => false, detonate: () => false, live: () => false },
      mines: { lay: () => false },
      sights: { refuse: () => {} } as unknown as Sights,
      anim: {} as unknown as Anim,
      clips: [],
      bark: (holding) => {
        asked.push(holding)
      }
    }
    const attack = createAttack(parts)
    const pig = pigHolding(skill)
    attack.press()
    attack.hold(true)
    expect(attack.begin(pig, skill)).toBe('charging')
    expect(asked, 'the press only starts the gauge').toEqual([])
    attack.hold(false)
    attack.update(FRAME_SECONDS, pig, skill)
    expect(asked).toEqual([skill])
  }
})
