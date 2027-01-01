// PHASE 002 (domain) — what a pig plays when its turn opens and when the
// sergeant has spoken at its end: `Pig::React`'s kinds 7, 15 and 16
// (`anim/idle.md` in the disasm repo, § The reaction picker), and SKIP TURN in
// hand, which has no clip of its own. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import type { BattleCore } from '../src/lib/game/battle/core'
import { dressActing, startingBeat } from '../src/lib/game/battle/dress'
import { announceTurn } from '../src/lib/game/battle/handover'
import { beginSarge } from '../src/lib/game/battle/sargeBeat'
import { createState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import { createCowerBox } from '../src/lib/game/cowerBox'
import type { BattleEvent } from '../src/lib/game/events'
import { createFlinch } from '../src/lib/game/flinch'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { standAbout } from '../src/lib/game/idleCycle'
import type { IdleFacts } from '../src/lib/game/idlePick'
import { SKILL } from '../src/lib/game/skills'
import {
  OPENING_COMPUTER,
  OPENING_HUMAN,
  RemarkWord,
  openingReact,
  remarkPig,
  remarkReact
} from '../src/lib/game/turnReact'
import { weaponOf } from '../src/lib/game/weapons'
import { terrain } from './fixture'

/** Every clip a second long: 25 frames at 25 a second. */
const CLIPS = Array.from({ length: 83 }, () => ({ frameCount: 25 }))

const pigAt = (id: number): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 50,
    exertion: 0,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    hidden: false,
    gone: false,
    drop: null
  }) as unknown as Pig

const plain: IdleFacts = {
  hidden: false,
  thinking: false,
  aiming: false,
  flinching: false,
  boxed: false,
  inHand: false,
  afflicted: false,
  wounded: false,
  hero: false,
  cold: false
}

/**
 * The acting pig's turn, enough of it for the card and the driving frame's
 * dress: `roll` is the battle's stream, 0..1.
 */
const turnOf = (acting: Pig, computer: boolean, roll: () => number) => {
  const anim = createAnim(CLIPS)
  const heard: BattleEvent[] = []
  const side = { pigs: [acting] }
  const core = {
    game: { currentPig: acting, players: [side], currentPlayer: side, starting: true },
    anim,
    clips: CLIPS,
    emit: (event: BattleEvent) => heard.push(event),
    computerTurn: () => computer,
    actuator: { idle: () => false },
    // SPEECH off: the sergeant's arm of the card is not this spec's.
    state: {
      speechOn: false,
      sargeSpeaking: false,
      holding: null as number | null,
      readying: 0,
      loco: { clip: 27, commit: false, airborne: null }
    },
    poison: { poisoned: () => false },
    indoors: { inside: () => null, holdsBody: () => false },
    shots: { turning: () => 0, inBurst: () => false },
    random: roll,
    afflicted: () => false,
    flinch: createFlinch({ pigs: () => [acting], afflicted: () => false }),
    cowerBox: createCowerBox(),
    idleCold: false,
    swings: { swinging: () => false },
    sights: { angle: () => 0 }
  } as unknown as BattleCore
  return { core, anim, heard }
}

test('R1: the turn opens on 0x37 for a human, 0x1C for the computer, one pass each', { tag: '@nodata' }, () => {
  // exe: anim/idle.md row 7, 0x4724E2..0x4724E8 — the side's kind 2 takes the
  // other arm; 0x4724F4/0x472501 clip 0x37 count 1, 0x4725C4/0x4725D0 clip 0x1C
  // count 1; the tail 0x4727F8 SetAnim(clip, 0, count, 1).
  expect(OPENING_HUMAN).toEqual({ clip: 0x37, passes: 1 })
  expect(OPENING_COMPUTER).toEqual({ clip: 0x1c, passes: 1 })
  expect(openingReact(false)).toBe(OPENING_HUMAN)
  expect(openingReact(true)).toBe(OPENING_COMPUTER)

  for (const computer of [false, true]) {
    const acting = pigAt(1)
    const { core, anim } = turnOf(acting, computer, () => 0x4000 / 0x8000)
    anim.setClip(acting, 27)
    const before = anim.wornBy(acting).revision
    announceTurn(core, true)
    // exe: 0x4727F8 — SetAnim starts the clip over from its first frame.
    expect(anim.wornBy(acting)).toMatchObject({
      index: computer ? 0x1c : 0x37,
      passes: 1,
      once: false,
      elapsed: 0
    })
    expect(anim.wornBy(acting).revision).toBeGreaterThan(before)
  }
})

