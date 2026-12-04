// PHASE 002 (domain) — THE MELEE'S BATTLE CRY. Pure, no Electron.
//
// The read: `Pig::Fire`'s arm for the five hand-to-hand skills (0x469415)
// swings the camera and then makes the very call the gun arm makes —
// `0x43AF70` with category 1 and the pig's own `[slot+5]` counter plus one,
// the counter stepped and wrapped past 11 right after (0x469444, against the
// gun's at 0x46949C). `weapons/melee.md`, `speech/pigs.md`.
//
// So what these pin is the ENGINE's half: a swing asks for the line at the
// press, through the one `bark` a shot uses — and therefore the one
// rotation, which the voice walks (audio/pigVoice.ts). Which FILE that comes
// to is the app's half, heard end to end in e2e/002/shoot.spec.ts.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { AttackParts } from '../src/lib/game/attack'
import { meleeOf } from '../src/lib/game/melee'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Bullets } from '../src/lib/game/bullets'
import type { Lobs } from '../src/lib/game/lobs'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'

const RIFLE = 7

/** One pig, the way a battle builds it. */
const pigHolding = (skill: number): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: 0 }]
  })
  const pig = game.players[0].pigs[0]
  pig.holding = skill
  return pig
}

/**
 * The real ladder with its leaves stubbed — and the BLADE's leaf answering
 * off `melee.ts`'s own table, refusing while a swing is already running the
 * way `strikes.ts` does. `barks` counts every line asked for.
 */
const rig = (): { attack: ReturnType<typeof createAttack>; barks: () => number } => {
  let barks = 0
  let swinging = false
  const parts: AttackParts = {
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: { parked: () => false, thrown: () => 0 } as unknown as Lobs,
    swings: {
      begin: (pig: Pig) => {
        if (swinging || meleeOf(pig.holding) === null) return false
        swinging = true
        return true
      }
    } as unknown as Strikes,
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
    bark: () => {
      barks++
    }
  }
  return { attack: createAttack(parts), barks: () => barks }
}

test('every blade shouts the moment the button goes down', { tag: '@nodata' }, () => {
  // exe: weapons/melee.md, 0x469415 — the arm weapons 1..5 share; its call
  // to 0x43AF70 is at 0x469444, inside `Pig::Fire` itself, so the line is
  // asked for at the PRESS: before the ten-frame fuse and the clip.
  for (const skill of [1, 2, 3, 4, 5]) {
    const { attack, barks } = rig()
    const pig = pigHolding(skill)
    attack.press()
    expect(attack.begin(pig, skill), `${skill} swung`).toBe('used')
    expect(barks(), `${skill} swung without a word`).toBe(1)
  }
})

test('a swing that is refused says nothing', { tag: '@nodata' }, () => {
  // A press the blade turns down never reaches `Pig::Fire` — `Pig::MayAct`
  // refuses first (0x467a10) — so there is no call to 0x43AF70 to make.
  const { attack, barks } = rig()
  const pig = pigHolding(3)
  attack.press()
  expect(attack.begin(pig, 3)).toBe('used')
  attack.press()
  expect(attack.begin(pig, 3), 'a second swing over the first').toBe('none')
  expect(barks(), 'the refused press shouted too').toBe(1)
})

test('a swing and a shot ask for their lines through the ONE call', { tag: '@nodata' }, () => {
  // exe: speech/pigs.md, 0x469444 and 0x46949C — both arms push category 1
  // and `[slot+5] + 1`, and both step that same byte after. One call with
  // nothing the caller picks is what keeps them on one rotation of twelve:
  // the swing's line and the next shot's are consecutive.
  const { attack, barks } = rig()
  const pig = pigHolding(3)
  attack.press()
  expect(attack.begin(pig, 3)).toBe('used')
  pig.holding = RIFLE
  attack.press()
  expect(attack.begin(pig, RIFLE)).toBe('used')
  expect(barks(), 'the swing and the shot each said one line').toBe(2)
})
