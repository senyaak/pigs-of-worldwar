// WHOM THE COMPUTER GOES FOR — the exe's target picker 0x448F70, the enemy
// list it reads, and the give-up's next target (`ai/walk-choice.md` § The
// opening target; `ai/walk.md` § The turn; `ai/inside.md` § A failed plan,
// and the give-up).
//
// At the head of each computer pig's turn the exe rebuilds its ENEMY LIST and
// asks the picker for one enemy. The picker tries four stages in order and
// the first that gives a pig is the answer:
//
//   1. an enemy within 4144 of the pig, or the pig in a PILLBOX: the list's
//      head, the nearest enemy;
//   2. the nearest enemy in a vehicle or in a building that is not a SHELTER;
//   3. with a heavier weapon in its kit: the enemy who stands among the most
//      of its own side, counted against the computer's own;
//   4. by the pig's rank.
//
// When the computer gives up on a target it takes the next entry of the same
// list. Everything here is the exe's, line by line; the brain decides what to
// DO about the target (lib/game/grunt.ts, lib/game/plan.ts).
//
// Pure: the pig list in, a pig out. The list and its cursor are the turn's
// own state, held by the brain from the first think to the handover.

import type { FieldPig } from './ai'
import type { Pig } from './game'
import { qsort } from './qsort'
import { toExeY } from './terrain'

/** The enemy list's room: fourteen entries (0x44A7D5..0x44A858). */
export const LIST_ROOM = 14

/** Stage 1's range: any enemy nearer than 0x1030 = 4144 (0x449007). */
export const NEAR_RANGE = 0x1030

/** The building kind `[bld+0xD4]` + 1 of a PILLBOX (0x448FA4, kind 3;
 * lib/game/buildings.ts counts from 1). */
export const PILLBOX = 4

/** …and of a SHELTER, the one building stage 2 passes over (0x449117, kind 4). */
export const SHELTER = 5

/** Stage 3's ring round an enemy: pigs nearer than 0x600 = 1536 (0x447744). */
export const CROWD_RANGE = 0x600

/** The SNIPER and SPY's prey: under 0xF00 = 30 points (0x4496DE). */
export const WEAK_BELOW = 30

/** The medics' friend in need: 60% of its maximum or less (0x44989F)… */
export const FRIEND_WOUNDED = 60
/** …and their enemy worth finishing: 50% or less (0x4498F1). */
export const ENEMY_WOUNDED = 50

/** The SURGEON's rank, which the engineers look for first (0x449746). */
export const SURGEON = 13

/**
 * 0x4A8800: the 3-D distance between two bodies, whole units, held to 16
 * bits as every caller masks it (`ai/walk-choice.md`, its head). The remake's
 * heights are half the exe's (lib/game/terrain.ts, `toExeY`).
 */
export const exeDistance = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number }
): number => {
  const dx = Math.trunc(b.x) - Math.trunc(a.x)
  const dy = Math.trunc(toExeY(b.y)) - Math.trunc(toExeY(a.y))
  const dz = Math.trunc(b.z) - Math.trunc(a.z)
  return Math.trunc(Math.sqrt(dx * dx + dy * dy + dz * dz)) & 0xffff
}

/** 0x44A500's key: the squared x-z distance, each coordinate made whole
 * (0x44A6C9..0x44A7BA). */
const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => {
  const dx = Math.trunc(a.x) - Math.trunc(b.x)
  const dz = Math.trunc(a.z) - Math.trunc(b.z)
  return dx * dx + dz * dz
}

/**
 * **The enemy list** `[ai+0x3CC]`, with its cursor `[ai+0x404]` and the pig
 * the give-up skips, `[0x51BCD8]`.
 */
export interface EnemyList {
  /** Up to fourteen enemies, nearest first, measured flat from where the pig
   * stood when the list was built. */
  readonly entries: readonly FieldPig[]
  /** The next entry a pull answers. */
  cursor: number
  /** The pig every pull passes over once the give-up has begun, or null. */
  skip: FieldPig['id'] | null
}