test('R1: through START OF TURN the opening clip plays its pass, then the picker', { tag: '@nodata' }, () => {
  const acting = pigAt(1)
  const { core, anim } = turnOf(acting, false, () => 0x4000 / 0x8000)
  announceTurn(core, true)
  const started = anim.wornBy(acting).revision
  // The card's frames: no stand stamped over it — the standing state lets an
  // idle clip run (0x46F3A6; 0x37 is one, 0x471FC0).
  for (let frame = 0; frame < 20; frame++) {
    expect(startingBeat(core, acting)).toBe(true)
    anim.update(0.04)
  }
  expect(anim.wornBy(acting)).toMatchObject({ index: 0x37, revision: started })
  // exe: 0x46F4C7 — the pass through, the idle picker: 0x4000 % 45 is 4, arm 3,
  // clip 27 (anim/idle.md, 0x47222D).
  anim.update(0.3)
  startingBeat(core, acting)
  expect(anim.wornBy(acting).index).toBe(27)
})

test('R2: kinds 15 and 16 — the coin, the clips and their passes', { tag: '@nodata' }, () => {
  const even = (): number => 0x4000
  const odd = (): number => 0x4001
  // exe: anim/idle.md row 15, 0x47278E `rand() & 1`: even clip 30 for three
  // passes (0x472792, 0x4727EE), odd clip 0x36 for one (0x47279E, 0x4727A8).
  expect(remarkReact(RemarkWord.Praise, false, even)).toEqual({ clip: 30, passes: 3 })
  expect(remarkReact(RemarkWord.Praise, false, odd)).toEqual({ clip: 0x36, passes: 1 })
  // exe: row 16, 0x4727BE: even clip 31 for one (0x4727C2, 0x4727CC), odd clip
  // 33 for three (0x4727D8, 0x4727EE).
  expect(remarkReact(RemarkWord.Commiseration, false, even)).toEqual({ clip: 31, passes: 1 })
  expect(remarkReact(RemarkWord.Commiseration, false, odd)).toEqual({ clip: 33, passes: 3 })
  // exe: 0x472784, 0x4727B4 — a model in the hand: clip 27 for three passes
  // (0x4727E4, 0x4727EE), and no coin asked.
  const never = (): number => {
    throw new Error('the armed arm tosses no coin')
  }
  expect(remarkReact(RemarkWord.Praise, true, never)).toEqual({ clip: 27, passes: 3 })
  expect(remarkReact(RemarkWord.Commiseration, true, never)).toEqual({ clip: 27, passes: 3 })
  // exe: turns/turn-end-arm.md — the out-word is 1 after a praise, 2 after a
  // commiseration (0x498547, 0x498497).
  expect(RemarkWord.Praise).toBe(1)
  expect(RemarkWord.Commiseration).toBe(2)
})

test('R2: a reaction of three passes is played through before the picker', { tag: '@nodata' }, () => {
  const pig = pigAt(1)
  const anim = createAnim(CLIPS)
  const world = { anim, clips: CLIPS, roll: () => 0x4000, sneezed: () => {} }
  anim.replay(pig, 30, 3)
  const started = anim.wornBy(pig).revision
  // exe: anim/idle.md § When the standing state asks — the count drops at each
  // wrap and the picker is asked only when it reaches 0 (0x46F4C7).
  anim.update(2.9)
  standAbout(world, pig, plain)
  expect(anim.wornBy(pig)).toMatchObject({ index: 30, revision: started })
  anim.update(0.1)
  standAbout(world, pig, plain)
  expect(anim.wornBy(pig).index).toBe(27)
})

test('R2: the pig that took the turn reacts, or its side\'s first on the field', { tag: '@nodata' }, () => {
  const acting = pigAt(1)
  const waiting = pigAt(2)
  const next = pigAt(3)
  const side = [acting, waiting, next]
  const offField = (pig: Pig): boolean => pig === waiting
  // exe: anim/idle.md row 16, 0x4978D7 — the acting pig.
  expect(remarkPig(acting, side, offField)).toBe(acting)
  // …and in state 8, FirstAlive 0x4992D0: the first neither in state 8 nor 1.
  acting.gone = true
  expect(remarkPig(acting, side, offField)).toBe(next)
  // …and none: nobody reacts (0x4978F1).
  next.gone = true
  expect(remarkPig(acting, side, offField)).toBe(null)
})

