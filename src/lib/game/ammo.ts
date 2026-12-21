// What a PROJECTILE looks like — the model the engine hangs on the thing in the
// air, which is not the model that was in the hand.
//
// **The object name table settles it.** 0x4d9680 is 466 pointers to names, in
// groups fenced by `START_OF_`/`END_OF_` strings, and `START_OF_AMMO` is at 387:
// so a projectile row's id indexes it directly, which is why row 40 is id
// 0x1AC = 428 (`weapons/mines.md`). Reading the AMMO run off:
//
// ```
// 418 WE_ROLL   422 WE_ROCKT   426 WE_APMIN   430 WE_BAZZ   440 WE_BANG
// 419 WE_ROLL   423 WE_ROCKT   427 WE_APMIN   431 WE_BAZZ   441 WE_TNT2
// 420 WE_GRE2   424 BULL1      428 WE_APMIN   432 BULL1     442 BULL1
// 421 WE_SU_GR  425 WE_BALL    429 WE_APMIN   433 WE_BOMB
// ```
//
// **Rows 428 and 429 — the two mines a foot sets off — are `WE_APMIN`**, an
// anti-personnel mine of its own, and NOT the `WE_MINE` a pig carries. The
// remake drew the carried one because that was the only mine model it had a
// path to.
//
// The catch is where they live: `WE_APMIN`, `WE_GRE2`, `BULL1` and the rest of
// that run are not in `Chars/WEAPONS.MAD` at all — they are in **every map's own
// .MAD**, all 61 of them, beside the scenery. So a projectile's art comes off
// the map the same way a tree does, and `main/assets.ts` has to be told to load
// it: nothing in the .POG names it, so the loader's "one model per placed
// record" pass walks straight past.
//
// **And it is the map's copy even where `Chars/WEAPONS.MAD` has one of the same
// name.** The model builder of every drawable object, 0x45E3A0, finds a
// projectile's model through the MAP's own table (0x45E3D3 → 0x4A6D00), and a
// map without the entry gets no model at all (0x45E44E;
// `weapons/laid-mine-draw.md`). `WE_ROLL` and `WE_BALL` are in both archives,
// and the two copies are different meshes: the hand's hangs off its origin to
// sit on a bone, the map's is centred on it (docs/facts/weapons/projectile-models.md).
//
// Pure: names only (plus the one pseudo-skill key the bomblet brings).

import { AIRSHIP_BOMB, BOMBLET, FIRE_BOMB, MINE_LAYER, SUB_SHELL } from './grenade'
import { ANIMAL_MODELS } from './animals'

/**
 * Models the ENGINE spawns that no map record places, so the map loader would
 * never reach them on its own.
 *
 * Only what is both read out of the name table AND drawn by the remake goes in
 * here — a list of everything in the AMMO run would load 55 models for the two
 * that are used.
 */
