// PHASE 002 (domain) — the reaction to having been hurt, and the sneeze of a
// bystander lasting. Pure, no Electron.
//
// The exe's shape (`movement/clips.md` and `anim/idle.md` in the disasm repo):
// when a turn has played out, a pass over every pig reads and zeroes the damage it
// took since the last one (0x467ec0), and a living pig with some of it to show
// plays clip 0x25, the Sneeze, with a status bit up (0x467f77 -> 0x4726dc), and a
// Brushoff, clip 0x22 + rand() % 3, with none (kinds 0..3 -> 0x4723ba).

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { createCowerBox } from '../src/lib/game/cowerBox'
import { createFlinch } from '../src/lib/game/flinch'
import { dressBystanders } from '../src/lib/game/battle/dress'
import type { BattleCore } from '../src/lib/game/battle/core'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { SNEEZE_CLIP } from '../src/lib/game/gas'
import { isDead } from '../src/lib/game/health'
import { ANIM } from '../src/lib/game/locomotion'
import { seeded } from '../src/lib/game/random'
import { BRUSHOFF_CLIP, BRUSHOFFS, WATCHED_BELOW, createReaction } from '../src/lib/game/reaction'
import { terrain } from './fixture'

const pigAt = (id: number, health = 50): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

const field = (
  pigs: Pig[],
  afflicted: (pig: Pig) => boolean,
  rolls: number[] = [],
  inside: (pig: Pig) => boolean = () => false
): {
  reaction: ReturnType<typeof createReaction>
  sneezed: () => number[]
  played: () => { pig: number; index: number; once: boolean }[]
  rolled: () => number
} => {
  const heard: BattleEvent[] = []
  let drawn = 0
  const roll = (): number => {
    const next = rolls[drawn]
    drawn++
    if (next === undefined) throw new Error(`roll ${drawn} asked for, ${rolls.length} given`)
    return next
  }
  const reaction = createReaction({ pigs: () => pigs, afflicted, inside, roll }, (event) => heard.push(event))
  return {
    reaction,
    sneezed: () => {
      const who = heard.flatMap((one) => (one.kind === 'clip' && one.index === SNEEZE_CLIP ? [one.pig] : []))
      heard.length = 0
      return who
    },
    played: () => {
      const clips = heard.flatMap((one) =>
        one.kind === 'clip' ? [{ pig: one.pig, index: one.index, once: one.once }] : []
      )
      heard.length = 0
      return clips
    },
    rolled: () => drawn
  }
}

test('#1704 R2: the damage a pig took adds up until the pass reads it', { tag: '@nodata' }, () => {
  // exe: `[pig+0x1AC]` — added to by every hit (0x467B53), zeroed by the wound
  // pass (0x467EFD).
  const one = pigAt(1)
  const { reaction } = field([one], () => false, [0])
  expect(reaction.taken(one.id)).toBe(0)
  reaction.took(one.id, 20)
  reaction.took(one.id, 5)
  expect(reaction.taken(one.id)).toBe(25)
  reaction.settle()
  expect(reaction.taken(one.id)).toBe(0)
})

test('hurt with the bit up, a pig sneezes at the pass and not before', { tag: '@nodata' }, () => {
  const sick = pigAt(1)
  const { reaction, sneezed } = field([sick], () => true)
  reaction.took(sick.id, 5)
  expect(sneezed(), 'the damage alone plays nothing').toEqual([])
  reaction.settle()
  // exe: movement/clips.md, 0x467f5f..0x467f77 — any damage with `[pig+0x3a4]` set
  // pushes kind 0x0b, and 0x4726dc makes that clip 0x25.
  expect(sneezed()).toEqual([1])
  expect(SNEEZE_CLIP).toBe(0x25)
})

test('the pass forgets: the next one has nothing to show', { tag: '@nodata' }, () => {
  const sick = pigAt(1)
  const { reaction, sneezed } = field([sick], () => true)
  reaction.took(sick.id, 5)
  reaction.settle()
  sneezed()
  // exe: movement/clips.md, 0x467efd zeroes `[pig+0x1ac]`, and 0x467f5b skips the
  // reaction on no damage.
  reaction.settle()
  expect(sneezed()).toEqual([])
})

