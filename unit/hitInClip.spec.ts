// PHASE 002 (domain) — A HIT AFTER THE ATTACK CLIP HAS STARTED, each skill pressed in
// a whole headless engine.
//
// Two different things stop what is still to come (`damage/hit-cancels-attack.md` § A
// single shot in its fuse, and a throw or a lay mid-clip). The HURT lowers the
// mid-attack flag (0x467BDB), and with it goes the end of the sequence, where 51,
// 53..56 and 58 act (0x473600, 0x47361F). The THROW puts the flight's clip over the
// attack's (0x470C70, 0x470CF5), and with it go the clip's own events: a grenade
// let go, a charge put down, the hands, the blade's blows.

import { expect, test } from '@playwright/test'

import { createAirStrike } from '../src/lib/game/airStrike'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { hurtPig } from '../src/lib/game/health'
import { amountOf } from '../src/lib/game/inventory'
import { ANIM } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import { FUSE_STEPS, HELD, skillScene } from './skillScene'
import type { SkillScene } from './skillScene'

const WELL_PAST = Math.round(4 / STEP_SECONDS)
/** A few frames into the clip: short of every event and every end. */
const INTO_CLIP = Math.round(0.1 / STEP_SECONDS)

/** Pressed, its fuse out and its clip a little way in. */
const inClip = (skill: number): SkillScene => {
  const one = skillScene(skill)
  one.use()
  one.until(() => one.engine.anim.wornBy(one.pig).index === weaponOf(skill).attackClip, 'the clip goes on')
  one.step(INTO_CLIP)
  return one
}

/** Thrown the way a blow throws it. */
const knock = (one: SkillScene): void => one.engine.battle.fling(one.pig, { vx: 300, vy: -300, vz: 0 }, true)

const AT_THE_END = [
  { name: '51 SUICIDE', skill: SKILL.SUICIDE },
  { name: '53 MEDIC', skill: SKILL.MEDIC },
  { name: '54 PICK POCKET', skill: SKILL.PICK_POCKET },
  { name: '55 HIDE', skill: SKILL.HIDE },
  { name: '56 SHOCKWAVE', skill: SKILL.SHOCKWAVE }
]

for (const { name, skill } of AT_THE_END) {
  test(`#1268 R4: a hit in the clip of ${name} and it never acts, its round spent`, { tag: '@nodata' }, () => {
    const one = inClip(skill)
    hurtPig(one.pig, 1, false, one.engine.battle.announce)
    one.step(WELL_PAST)
    // exe: damage/hit-cancels-attack.md, 0x467BDB, 0x473600, 0x47361F.
    expect(one.deeds()).toEqual([])
    expect(one.pig.gone).toBe(false)
    // exe: 0x469751 — spent as the clip went on.
    expect(amountOf(one.pig.carrying, skill)).toBe(HELD - 1)
  })

  test(`#1268 R4: …nor does it when the turn a blow ended moves on from ${name}`, { tag: '@nodata' }, () => {
    const one = inClip(skill)
    one.blow(one.pig, 1)
    one.until(() => one.game.currentPig === one.other, 'the next turn')
    expect(one.deeds()).toEqual([])
  })
}

test('#1268 R4: the clip of 54 runs on after the hurt, its whistle with it, and not after a throw', { tag: '@nodata' }, () => {
  const hurt = inClip(SKILL.PICK_POCKET)
  hurtPig(hurt.pig, 1, false, hurt.engine.battle.announce)
  hurt.step(WELL_PAST)
  // exe: damage/hit-cancels-attack.md § The clip mid-way — the switch on the
  // clip's events tests no flag (0x473733).
  expect(hurt.heard.filter((event) => event.kind === 'whistled')).toHaveLength(1)

  const thrown = inClip(SKILL.PICK_POCKET)
  hurtPig(thrown.pig, 1, false, thrown.engine.battle.announce)
  knock(thrown)
  thrown.step(WELL_PAST)
  expect(thrown.heard.some((event) => event.kind === 'whistled')).toBe(false)
})