// …and CRATE4, HIDE's fallback disguise (lib/game/hide.ts): the decoy is
// normally a model a record already placed — safe by construction — but a
// map with nothing disguisable near falls back to the crate, and a map that
// never PLACED one would spawn nothing, which is the exact silent failure
// the BOOTS entry below records.
// …WE_BALL, the MEDICINE BALL in flight (row 425), and WE_SU_GR, the
// cluster's BOMBLET (row 421) — thrown by the engine, placed by no record,
// so they take the same door.
// …and WESUBB, the MORTAR's SUB-SHELL (row 399) — three of them come out of
// every shell and no record places one either.
// …and WE_GRE2, the grenade in flight (rows 412, 413, 417, 420) — in all 61
// map archives and not in `Chars/WEAPONS.MAD` (objects/name-table.md).
// …and WE_ROLL, the roller and the launched grenade in flight (rows 418, 419),
// and WE_SMOK2, the gas grenades' (rows 414..416) — both in all 61 map
// archives; `WE_ROLL` is in `Chars/WEAPONS.MAD` as well, but that copy is the
// hand's, not the one the engine flies (measured, #273).
// …and CRATE1 and CRATE2, the crates the map script MAKES (lib/game/scriptDrop.ts:
// models 0x14 and 0x15, rows 20 and 21 of the name table) — every one of the 61
// map archives ships both (measured, `grep -l` over `Maps/*.MAD`), and a map
// that places neither would otherwise make one with no art.
// …and PROPOINT, the medal the map script MAKES (lib/game/scriptDrop.ts: model
// 0x17, row 23) — in all 61 map archives (measured, `grep -l PROPOINT.VTX` over
// `Maps/*.MAD`, 2026-12-08), where only 9 maps place one.
// …and WE_ROCKT, the 15 ROCKET's round and the 16 GUIDED MISSILE (rows 434
// and 422) — in all 61 map archives and not in `Chars/WEAPONS.MAD`
// (measured, e2e/002/rocket-model.spec.ts).
// …and RPACK, the JETPACK's pack once its rider lets go of it (row 435) — in
// all 61 map archives (measured, e2e/002/jetpack-art.spec.ts).
// …and AIRSHIP1, the AIR STRIKE's airship (object 450, `objects/vehicle-art.md`:
// in all 61 map archives and placed by none), and WE_BOMB, its bombs (row 390,
// `objects/name-table.md`) — both in all 61 (measured, `grep -l` over
// `Maps/*.MAD`, 2026-12-04).
// …and WE_FIRB, 59's fire bombs (row 391, `objects/name-table.md`) — in all 61
// (measured, `grep -l WE_FIRB.VTX` over `Maps/*.MAD`, 2026-12-09;
// e2e/002/air-strike.spec.ts).
// …and WE_SUPAB, the AIRBURST's and the SUPER AIRBURST's shell (rows 388 and
// 389, `objects/name-table.md`) — in all 61 and not in `Chars/WEAPONS.MAD`
// (measured, `grep -l WE_SUPAB.VTX` over `Maps/*.MAD`, 2026-12-11, #246).
// …and WE_REMO, the BIG_GUN's six shells in flight (rows 392..397,
// `objects/name-table.md`) — in all 61 and not in `Chars/WEAPONS.MAD`
// (measured, e2e/002/shell-model.spec.ts).
// …and the ANIMALS' seven, FISH, BYRD2, BYRD21, BYRD22, BEE, BUTTFLY and
// BUTTFLY1 (lib/game/animals.ts): no map places a bird, a bee or a butterfly,
// and the FISH records are drawn by no prop (`objects/animals.md` § Where an
// animal comes from). BYRD2 is in all 61 archives and the other six in 51
// (`objects/animals.py`); BYRD22 is loaded for the patch alone.
// …and WE_TNT2, a laid TNT (row 441, `objects/name-table.md`) — in all 61 and
// not in `Chars/WEAPONS.MAD` (measured, `grep -l WE_TNT2.VTX` over
// `Maps/*.MAD` and `grep -c` over `Chars/WEAPONS.MAD`, 2026-12-21, #759).
export const SPAWNED_MODELS = [
  ...ANIMAL_MODELS,
  'AIRSHIP1',
  'WE_APMIN',
  'WE_BAZZ',
  'BOOTS',
  'CRATE1',
  'CRATE2',
  'CRATE4',
  'PROPOINT',
  'RPACK',
  'WE_BALL',
  'WE_BOMB',
  'WE_FIRB',
  'WE_GRE2',
  'WE_REMO',
  'WE_ROCKT',
  'WE_ROLL',
  'WE_SMOK2',
  'WE_SU_GR',
  'WE_SUPAB',
  'WE_TNT2',
  'WESUBB'
]

/** What a finished death leaves on the spot (three/remains.ts). In every map's
 * own .MAD and in no .POG — exactly the case this list exists for: without the
 * entry the geometry was never parsed, `spawn('BOOTS')` answered null, and the
 * boots silently never appeared (play, 2026-08-23: "сапогов не осталось"). */
export const REMAINS_MODEL = 'BOOTS'