test('no sneeze without both: hurt and afflicted', { tag: '@nodata' }, () => {
  const healthy = pigAt(1)
  const untouched = pigAt(2)
  const { reaction, sneezed } = field([healthy, untouched], (pig) => pig === untouched, [0])
  reaction.took(healthy.id, 5)
  reaction.settle()
  expect(sneezed(), 'hurt with no bit up is the brushoff, not this').toEqual([])
})

test('hurt with no bit up, a pig brushes itself off at the pass, in one of three', { tag: '@nodata' }, () => {
  // exe: anim/idle.md, 0x4723c3..0x4723d0 — clip 0x22 + rand() % 3; the three
  // are 34, 35 and 36, BRUSHOFF 1..3 (animations/notes.md).
  expect(BRUSHOFF_CLIP).toBe(0x22)
  expect(BRUSHOFFS).toBe(3)
  // One roll for each remainder, and the top of rand(): 0x7FFF % 3 is 1.
  for (const [roll, clip] of [
    [0, 34],
    [1, 35],
    [2, 36],
    [0x7fff, 35]
  ] as const) {
    const hurt = pigAt(1)
    const { reaction, played, rolled } = field([hurt], () => false, [roll])
    reaction.took(hurt.id, 5)
    expect(played(), 'the damage alone plays nothing').toEqual([])
    reaction.settle()
    // exe: anim/idle.md, 0x472421 — `[pig+0x364]` = 1, one pass.
    expect(played(), `rand() ${roll}`).toEqual([{ pig: 1, index: clip, once: true }])
    expect(rolled(), 'one rand() for the brushoff').toBe(1)
  }
})

test('the brushoff rolls in the pass order, and only for the pigs it plays on', { tag: '@nodata' }, () => {
  const first = pigAt(1)
  const sick = pigAt(2)
  const spared = pigAt(3)
  const dead = pigAt(4, 0)
  const last = pigAt(5)
  const { reaction, played, rolled } = field([first, sick, spared, dead, last], (pig) => pig === sick, [4, 2])
  for (const pig of [first, sick, dead, last]) reaction.took(pig.id, 5)
  // exe: damage/dying-body.md, 0x49772F — the walk stops on the dead one; the
  // next pass, once it is gone (0x491A8E), goes on past it.
  expect(reaction.settle()).toEqual({ pig: dead, dead: true })
  dead.gone = true
  expect(reaction.settle()).toBe(null)
  // exe: anim/idle.md, 0x4723c3 — the rand() is drawn inside the brushoff arm,
  // so the sneeze (0x4726dc) and the pigs passed over draw none; 0x4976e0
  // walks the pigs in their order.
  expect(played()).toEqual([
    { pig: 1, index: 35, once: true },
    { pig: 2, index: SNEEZE_CLIP, once: true },
    { pig: 5, index: 36, once: true }
  ])
  expect(rolled()).toBe(2)
})

test('the brushoff is the battle stream\'s: one seed, one choice', { tag: '@nodata' }, () => {
  const choices = (seed: number): number[] => {
    const random = seeded(seed)
    const pigs = [pigAt(1), pigAt(2), pigAt(3), pigAt(4)]
    const heard: BattleEvent[] = []
    const reaction = createReaction(
      { pigs: () => pigs, afflicted: () => false, inside: () => false, roll: () => Math.floor(random() * 0x8000) },
      (event) => heard.push(event)
    )
    for (const pig of pigs) reaction.took(pig.id, 5)
    reaction.settle()
    return heard.flatMap((one) => (one.kind === 'clip' ? [one.index] : []))
  }
  const once = choices(7)
  expect(choices(7), 'the same seed').toEqual(once)
  for (const clip of once) expect([34, 35, 36]).toContain(clip)
})

test('WHEN the hurt pig is inside a building or a vehicle THEN it rolls its brushoff and shows none', { tag: '@nodata' }, () => {
  // exe: objects/inside-update.md, 0x46E12E — the pass puts the clip on, its roll
  // taken (0x4723C3), and a pig inside never moves it; nor is it drawn.
  const sheltered = pigAt(1)
  const poisoned = pigAt(2)
  const outside = pigAt(3)
  const pigs = [sheltered, poisoned, outside]
  const { reaction, played, rolled } = field(pigs, (pig) => pig === poisoned, [0, 1], (pig) => pig !== outside)
  for (const pig of pigs) reaction.took(pig.id, 5)
  reaction.settle()
  expect(played()).toEqual([{ pig: 3, index: 35, once: true }])
  expect(rolled(), 'one for each brushoff, none for the sneeze').toBe(2)
})