test('#1268 R4: a hit in the call of 58 AIR STRIKE and no airship is sent', { tag: '@nodata' }, () => {
  const { pig } = skillScene(SKILL.AIR_STRIKE)
  let sent = 0
  const strike = createAirStrike({ clips: [], airships: { launch: () => void sent++ } }, () => {})
  const order = { target: { x: 0, y: 0, z: 0 }, bearing: 0, facing: 0 }
  strike.begin(pig, order)
  strike.hurt()
  strike.update(1)
  strike.reset()
  // exe: 0x473638 — 58 and 59 are on the byte map's road with 51.
  expect(sent).toBe(0)
  strike.begin(pig, order)
  strike.update(1)
  expect(sent).toBe(1)
})

const LOOSED = [
  { name: '19 GRENADE, thrown', skill: SKILL.GRENADE },
  { name: '37 TNT, laid', skill: SKILL.TNT }
]

for (const { name, skill } of LOOSED) {
  test(`#1268 R5: a blow in the clip of ${name}: nothing leaves, the round is spent, the flight's clip is on`, { tag: '@nodata' }, () => {
    const one = inClip(skill)
    expect(one.engine.grenades.live()).toBe(0)
    one.blow(one.pig, 1)
    knock(one)
    // exe: 0x470CEA..0x470CF5 — clip 0x26, FLYING, over the attack's.
    expect(one.engine.anim.wornBy(one.pig).index).toBe(ANIM.EJECTED)
    let most = 0
    one.until(() => {
      most = Math.max(most, one.engine.grenades.live())
      return one.game.currentPig === one.other
    }, 'the next turn')
    // exe: damage/hit-cancels-attack.md, 0x474DA8 — event 65 never comes.
    expect(most).toBe(0)
    // exe: 0x46975E — `Pig::Attack` had spent it.
    expect(amountOf(one.pig.carrying, skill)).toBe(one.held - 1)
  })

  test(`#1268 R5: a hurt that throws nobody leaves ${name}, to its event`, { tag: '@nodata' }, () => {
    const one = inClip(skill)
    hurtPig(one.pig, 1, false, one.engine.battle.announce)
    // exe: damage/hit-cancels-attack.md — the clip runs on, and its event calls
    // the shot with no flag asked (0x474DA8..0x474DAC).
    one.until(() => one.engine.grenades.live() > 0, 'it leaves the hand')
    expect(amountOf(one.pig.carrying, skill)).toBe(one.held - 1)
  })

  test(`#1268 R5: a blow past the event of ${name} takes nothing back, and spends nothing more`, { tag: '@nodata' }, () => {
    const one = inClip(skill)
    one.until(() => one.engine.grenades.live() > 0, 'it leaves the hand')
    one.step()
    one.blow(one.pig, 1)
    knock(one)
    one.step()
    expect(one.engine.grenades.live()).toBe(1)
    expect(amountOf(one.pig.carrying, skill)).toBe(one.held - 1)
  })
}

test('#1268: the hands of 52 and the blows of a blade are their clip\'s events too', { tag: '@nodata' }, () => {
  for (const skill of [SKILL.HEALING_HANDS, 4]) {
    const hurt = inClip(skill)
    hurtPig(hurt.pig, 1, false, hurt.engine.battle.announce)
    hurt.step(WELL_PAST)
    expect(hurt.deeds(), `${skill} hurt`).not.toEqual([])

    const thrown = inClip(skill)
    thrown.blow(thrown.pig, 1)
    knock(thrown)
    thrown.until(() => thrown.game.currentPig === thrown.other, 'the next turn')
    // exe: 0x470CF5 — the clip gone, and 52's event 65 and the blade's with it.
    expect(thrown.deeds(), `${skill} thrown`).toEqual([])
  }
})
