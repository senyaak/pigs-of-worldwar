// PHASE 002 (domain) — the PRESS of 51 SUICIDE, 52 HEALING HANDS and 53 MEDIC.
// Pure, no Electron.
//
// `Pig::Fire`'s own switch sends the three to one arm, 0x469518, and that arm
// plays sound 0x4E at 100/100 at the pig and says no battle cry
// (`weapons/fire/hero-five.md`, the switch table, in the disasm repo). So each
// press is heard ONCE, at the press — before the clip, before the fuse, and
// before the skill's own arm looks for anyone. lib/game/pressMutter.ts.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import { createSacrifice } from '../src/lib/game/suicide'
import { createHealing } from '../src/lib/game/healing'
import { createFirstAid } from '../src/lib/game/firstAid'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'

/** One pig of `pigClass` at the origin facing +z, and whoever else the spec
 * stands up, on the other side. */
const field = (pigClass: number, others: { x: number; z: number }[] = []): Pig[] => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['presser'] },
      ...(others.length > 0 ? [{ name: 'B', pigNames: others.map((_, i) => `other${i}`) }] : [])
    ],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass }, ...others.map((one) => ({ ...one, heading: 0 }))]
  })
  return game.players.flatMap((player) => player.pigs)
}

/** Every clip one second long, so a gesture is really up for a moment. */
const clips = Array.from({ length: 83 }, () => ({ frameCount: 25 }))

const mutters = (events: BattleEvent[]): BattleEvent[] =>
  events.filter((one) => one.kind === 'muttered')

test('51 SUICIDE: the press mutters once, before the clip', { tag: '@nodata' }, () => {
  // Class 6 ENGINEER carries one (lib/game/kits.ts).
  const [pig] = field(6)
  const events: BattleEvent[] = []
  const go = createSacrifice(
    { pigs: () => [pig], targets: [], present: () => true, training: false, clips, camera: { blast: () => undefined } },
    (event) => events.push(event)
  )
  expect(go.begin(pig)).toBe(true)
  // A second press while the gesture runs is refused, and refused silently:
  // `Pig::Fire` is not reached by a pig that may not act.
  expect(go.begin(pig)).toBe(false)
  go.update(2)
  // exe: weapons/fire/hero-five.md, 0x469547 — sound 0x4E at the pig, once.
  expect(mutters(events)).toEqual([{ kind: 'muttered', pig: pig.id, at: expect.anything() }])
  // exe: 0x469518 runs at the press, before the attack clip goes on.
  expect(events[0].kind).toBe('muttered')
  expect(events[1]).toMatchObject({ kind: 'clip', index: weaponOf(SKILL.SUICIDE).attackClip })
})

test('52 HEALING HANDS: the press mutters once — even one that finds nobody', { tag: '@nodata' }, () => {
  // Class 11 ORDERLY carries three; a hurt body ahead, inside the cone.
  const pigs = field(11, [{ x: 0, z: 200 }])
  const [medic, body] = pigs
  body.health = 10
  const events: BattleEvent[] = []
  const heals = createHealing({ pigs: () => pigs, clips, afflicted: () => false }, (event) => events.push(event))
  expect(heals.begin(medic)).toBe(true)
  // exe: weapons/fire/hero-five.md, 0x469547 — the press arm is `Pig::Fire`'s,
  // ahead of the heal arm's P_HEAL (0x47be0f), which waits for clip 78's
  // event 65 (`weapons/fire/press-camera.md` § How long it lasts).
  expect(events.map((one) => one.kind)).toEqual(['muttered'])

  // A press inside the running fuse and clip is refused and says nothing.
  expect(heals.begin(medic)).toBe(false)
  expect(mutters(events)).toHaveLength(1)
  heals.update(2, medic)
  expect(events.map((one) => one.kind)).toContain('healBegan')
  expect(mutters(events)).toHaveLength(1)

  // …and a press with nobody in the cone: the arm that searches runs AFTER
  // the press arm, so the press has already muttered (0x469518, then the heal
  // arm 0x47b894 off the fire table).
  const alone = field(11)
  const lonely: BattleEvent[] = []
  const nobody = createHealing({ pigs: () => alone, clips, afflicted: () => false }, (event) => lonely.push(event))
  expect(nobody.begin(alone[0])).toBe(true)
  expect(lonely).toEqual([{ kind: 'muttered', pig: alone[0].id, at: expect.anything() }])
  nobody.update(2, alone[0])
  expect(mutters(lonely)).toHaveLength(1)
})

test('53 MEDIC: the press mutters once, before the fuse runs', { tag: '@nodata' }, () => {
  // Class 14 HERO carries one.
  const [hero] = field(14)
  const events: BattleEvent[] = []
  const aid = createFirstAid({ clips, afflicted: () => false }, (event) => events.push(event))
  expect(aid.begin(hero)).toBe(true)
  // exe: weapons/fire/hero-five.md, 0x469547 — at the press, ahead of the
  // ten-frame fuse (weapons/fire/pig-fire-does-not-fire.md, 0x46937b).
  expect(events).toEqual([{ kind: 'muttered', pig: hero.id, at: expect.anything() }])
  expect(aid.begin(hero)).toBe(false)
  aid.update(5)
  expect(mutters(events)).toHaveLength(1)
})

test('the mutter is P_MUTTER at 100/100', { tag: '@nodata' }, () => {
  const played: { name: string; gain: number; rate: number }[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) => void played.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
  }
  createBattleAudio(() => bank).listen({ kind: 'muttered', pig: 1, at: { x: 0, y: 0, z: 0 } })
  // exe: weapons/fire/hero-five.md, 0x469547 — sound 0x4E at volume 100, pitch 100;
  // index 78 of Audio/sfxday.srl is P_MUTTER (e2e/002/audio.spec.ts reads it
  // off the installed bank).
  expect(played).toEqual([{ name: 'P_MUTTER', gain: 1, rate: 1 }])
})