test('no damage since the last pass, no brushoff', { tag: '@nodata' }, () => {
  const hurt = pigAt(1)
  const untouched = pigAt(2)
  const { reaction, played, rolled } = field([hurt, untouched], () => false, [0])
  reaction.took(hurt.id, 5)
  reaction.settle()
  expect(played().map((one) => one.pig), 'only the one hurt').toEqual([1])
  // exe: movement/clips.md, 0x467efd zeroes `[pig+0x1ac]`, and 0x467f5d calls
  // no reaction on none.
  reaction.settle()
  expect(played(), 'the next pass').toEqual([])
  expect(rolled()).toBe(1)
})

test('the walk stops on the first pig hurt and left under twenty points', { tag: '@nodata' }, () => {
  const scratched = pigAt(1, 30)
  const badly = pigAt(2, 12)
  const after = pigAt(3, 5)
  const { reaction, played } = field([scratched, badly, after], () => false, [0, 1, 2])
  for (const pig of [scratched, badly, after]) reaction.took(pig.id, 5)
  // exe: turns/sarge-multiplayer.md, 0x49771A..0x497725 — the wound pass answers
  // the damage it zeroed, and the walk stops on a pig that took some and is
  // under `[pig+0x4C]` 0xA00, twenty points; 0x497760 hands that pig to mode 16
  // (0x497868).
  expect(WATCHED_BELOW).toBe(20)
  expect(reaction.settle(), 'the pig under twenty').toEqual({ pig: badly, dead: false })
  // …and the pigs after it are not walked yet: their reaction waits for the
  // next pass, which mode 16 runs once its watch is over (0x491A67).
  expect(played().map((one) => one.pig), 'the walk so far').toEqual([1, 2])
  expect(reaction.settle(), 'the next pass finds the next one').toEqual({ pig: after, dead: false })
  expect(played().map((one) => one.pig)).toEqual([3])
  // exe: 0x497777 — the walk to the end finds nobody, and the turn goes on.
  expect(reaction.settle(), 'nobody left').toBe(null)
})

test('a pig hurt but left on twenty points or more is not stopped on', { tag: '@nodata' }, () => {
  const twenty = pigAt(1, 20)
  const { reaction, played } = field([twenty], () => false, [0])
  reaction.took(twenty.id, 5)
  // exe: turns/sarge-multiplayer.md, 0x49771E..0x497725 — `jl`, strictly under
  // 0xA00: twenty points on the dot goes on.
  expect(reaction.settle()).toBe(null)
  expect(played().map((one) => one.pig), 'it still brushes itself off').toEqual([1])
})

test('a pig under twenty points that was not hurt since the last pass is not stopped on', { tag: '@nodata' }, () => {
  const low = pigAt(1, 5)
  const { reaction, played } = field([low], () => false)
  // exe: turns/sarge-multiplayer.md, 0x49771A — the wound pass answers no damage
  // (`jle`), so the walk goes past it whatever its health.
  expect(reaction.settle()).toBe(null)
  expect(played()).toEqual([])
})

test('a pig the poison has hurt is stopped on as well, after its sneeze', { tag: '@nodata' }, () => {
  const sick = pigAt(1, 8)
  const { reaction, sneezed } = field([sick], () => true)
  reaction.took(sick.id, 5)
  // exe: turns/sarge-multiplayer.md, 0x49771A..0x497725 — the stop asks the
  // damage and the health, not what the wound pass played (0x467F77).
  expect(reaction.settle()).toEqual({ pig: sick, dead: false })
  expect(sneezed()).toEqual([1])
})

test('R1 the pass kills the pigs a blow brought to nothing, one at a time, in the walk’s order', { tag: '@nodata' }, () => {
  const deep = pigAt(1, -30)
  const well = pigAt(2, 40)
  const spent = pigAt(3, 0)
  const { reaction, played } = field([deep, well, spent], () => false, [0])
  for (const pig of [deep, well, spent]) reaction.took(pig.id, 5)
  expect([deep, spent].some(isDead), 'alive until the pass').toBe(false)
  // exe: damage/dying-body.md § Who kills it, and when — 0x497760's walk runs
  // the wound pass 0x467EC0 on each pig (0x497714), whose TakeDamage(0, 5)
  // kills one under a point (0x467F03), and stops on the corpse (0x49772F).
  expect(reaction.settle()).toEqual({ pig: deep, dead: true })
  expect(isDead(deep)).toBe(true)
  expect(isDead(spent), 'the walk has not come to it').toBe(false)
  expect(played(), 'nor to the one after').toEqual([])
  // exe: 0x4976FE, 0x491A8E — the next pass is run once the corpse is in state
  // 8, which the walk skips.
  deep.gone = true
  expect(reaction.settle()).toEqual({ pig: spent, dead: true })
  expect(played().map((one) => one.pig)).toEqual([2])
})