/**
 * The pig a laid charge set aside, `[ai+0x3C8]` (written 0x446297,
 * lib/game/chargeArm.ts), or null for none: every enemy test of the
 * controller skips it, until the reset of a fresh think clears it
 * (0x444582) — after that reset has built the enemy list with it
 * (0x4444BA, 0x44A824).
 */
export type Aside = FieldPig['id'] | null

/**
 * Whether a pig of the pig list is on the FIELD the computer's loops walk
 * (`AiFacts.field`): the enemy list's test skips states 8 (gone) and 1 (still
 * off the field) and nothing else of the state (0x44A803..0x44A82C), and the
 * picker's loops skip state 8 (`ai/dying-target.md`). So a corpse still
 * lying, the exe's state 6 or 7, is on it — the one a lost turn leaves
 * included (`turns/lost-turn-corpse.md` § The corpse stays).
 */
export const onField = (pig: { gone: Pig['gone'] }, offField: boolean): boolean => !pig.gone && !offField

/** Whether `pig` is an enemy of `me` for every loop here (e.g.
 * 0x448FBE..0x448FF4): on another side, not hidden and not the pig set aside
 * (0x448FE9). The field holds no pig in state 8 or 1 (`onField`). */
export const isEnemy = (pig: FieldPig, me: FieldPig, aside: Aside): boolean =>
  pig.side !== me.side && !pig.hidden && pig.id !== aside

/** A friend of `me` for the medics (0x4497CC..0x4497FA): its own side, not
 * itself, not in a vehicle or a building. */
const isFriend = (pig: FieldPig, me: FieldPig): boolean =>
  pig.side === me.side && pig.id !== me.id && pig.inside === null

/**
 * **0x44A7D0**: the first fourteen enemies of the pig list in its order,
 * sorted nearest first by 0x44A500 (`ai/walk-choice.md` § The enemy list).
 * The sort is the C runtime's `qsort` (0x44A87B, lib/game/qsort.ts), which
 * keeps no order between enemies at one distance: of two alone the later in
 * the pig list comes first, and among more it depends on every other one's
 * place and distance (`ai/qsort.md` § The order of a tie).
 */
export function enemyList(field: readonly FieldPig[], me: FieldPig, aside: Aside): EnemyList {
  const entries = field
    .filter((pig) => isEnemy(pig, me, aside))
    .slice(0, LIST_ROOM)
    .map((pig) => ({ pig, key: flat(pig, me) }))
  qsort(entries, (a, b) => a.key - b.key)
  return { entries: entries.map((one) => one.pig), cursor: 0, skip: null }
}

/**
 * **0x44A890**: the entry at the cursor, and the cursor moves on. At fourteen
 * it answers nothing and stays (0x44A89D). Once the give-up has set its pig,
 * that pig is passed over (0x44A8C7..0x44A8E8), and an entry read as the
 * cursor reaches fourteen is not answered (0x44A8EA): the fourteenth entry
 * never comes back on that path. Past the list's count every entry is empty.
 */
export function pull(list: EnemyList): FieldPig | null {
  if (list.cursor >= LIST_ROOM) return null
  if (list.skip === null) return list.entries[list.cursor++] ?? null
  let entry: FieldPig | null
  do {
    entry = list.entries[list.cursor++] ?? null
  } while (entry !== null && entry.id === list.skip && list.cursor < LIST_ROOM)
  return list.cursor >= LIST_ROOM ? null : entry
}

/** **0x449B10(pig, rank)**: pulls until a pig of that rank, or nothing
 * (0x449B28..0x449B39). */
const pullRank = (list: EnemyList, rank: number): FieldPig | null => {
  for (;;) {
    const entry = pull(list)
    if (entry === null || entry.rank === rank) return entry
  }
}

/** One pick, and the line that chose it — the telemetry's account. */
export interface Pick {
  target: FieldPig
  why: string
}