/**
 * The model a SKILL's projectile wears, by the same table — or null when the
 * remake has nothing better than the thing that was in the hand.
 *
 * Only the ones that are both read AND loaded go in here. The BAZOOKA's rocket
 * is row **398, `WE_BAZZ`**, and it matters twice over: what is in the hand for
 * skill 29 is `bazookr`, the LAUNCHER, so without this a fired rocket flew as a
 * second launcher.
 *
 * The GRENADE's is row **412, `WE_GRE2`** — and the CLUSTER's 413, HIGH
 * EXPLOSIVE's 417 and the SUPER GRENADE's 420 are the same name
 * (objects/name-table.md, the skill records' +0x10 at 0x4D7900 on). What is in
 * the hand for all four is `WE_GREN` (weapons.ts model 12), so without this a
 * thrown grenade flew as the hand's copy.
 *
 * The ROLLER's is row **419, `WE_ROLL`**, the name of what is in its hand as
 * well (weapons.ts model 14) — but the hand's is `Chars/WEAPONS.MAD`'s copy and
 * the flying one is the map's (the builder above). The gas grenades' are rows
 * **414..416, all `WE_SMOK2`**: 24 is 414, 25 is 415, and 23 and 26 share 416
 * (objects/name-table.md, record +0x10 at 0x4D7900 + 0x50·(skill − 19)). What
 * is in the hand for all four is `WE_SMOKE` (weapons.ts model 16).
 */