/** A one-player battle, our two pigs against their two, our turn. */
const remarkBench = (roll: () => number) => {
  const game = new Game(
    {
      players: [
        { name: 'ours', pigNames: ['a', 'b'], nation: 0 },
        { name: 'theirs', pigNames: ['c', 'd'], nation: 1 }
      ],
      spawns: [0, 1, 2, 3].map((n) => ({ x: 600 * n, z: 0, y: 0, heading: 0, body: NO_BODY }))
    },
    1
  )
  const [ours, mate, ...theirs] = game.players.flatMap((player) => player.pigs)
  const anim = createAnim(CLIPS)
  const computer = (): boolean => false
  const core = {
    game,
    anim,
    emit: () => undefined,
    computer,
    computerTurn: () => false,
    random: roll,
    state: createState(game, terrain(() => 0), computer)
  } as unknown as BattleCore
  return { core, anim, ours, mate, theirs }
}

test('R2: the sergeant\'s remark puts kind 15 or 16 on the pig that took the turn', { tag: '@nodata' }, () => {
  // Ahead on health with a kill: the praise (lib/game/sergeant.ts, 0x4983CD).
  const praised = remarkBench(() => 0x4000 / 0x8000)
  praised.theirs[0].health = 10
  praised.core.state.tally.found.foes = 1
  expect(beginSarge(praised.core)).toBe(true)
  // exe: anim/idle.md row 15 — even, clip 30 for three passes.
  expect(praised.anim.wornBy(praised.ours)).toMatchObject({ index: 30, passes: 3, once: false })
  const beat = praised.core.state.sarge
  if (beat === null) throw new Error('the remark holds no beat')
  expect(beat.reacting).toBe(praised.ours)

  // Behind with a loss: the commiseration (0x498439).
  const sorry = remarkBench(() => 0x4001 / 0x8000)
  sorry.mate.health = 10
  sorry.ours.health = 20
  sorry.core.state.tally.found.own = 1
  expect(beginSarge(sorry.core)).toBe(true)
  // exe: row 16 — odd, clip 33 for three passes.
  expect(sorry.anim.wornBy(sorry.ours)).toMatchObject({ index: 33, passes: 3 })

  // The pig that took the turn gone: its side's first on the field reacts.
  const gone = remarkBench(() => 0x4001 / 0x8000)
  gone.theirs[0].health = 10
  gone.core.state.tally.found.foes = 1
  gone.ours.gone = true
  expect(beginSarge(gone.core)).toBe(true)
  // exe: 0x4978DC..0x4978EF and row 15 — odd, clip 0x36 for one pass.
  expect(gone.anim.wornBy(gone.mate)).toMatchObject({ index: 0x36, passes: 1 })
  expect(gone.anim.wornBy(gone.ours).index).toBe(null)
})

test('R3: SKIP TURN in hand has no clip of its own: the pig stands about empty-handed', { tag: '@nodata' }, () => {
  const acting = pigAt(1)
  acting.holding = SKILL.SKIP_TURN
  // 0x2000 % 45 is 2, arm 0, and the coin even: an EMPTY-handed pick gives 28
  // (anim/idle.md, 0x47222D); a model in the hand would have given 27 (0x4721CE).
  const { core, anim } = turnOf(acting, false, () => 0x2000 / 0x8000)
  core.state.holding = SKILL.SKIP_TURN
  // exe: weapons/hand-models.md — the record's +0x0C, the model, is 0 for 65
  // (0x4D875C), and its +0x15 does not aim (0x4D8765): the picker's
  // empty-handed arms.
  const skip = weaponOf(SKILL.SKIP_TURN)
  expect(skip.model).toBe(0)
  expect(skip.aims).toBe(false)
  anim.setClip(acting, 27)
  anim.update(1)
  dressActing(core, acting, skip)
  // exe: weapons/melee.md, 0x469610 — `Pig::Attack` for 65 puts the weapon
  // away and returns: no pose of its own, so the stand is the picker's.
  expect(anim.wornBy(acting).index).toBe(28)
})