/** What the picker is asked with. */
export interface PickAsk {
  /** The pig list in its order (lib/game/ai.ts, `AiFacts.field`). */
  field: readonly FieldPig[]
  /** The pig whose turn it is. */
  me: FieldPig
  /** Its enemy list, built at the turn's first think. */
  list: EnemyList
  /** The skills it carries (stage 3). */
  carrying: readonly { skill: number; amount: number }[]
  /** How many PLAYERS the game is for, `[0x5206F0]` (lib/game/game.ts). */
  players: number
  /** The picker's second argument: set, the head is the answer whatever
   * else holds (0x449024, 0x441A70 passes 0, 0x44190B passes 1). */
  head: boolean
  /** The pig a laid charge set aside (`Aside`). */
  aside: Aside
}

/** Stage 3's kit test (0x449062..0x44909C): a slot with an amount holding a
 * skill of 19..44 or 47..49, not 33 or 34. */
export const heavier = (carrying: readonly { skill: number; amount: number }[]): boolean =>
  carrying.some(
    ({ skill, amount }) =>
      amount !== 0 &&
      ((skill >= 19 && skill <= 44) || (skill >= 47 && skill <= 49)) &&
      skill !== 33 &&
      skill !== 34
  )

/**
 * **0x447640(pig, enemy, …, 1)**: one, plus each pig not on the computer's
 * side, less each on it, within 1536 of the enemy — the enemy itself not
 * counted, the acting pig counted (`weapons/suicide.md`, 0x447640).
 */
export const crowd = (field: readonly FieldPig[], me: FieldPig, enemy: FieldPig): number => {
  let n = 1
  for (const pig of field) {
    if (pig.id === enemy.id || exeDistance(enemy, pig) >= CROWD_RANGE) continue
    n += pig.side !== me.side ? 1 : -1
  }
  return n
}

/**
 * **The point 0x447640 packs for a skill of 19..34**: the middle of the enemy
 * and every other pig not on the computer's side within 1536 of it, each axis
 * the whole coordinates summed and divided with truncation; null when the enemy
 * stands alone, and the record keeps its target (0x4478E0..0x447914;
 * `ai/targeting-arm.md` § The point the arm aims at).
 */
export const crowdMiddle = (field: readonly FieldPig[], me: FieldPig, enemy: FieldPig): { x: number; z: number } | null => {
  const group = field.filter((pig) => pig.side !== me.side && pig.id !== enemy.id && exeDistance(enemy, pig) < CROWD_RANGE)
  if (group.length === 0) return null
  const sum = [enemy, ...group].reduce((at, pig) => ({ x: at.x + Math.trunc(pig.x), z: at.z + Math.trunc(pig.z) }), { x: 0, z: 0 })
  return { x: Math.trunc(sum.x / (group.length + 1)), z: Math.trunc(sum.z / (group.length + 1)) }
}

/** The whole percent of its maximum a pig has, `([+0x4C] >> 7) × 100 /
 * ([+0x3B8] >> 7)` (0x44984C..0x449865). */
const percent = (pig: FieldPig): number =>
  Math.trunc((Math.floor(pig.health) * 100) / Math.floor(pig.maxHealth))

/**
 * **0x449B40**: the enemy that has dealt the most damage, `[pig+0x1C8]`. A
 * tie goes to the nearer — but the distance it is measured against is
 * updated only on a tie, never when a new most is found
 * (0x449BA0..0x449BC5), so a later equal is taken only when it is nearer than
 * every tie seen before it.
 */
const mostDamage = (field: readonly FieldPig[], me: FieldPig, aside: Aside): FieldPig | null => {
  let best = 0
  let near = 0xffff
  let pick: FieldPig | null = null
  for (const pig of field) {
    if (!isEnemy(pig, me, aside)) continue
    if (pig.dealt > best) {
      best = pig.dealt
      pick = pig
    } else if (pig.dealt === best) {
      const d = exeDistance(me, pig)
      if (d < near) {
        near = d
        pick = pig
      }
    }
  }
  return pick
}

