// RANDOM GENERATED LEVEL, record 29: the six items GENERATE leads to.
//
// `[exe]` `frontend/level-code.md` § Record 29's six items (`frontend/menus.js`
// for the words and actions): SURVIVAL- and DEATHMATCH- CUSTOM, RANDOM and
// CODE, fetext 113..118. SELECT on record 29 sets the death match byte
// `[0x5207A9]` to whether the lit item is 3 or more (0x42C9F5..0x42C9FC), then
// runs the item's own action (0x42CA02): CUSTOM opens record 46, RANDOM makes a
// fresh code and goes to the PLAYER screen (0x42BEC0..0x42BECD), CODE opens
// record 11, ENTER THE LEVEL CODE. So the left word is the game and the right
// one where the level comes from.
//
// Pure.

/** Record 29's items, top to bottom. */
export enum GenerateItem {
  SurvivalCustom = 0,
  SurvivalRandom = 1,
  SurvivalCode = 2,
  DeathmatchCustom = 3,
  DeathmatchRandom = 4,
  DeathmatchCode = 5
}
export const GENERATE_ITEMS = 6

/** fetext: SURVIVAL-CUSTOM; the rest follow it, 114..118. */
export const GENERATE_ITEM_TEXT = 113

/** Where an item's level comes from. */
export enum LevelFrom {
  Custom = 0,
  Random = 1,
  Code = 2
}

/** Items 0..2 and 3..5 each run CUSTOM, RANDOM, CODE. */
export const levelFrom = (item: GenerateItem): LevelFrom => (item % 3) as LevelFrom

/** `[0x5207A9]` = lit item ≥ 3: the DEATHMATCH items start a death match. */
export const isDeathMatchItem = (item: GenerateItem): boolean => item >= GenerateItem.DeathmatchCustom