// The MEDICINE BALL's flight is row **425, `WE_BALL`** — what is in the hand
// for skill 33 is its own held mesh (weapons.ts row +0x0C = 27), so without
// this the thrown ball flew as the held model. The BOMBLET (the cluster's
// child, `BOMBLET` in lib/game/grenade.ts) is row **421, `WE_SU_GR`** and has
// no held model at all — nobody ever carries one.
// The MORTAR's shell is row **430**, which the name table gives as `WE_BAZZ`
// as well — the rocket's mesh serves both — and what is in the hand for
// skill 28 is `mortr`, the TUBE, so without this a fired shell flew as a
// second mortar. Its three children are row **399, `WESUBB`**, a mesh of
// their own that nothing else in the game uses.
// The GRENADE LAUNCHER's is row **418, `WE_ROLL`** (`objects/name-table.md`;
// record +0x10 at 0x4D7C70 is 0x1A2) — the roller's own mesh, the map's copy
// like every projectile's. What is in
// the hand for skill 30 is model 28, `grenlau`, the LAUNCHER
// (`weapons/hand-models.md`), so without this a launched grenade would fly as a
// second launcher.
// The ROCKET's round is row **434**, the GUIDED MISSILE row **422** and the
// HOMING MISSILE row **423**, all `WE_ROCKT` (`weapons/missiles.md`, the rows
// table; `objects/name-table.md`, 0x4D9680) — one rocket mesh for the three
// missiles. What is in the hand for all three is model 29, `rocklau`, the
// LAUNCHER, so without this the round was a sphere of its kind's body size
// (three/shots.ts).
// The two mines a pig LAYS, 35 and 36, are rows **426 and 427**, both
// `WE_APMIN`: the laying projectile is kind 38 or 39 and its id is the kind
// plus 0x184 (`weapons/laid-mine-draw.md`, 0x431F8A), which the name table
// points at the same string as the trodden 428 and 429. What lies on the
// ground until the turn's end plants it is that model, never the hand's
// `WE_MINE` (three/mineArt.ts). The MINE SHELL's five children are the same
// row 426 (`weapons/cluster.md`, 0x434A37), so they fly as `WE_APMIN` too.
// The JETPACK's pack is row **435, `RPACK`** (`weapons/emplaced.md`, the
// rows table; `objects/name-table.md`), the name of what the pig wears on its
// back while it holds skill 50 (`weapons/notes.md`, 0x4702E9). It is drawn on
// its own only once its rider lets go (`[+0x30] = 1` at 0x435DE9,
// `weapons/jetpack.md`; three/jetpackArt.ts).
// The AIRBURST's shell is row **388** and the SUPER AIRBURST's **389**, both
// `WE_SUPAB` (`objects/name-table.md`; record +0x10 at 0x4D7CB0 is 0x184 and at
// 0x4D7D00 is 0x185, `weapons/cluster.md`). What is in the hand for both is
// model 19, `airbrst` (their one fire arm 0x47AF2A, `weapons/cluster.md`), so
// without this a fired shell flew as the hand's copy. The super's two children
// are the airburst's own row 388 (0x433986), so they fly as `WE_SUPAB` too.
// The BIG_GUN's six shells are rows **392..397, all `WE_REMO`**
// (`objects/name-table.md`; record +0x10 at 0x4D7310 + 80·skill: 39 is 394,
// 40 395, 41 392, 42 393, 43 397, 44 396, `weapons/artillery.md`). No pig
// holds them — the gun does (lib/game/buildings.ts) — so without this a fired
// shell was seen as its trail only, and 41, which lays none, as its clouds.
// The tank's three are rows **436 `WE_SUPAB`** (47 TANK AIRBURST), **437
// `WE_BAZZ`** (48 TANK BAZOOKA) and **439 `WE_BAZZ`** (49 TANK MORTAR)
// (`weapons/emplaced.md`, the rows table; record +0x10 at 0x4D81C0, 0x4D8210,
// 0x4D8260), held by no pig either, so they flew undrawn.
// A laid TNT is row **441, `WE_TNT2`** (`objects/name-table.md`; record +0x10
// at 0x4D7EA0 is 0x1B9, `weapons/mines/tnt-super-tnt.md`). What is in the hand
// for skill 37 is model 15, `WE_TNT` (`weapons/notes.md`), so without this
// the charge on the ground was the hand's copy, stood on its end.
export const PROJECTILE_MODEL: Record<number, string> = {
  15: 'WE_ROCKT',
  16: 'WE_ROCKT',
  19: 'WE_GRE2',
  20: 'WE_GRE2',
  21: 'WE_GRE2',
  22: 'WE_ROLL',
  23: 'WE_SMOK2',
  24: 'WE_SMOK2',
  25: 'WE_SMOK2',
  26: 'WE_SMOK2',
  27: 'WE_GRE2',
  28: 'WE_BAZZ',
  29: 'WE_BAZZ',
  30: 'WE_ROLL',
  31: 'WE_SUPAB',
  32: 'WE_SUPAB',
  33: 'WE_BALL',
  34: 'WE_ROCKT',
  35: 'WE_APMIN',
  36: 'WE_APMIN',
  37: 'WE_TNT2',
  39: 'WE_REMO',
  40: 'WE_REMO',
  41: 'WE_REMO',
  42: 'WE_REMO',
  43: 'WE_REMO',
  44: 'WE_REMO',
  47: 'WE_SUPAB',
  48: 'WE_BAZZ',
  49: 'WE_BAZZ',
  50: 'RPACK',
  [BOMBLET]: 'WE_SU_GR',
  [SUB_SHELL]: 'WESUBB',
  [AIRSHIP_BOMB]: 'WE_BOMB',
  [FIRE_BOMB]: 'WE_FIRB',
  [MINE_LAYER]: 'WE_APMIN'
}

/** What a strike airship wears: object 450, `AIRSHIP1`, out of the MAP's
 * archive (three/airshipArt.ts). */
export const AIRSHIP_MODEL = 'AIRSHIP1'

/** What flies when this skill is fired, out of the MAP's archive, or null to
 * fall back to the held model (lib/game/weapons.ts). */
export const projectileModel = (skill: number | null): string | null =>
  skill === null ? null : (PROJECTILE_MODEL[skill] ?? null)

/** The model a mine on the ground wears: rows 428 and 429 of the name table,
 * both `WE_APMIN`, out of the MAP's archive. */
export const TRIPPED_MINE_MODEL = 'WE_APMIN'