/**
 * **0x4495A0, one player**: the healthiest enemy, `[pig+0x4C]`. The nearest
 * distance is carried across new bests — a new best is kept, and the
 * distance moves only when it is the nearer — so a later equal wins only
 * when nearer than that (0x44961C..0x449657).
 */
const healthiest = (field: readonly FieldPig[], me: FieldPig, aside: Aside): FieldPig | null => {
  let best = 0
  let near = 0xffff
  let pick: FieldPig | null = null
  for (const pig of field) {
    if (!isEnemy(pig, me, aside)) continue
    if (pig.health > best) {
      best = pig.health
      pick = pig
      near = Math.min(near, exeDistance(me, pig))
    } else if (pig.health === best) {
      const d = exeDistance(me, pig)
      if (d < near) {
        near = d
        pick = pig
      }
    }
  }
  return pick
}

/** The nearest of the pigs `which` accepts, by 0x4A8800, the first in the
 * pig list on a tie. */
const nearest = (
  field: readonly FieldPig[],
  me: FieldPig,
  which: (pig: FieldPig) => boolean
): FieldPig | null => {
  let near = 0xffff
  let pick: FieldPig | null = null
  for (const pig of field) {
    if (!which(pig)) continue
    const d = exeDistance(me, pig)
    if (d < near) {
      near = d
      pick = pig
    }
  }
  return pick
}

/** Stage 4, the rank switch (bytes 0x449568, dwords 0x449544). */
const byRank = (ask: PickAsk): Pick | null => {
  const { field, me, list, players, aside } = ask
  const head = (why: string): Pick | null =>
    list.entries[0] ? { target: list.entries[0], why } : null
  const rank = me.rank
  // 0 GRUNT, 8 SCOUT: 0x449580, the head.
  if (rank === 0 || rank === 8) return head(`rank ${rank}: the head (0x449580)`)
  // 1..3 the heavy weapons: 0x4495A0 — the head in a game of more than one
  // player (0x4495A8..0x4495BC), the healthiest in one.
  if (rank >= 1 && rank <= 3) {
    if (players > 1) return head(`rank ${rank}: the head (0x4495B7)`)
    const pick = healthiest(field, me, aside)
    return pick ? { target: pick, why: `rank ${rank}: the healthiest (0x44962A)` } : null
  }
  // 4 COMMANDO: 0x449970 — the most kills, the first on a tie
  // (0x4499BD..0x4499CA); with none anywhere, 0x449B40.
  if (rank === 4) {
    let best = 0
    let pick: FieldPig | null = null
    for (const pig of field) {
      if (isEnemy(pig, me, aside) && pig.kills > best) {
        best = pig.kills
        pick = pig
      }
    }
    if (pick) return { target: pick, why: 'rank 4: the most kills (0x4499CA)' }
    const dealt = mostDamage(field, me, aside)
    return dealt ? { target: dealt, why: 'rank 4: the most damage dealt (0x449B40)' } : null
  }
  // 5..7 the engineers: 0x449740 — 0x449B10 with 13, 12, 11, then the head.
  if (rank >= 5 && rank <= 7) {
    for (const wanted of [SURGEON, 12, 11]) {
      const pick = pullRank(list, wanted)
      if (pick) return { target: pick, why: `rank ${rank}: the nearest of rank ${wanted} (0x449B10)` }
    }
    return head(`rank ${rank}: the head (0x449787)`)
  }
  // 9 SNIPER, 10 SPY: 0x449680 — the nearest under 30 points; with none,
  // the first enemy of the pig list, because the running best is compared
  // against the pig's own address on that path (0x449702..0x449708).
  if (rank === 9 || rank === 10) {
    const weak = nearest(field, me, (pig) => isEnemy(pig, me, aside) && pig.health < WEAK_BELOW)
    if (weak) return { target: weak, why: `rank ${rank}: the nearest under 30 points (0x4496FC)` }
    const first = field.find((pig) => isEnemy(pig, me, aside)) ?? null
    return first ? { target: first, why: `rank ${rank}: the first enemy listed (0x449724)` } : null
  }
  // 11..13 the medics: 0x4497A0.
  if (rank >= 11 && rank <= 13) {
    const poisoned = nearest(field, me, (pig) => isFriend(pig, me) && pig.poisoned)
    if (poisoned) return { target: poisoned, why: `rank ${rank}: a poisoned friend (0x449820)` }
    const hurt = nearest(field, me, (pig) => isFriend(pig, me) && percent(pig) <= FRIEND_WOUNDED)
    if (hurt) return { target: hurt, why: `rank ${rank}: a friend at 60% or less (0x4498B9)` }
    const wounded = nearest(field, me, (pig) => isEnemy(pig, me, aside) && percent(pig) <= ENEMY_WOUNDED)
    if (wounded) return { target: wounded, why: `rank ${rank}: an enemy at 50% or less (0x449935)` }
    return head(`rank ${rank}: the head (0x44994E)`)
  }
  // 14..16 the heroes: 0x449A00 looks for an enemy near a wounded friend but
  // stores a register its loop has left empty (0x449AD4), so 0x449B40 decides.
  if (rank >= 14 && rank <= 16) {
    const dealt = mostDamage(field, me, aside)
    return dealt ? { target: dealt, why: `rank ${rank}: the most damage dealt (0x449AF9)` } : null
  }
  // Above 16 the switch has no case (0x449355).
  return null
}