test('the walk takes the dying and the hurt in one order: a hurt pig ahead of a corpse comes first', { tag: '@nodata' }, () => {
  const badly = pigAt(1, 12)
  const spent = pigAt(2, 0)
  const { reaction } = field([badly, spent], () => false, [0])
  for (const pig of [badly, spent]) reaction.took(pig.id, 5)
  // exe: turns/lost-turn-corpse.md, 0x49771A..0x497739 — one walk, stopping on
  // the first pig either wounded under 0xA00 or dying: the hurt one ahead of
  // the corpse is mode 16's (0x497868) before the corpse is mode 15's.
  expect(reaction.settle()).toEqual({ pig: badly, dead: false })
  expect(isDead(spent), 'the walk has not come to it').toBe(false)
  expect(reaction.settle()).toEqual({ pig: spent, dead: true })
})

test('a dead pig does not brush itself off', { tag: '@nodata' }, () => {
  const dead = pigAt(1, 0)
  const { reaction, played, rolled } = field([dead], () => false)
  reaction.took(dead.id, 5)
  reaction.settle()
  // exe: movement/clips.md — 0x467f06 sends state 6 past the reaction.
  expect(played()).toEqual([])
  expect(rolled()).toBe(0)
})

test('a dead pig does not sneeze', { tag: '@nodata' }, () => {
  const dead = pigAt(1, 0)
  const { reaction, sneezed } = field([dead], () => true)
  reaction.took(dead.id, 5)
  reaction.settle()
  // exe: movement/clips.md — 0x467f06 sends state 6 past the reaction.
  expect(sneezed()).toEqual([])
})

test('a bystander plays a sneeze through; the stand comes back after it', { tag: '@nodata' }, () => {
  const acting = pigAt(1)
  const bystander = pigAt(2)
  // A clip table long enough to index 37 by, each a second long at 25 frames.
  const anim = createAnim(Array.from({ length: 83 }, () => ({ frameCount: 25 })))
  const core = {
    query: terrain(() => 0),
    anim,
    tumbles: { has: () => false },
    walkHome: { walking: () => false },
    // Nobody is MAD: no pig is out of its own control (lib/game/madRun.ts).
    madRun: { running: () => false },
    everyone: () => [acting, bystander],
    // What the idle picker reads once the sneeze is through
    // (lib/game/idlePick.ts): a clean, healthy, empty-handed bystander, and a
    // roll of 0x4000 — `% 45` is 4, the byte map's arm 3, clip 27.
    clips: Array.from({ length: 83 }, () => ({ frameCount: 25 })),
    random: () => 0.5,
    afflicted: () => false,
    // Nobody close enough to flinch, nothing in the air (lib/game/flinch.ts,
    // lib/game/cowerBox.ts).
    flinch: createFlinch({ pigs: () => [acting, bystander], afflicted: () => false }),
    cowerBox: createCowerBox(),
    // No burst under way.
    shots: { inBurst: () => false },
    indoors: { inside: () => null, holdsBody: () => false },
    idleCold: false,
    computerTurn: () => false,
    state: { holding: null },
    emit: () => {}
  } as unknown as BattleCore

  anim.setClip(bystander, ANIM.IDLE)
  // exe: weapons/gas.md, 0x477b6a..0x477b74 — SetAnim(0x25, 0, 1, 1), a repeat count
  // of one, and nothing in the exe's standing state stamps over a running clip.
  anim.playOnce(bystander, SNEEZE_CLIP)
  dressBystanders(core, acting)
  expect(anim.wornBy(bystander).index, 'the next frame').toBe(SNEEZE_CLIP)
  anim.update(10)
  // exe: anim/idle.md, 0x46F4C7 — the pass of an idle clip (0x471FC0 counts
  // the sneeze among them) ends, and the idle picker is asked again.
  dressBystanders(core, acting)
  expect(anim.wornBy(bystander).index, 'after it').toBe(ANIM.IDLE)
})
