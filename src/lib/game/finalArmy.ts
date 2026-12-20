// THE LAST MISSION'S ENEMY: IZZY, then one ACE for each nation but the
// player's.
//
// The launch builds the enemy's roster like any other and then, on map id 24
// alone, writes over six of its eight slots (0x41A580, `army/final-army.md`
// § 1). Slot 0 becomes IZZY and keeps the nation, the voice and the origin it
// was rolled. Slots 1..5 take the six nations in their own order with the
// player's left out: each gets that nation's ACE's name, its uniform and its
// language, and keeps only the rolled voice. Who stands where and when the
// ACEs come in is the map's (lib/game/spawns.ts).
//
// The test is the MAP's, not the campaign's position: whatever launches FINAL
// gets this army.
//
// Pure: names and numbers in, a roster out.

import type { Pig } from './game'
import { NATIONS } from './nations'

/** Map id 24 (0x41A580), by its file's name. */
export const FINAL_MAP = 'FINAL'

/** One slot of the enemy's roster, as the launch leaves it. */
export interface EnemySlot {
  name: Pig['name']
  voice: Pig['voice']
  origin: Pig['origin']
  nation: Pig['nation']
}

/** The names the rewrite deals out. */
export interface FinalNames {
  izzy: Pig['name']
  /** By nation, 0..5. */
  aces: Pig['name'][]
}

/** `fetext` 0x2F4 (0x41A589). */
const IZZY = 0x2f4
/** `fetext` 0x2F6 + the ACE's nation (0x41A5EE). */
const ACES = 0x2f6

/**
 * The names for this map, or null for every map that is not FINAL. An install
 * whose text stops short of them is a broken one and throws.
 */
export function finalNames(map: string, strings: readonly string[]): FinalNames | null {
  if (map !== FINAL_MAP) return null
  const aces = strings.slice(ACES, ACES + NATIONS)
  if (aces.length < NATIONS) throw new Error(`fetext has ${strings.length} strings and no names for ${FINAL_MAP}'s army`)
  return { izzy: strings[IZZY], aces }
}

/** The rewrite, 0x41A589..0x41A633: `rolled` is the roster as the launch built
 * it, `own` the player's nation. Slots past the last ACE are left alone. */
export function finalArmy(rolled: readonly EnemySlot[], own: Pig['nation'], names: FinalNames): EnemySlot[] {
  const abroad = names.aces.map((name, nation) => ({ name, nation })).filter((ace) => ace.nation !== own)
  return rolled.map((slot, at) => {
    if (at === 0) return { ...slot, name: names.izzy }
    if (at > abroad.length) return slot
    const { name, nation } = abroad[at - 1]
    return { name, nation, origin: nation, voice: slot.voice }
  })
}