/**
 * **The picker, 0x448F70** (`ai/walk-choice.md` § The picker, in order). Null
 * when no stage gives a pig: no enemy left.
 */
export function pickTarget(ask: PickAsk): Pick | null {
  const { field, me, list, aside } = ask
  const head = list.entries[0] ?? null
  // Stage 1 (0x448F95..0x449022 → 0x449480).
  const inPillbox = me.inside !== null && me.inside.mount === 'building' && me.inside.kind === PILLBOX
  const close = field.some((pig) => isEnemy(pig, me, aside) && exeDistance(me, pig) < NEAR_RANGE)
  if (ask.head || inPillbox || close) {
    if (head === null) return null
    const why = ask.head
      ? 'asked for the head (0x449480)'
      : inPillbox
        ? 'in a pillbox: the head (0x448FAD)'
        : 'an enemy within 4144: the head (0x449007)'
    return { target: head, why }
  }
  // Stage 2 (0x4490BF..0x449145).
  const housed = nearest(
    field,
    me,
    (pig) =>
      isEnemy(pig, me, aside) &&
      pig.inside !== null &&
      (pig.inside.mount === 'vehicle' || pig.inside.kind !== SHELTER)
  )
  if (housed) return { target: housed, why: 'the nearest enemy inside (0x449135)' }
  // Stage 3 (0x449201..0x44929E): the highest n above 1, the first on a tie.
  if (heavier(ask.carrying)) {
    let best = 1
    let pick: FieldPig | null = null
    for (const pig of field) {
      if (!isEnemy(pig, me, aside)) continue
      const n = crowd(field, me, pig)
      if (n > best) {
        best = n
        pick = pig
      }
    }
    if (pick) return { target: pick, why: `the enemy among the most of its side, n = ${best} (0x449280)` }
  }
  // Stage 4.
  return byRank(ask)
}

/**
 * **The give-up's next target, 0x449FC0** (`ai/inside.md` § A failed plan,
 * and the give-up, step 2): on its first call it sets the current target as
 * the pig to pass over and puts the cursor back to the head (0x449FFC..0x44A010);
 * every call takes the next entry (0x44A01C). Null when the list is spent.
 */
export function giveUp(list: EnemyList, current: FieldPig['id'] | null): FieldPig | null {
  if (list.skip === null && current !== null) {
    list.skip = current
    list.cursor = 0
  }
  return pull(list)
}
