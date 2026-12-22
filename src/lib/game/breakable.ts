// WHAT CAN BE BROKEN, and how much it takes — the exe's own table.
//
// Play: "тнт не дамажит дом." It does not, and the reason was that a HOUSE was
// never anything in this engine: only the training ground's dummies could be
// knocked down (lib/game/targets.ts), because those are the only things the
// remake had ever seen break. The original has no special case for a dummy at
// all — it is the same class as a tree and a wall, with a different number out of
// one table.
//
// The loader is legible end to end (0x4a58bb, objects/name-table.md): it
// looks the record's name up in the name table of 466 (0x4a58c4); kinds 0..27
// — buildings, bunkers, gun barrels, pickups — go elsewhere (0x4a5964), and so
// do 380 and up — animals, ammo, vehicles, pig markers (0x4a596d); 75 and 76,
// the two birds, make nothing (0x4a5979); and EVERYTHING ELSE is made a
// breakable (0x4a598b).
//
// `0x4a6d20` walks the name table and returns the FIRST index whose string
// matches, which is why CRATE4 is not in here: it appears twice, at 22 among the
// PICKUPS and again at 42, and the pickup wins. The table itself is grouped by
// `START_OF_`/`END_OF_` markers — BUILDINGS, BUNKERS, GUN_BARRELS, PICKUPS,
// SCENERY, ANIMALS, AMMO, VEHICLES, PIGS — and SCENERY is the range above.
//
// The health is `[0x4d6d18 + (kind - 0x1c) * 4]`, in the engine's 128ths of a
// point like everything else (`objects/notes.md`), and it is what the constructor
// puts in both `[+0x4c]` and `[+0xa8]` — the current and the maximum. Nine
// distinct values over 349 names; they are written out below by value, since the
// grouping is the only structure the table has.
//
// **BUILDINGS are a different class and are not here.** Indices 1..6 — BIG_GUN,
// M_TENT1, M_TENT2, PILLBOX, SHELTER, TENT_S — go to the class at 0x4bc5d0 (body
// type 0x1359), which has its own OnHit (0x4406b0), its own health row, and its
// own way of going: lib/game/wreck.ts.
//
// Pure data. No formats, no state.

/** 1 point — DUMMIES: one point, so the weakest thing that swings flattens one */
const HEALTH_1: string[] = [
  'TARGET', 'TARGET2', 'TARGET3', 'TARGET4', 'TARGET5', 'T_SUP', 'T_SUP2', 'T_SUP3', 'DUMMY',
]

/** 10 points — the flimsy: a dugout, a prop, a spent canopy */
const HEALTH_10: string[] = [
  'DUGOUT', 'DUGOUT_S', 'PROP', 'WE_CHUT2',
]

/** 20 points. */
const HEALTH_20: string[] = [
  'BIGLOONY',
]

/** 40 points. */
const HEALTH_40: string[] = [
  'CHECKB',
]

/** 50 points — bridges and steps, the low greenery, and every HEDGE-height tree */
const HEALTH_50: string[] = [
  'BRIDG_C2', 'BRIDGE_C', 'BRIDGE_S', 'BRID2_C', 'BRID2_C1', 'BRID2_C2', 'BRID2C3', 'BRID2_S',
  'BRID2_S2', 'D_BRID', 'TBLOK', 'TBLOK2', 'TBLOK3', 'BUSH1', 'BUSH2', 'BUSH3', 'STUMP1',
  'STUMP2', 'BUSH1H', 'BUSH2H', 'BUSH3H', 'TREEBH', 'TREEBH1', 'TREEGH', 'TREEGH1', 'TREEGH2',
  'TREEPH', 'TREEPH1', 'TREEPH2', 'TREEPAH', 'TREEPAH1', 'TREEPAH2', 'TREEWH', 'TREEWH1',
  'FLOWERS', 'FLOWERS2', 'FLOWERS3', 'GRASS', 'GRASS1', 'GRASS2',
]

/** 60 points — the seven BUILDING SETS — floors, roofs, walls, stairs — and the graves */
const HEALTH_60: string[] = [
  'CHECKP', 'GRAV2', 'GRAVE', 'LU_B_SU', 'MAST', 'S1F01PPP', 'S1F02PPP', 'S1F03PPP', 'S1F04PPP',
  'S1F05PPP', 'S1F06PPP', 'S1R01PP2', 'S1R01PPP', 'S1R02PPP', 'S1R03PPP', 'S1R04PPP',
  'S1R05PPP', 'S1R06PPP', 'S1S_ST01', 'S1S_SU02', 'S1S_SU03', 'S1S_SU04', 'S1W01PPP',
  'S1W02PPP', 'S1W03PPP', 'S1W03_D_', 'S1W03_W_', 'S1W04PP2', 'S1W04PPP', 'S1W04_D2',
  'S1W04_D_', 'S1W04_W2', 'S1W04_W_', 'S1W05PPP', 'S1W05_W_', 'S1W06DW_', 'S1W06PPP',
  'S1W06_W_', 'S1W07PPP', 'S1W07PWW', 'STF01PPP', 'STF02PPP', 'STF03PPP', 'STF04PPP',
  'STF05PPP', 'STF06PPP', 'STR01PP2', 'STR01PPP', 'STR02PPP', 'STR03PPP', 'STR04PPP',
  'STR05PPP', 'STR06PPP', 'STS_ST01', 'STS_SU02', 'STS_SU03', 'STW01PPP', 'STW02PPP',
  'STW03PPP', 'STW03_D_', 'STW03_W_', 'STW04PP2', 'STW04PPP', 'STW04_D2', 'STW04_D_',
  'STW04_W2', 'STW04_W_', 'STW05PPP', 'STW05_W_', 'STW06DW_', 'STW06PPP', 'STW06_W_',
  'STW07PPP', 'STW07PWW', 'BRF01PPP', 'BRF02PPP', 'BRF03PPP', 'BRF04PPP', 'BRF05PPP',
  'BRF06PPP', 'BRR01PP2', 'BRR01PPP', 'BRR02PPP', 'BRR03PPP', 'BRR04PPP', 'BRR05PPP',
  'BRR06PPP', 'BRS_ST01', 'BRS_SU02', 'BRS_SU03', 'BRW01PPP', 'BRW02PPP', 'BRW03PPP',
  'BRW03_D_', 'BRW03_W_', 'BRW04PP2', 'BRW04PPP', 'BRW04_D2', 'BRW04_D_', 'BRW04_W2',
  'BRW04_W_', 'BRW05PPP', 'BRW05_W_', 'BRW06DW_', 'BRW06PPP', 'BRW06_W_', 'BRW07PPP',
  'BRW07PWW', 'M1F01PPP', 'M1F02PPP', 'M1F03PPP', 'M1F04PPP', 'M1F05PPP', 'M1F06PPP',
  'M1R01PP2', 'M1R01PPP', 'M1R02PPP', 'M1R03PPP', 'M1R04PPP', 'M1R05PPP', 'M1R06PPP',
  'M1S_ST01', 'M1S_SU02', 'M1S_SU03', 'M1S_WD01', 'M1S_WPP', 'M1W01PPP', 'M1W02PPP', 'M1W03PPP',
  'M1W03_D_', 'M1W03_W_', 'M1W04PP2', 'M1W04PPP', 'M1W04_D2', 'M1W04_D_', 'M1W04_W2',
  'M1W04_W_', 'M1W05PPP', 'M1W05_W_', 'M1W06DW_', 'M1W06PPP', 'M1W06_W_', 'M1W07PPP',
  'M1W07PWW', 'SNF01PPP', 'SNF02PPP', 'SNF03PPP', 'SNF04PPP', 'SNF05PPP', 'SNF06PPP',
  'SNR01PP2', 'SNR01PPP', 'SNR02PPP', 'SNR03PPP', 'SNR04PPP', 'SNR05PPP', 'SNR06PPP',
  'SNS_ST01', 'SNS_SU02', 'SNS_SU03', 'SNW01PPP', 'SNW02PPP', 'SNW03PPP', 'SNW03_D_',
  'SNW03_W_', 'SNW04PP2', 'SNW04PPP', 'SNW04_D2', 'SNW04_D_', 'SNW04_W2', 'SNW04_W_',
  'SNW05PPP', 'SNW05_W_', 'SNW06DW_', 'SNW06PPP', 'SNW06_W_', 'SNW07PPP', 'SNW07PWW',
  'CAF01PPP', 'CAF02PPP', 'CAF03PPP', 'CAF04PPP', 'CAF05PPP', 'CAF06PPP', 'CAR01PP2',
  'CAR01PPP', 'CAR02PPP', 'CAR03PPP', 'CAR04PPP', 'CAR05PPP', 'CAR06PPP', 'CAS_ST01',
  'CAS_SU02', 'CAS_SU03', 'CAS_WD', 'CAW01PPP', 'CAW02PPP', 'CAW03PPP', 'CAW03_D_', 'CAW03_W_',
  'CAW04PP2', 'CAW04PPP', 'CAW04_D2', 'CAW04_D_', 'CAW04_W2', 'CAW04_W_', 'CAW05PPP',
  'CAW05_W_', 'CAW06DW_', 'CAW06PPP', 'CAW06_W_', 'CAW07PPP', 'CAW07PWW', 'W1F01PPP',
  'W1F02PPP', 'W1F03PPP', 'W1F04PPP', 'W1F05PPP', 'W1F06PPP', 'W1R01PP2', 'W1R01PPP',
  'W1R02PPP', 'W1R03PPP', 'W1R04PPP', 'W1R05PPP', 'W1R06PPP', 'W1S_ST01', 'W1S_SU02',
  'W1S_SU03', 'W1W01PPP', 'W1W02PPP', 'W1W03PPP', 'W1W03_D_', 'W1W03_W_', 'W1W04PP2',
  'W1W04PPP', 'W1W04_D2', 'W1W04_D_', 'W1W04_W2', 'W1W04_W_', 'W1W05PPP', 'W1W05_W_',
  'W1W06DW_', 'W1W06PPP', 'W1W06_W_', 'W1W07PPP', 'W1W07PWW',
]

/** 80 points — full-grown trees */
const HEALTH_80: string[] = [
  'TREEB', 'TREEG', 'TREEP', 'TREEPA', 'TREEW', 'CACTUS', 'CACT2',
]

/** 100 points — the built world: walls, gates, fences, chimneys, machinery */
const HEALTH_100: string[] = [
  'MONO', 'SIGN', 'WALL', 'IRONGATE', 'BOG', 'FENCE', 'GATE', 'GATES', 'LAMP', 'MACHI', 'MOONS',
  'RELAX', 'RELAX1', 'SNOWB', 'SNOWH', 'TV', 'BARREL', 'PILLER', 'BARBWIRE', 'BARBWIR2',
  'BUTTFLY1', 'WINDM', 'WIN_SH', 'WIN_SV', 'CHIM', 'WIND2', 'WIND2H', 'WIND2V', 'SWILL1',
  'SWILLARM', 'SWILL2', 'SW2ARM', 'PIST', 'WATSTA', 'WATWHE', 'CHIM2', 'RADAR', 'RADAR1',
]

/** 150 points. */
const HEALTH_150: string[] = [
  'TUN',
]

/** 200 points. */
const HEALTH_200: string[] = [
  'BOOTS',
]
/** Name → health in points, built once. */
const HEALTH = new Map<string, number>()
for (const [points, names] of [
  [1, HEALTH_1],
  [10, HEALTH_10],
  [20, HEALTH_20],
  [40, HEALTH_40],
  [50, HEALTH_50],
  [60, HEALTH_60],
  [80, HEALTH_80],
  [100, HEALTH_100],
  [150, HEALTH_150],
  [200, HEALTH_200],
] as const) {
  for (const name of names) HEALTH.set(name, points)
}

/**
 * How much this model takes to break, in points — or null for something the
 * loader does not make breakable at all.
 *
 * By MODEL NAME, which is how a record is paired with its geometry anyway, and
 * upper-cased because a map's records are not consistent about it.
 */
export const breakableHealth = (name: string): number | null =>
  HEALTH.get(name.toUpperCase()) ?? null

/** How many models the table names — what a spec counts to know the whole of it
 * was transcribed. */
export const BREAKABLE_COUNT = HEALTH.size

/**
 * The breakables whose `[obj+0xB2]` the constructor writes 0, and which so
 * never get the heal-back (lib/game/pieceDamage.ts): the kinds 0x1F, 0x33..0x41
 * but 0x36, 0x39, 0x3B and 0x3E, and 0x4C..0x6B (0x48D260..0x48D2B9; the kind
 * is the name's first index less 0x1C). 44 names; every other breakable gets
 * 1 (0x48D2B0). `objects/breakable-wake.md` § The heal-back, and
 * `objects/breakable-wake.py --heal-back`, which decodes them from the exe.
 */
const NO_HEAL_BACK = new Set([
  // 0x1F, the outhouse
  'BOG',
  // 0x33..0x41, the machine parts
  'WIN_SH', 'WIN_SV', 'CHIM', 'WIND2H', 'WIND2V', 'SWILLARM', 'SW2ARM', 'PIST', 'WATWHE',
  'CHIM2', 'RADAR',
  // 0x4C..0x6B, the greenery
  'BUSH1', 'BUSH2', 'BUSH3', 'STUMP1', 'STUMP2', 'TREEB', 'TREEG', 'TREEP', 'TREEPA', 'TREEW',
  'CACTUS', 'CACT2', 'BUSH1H', 'BUSH2H', 'BUSH3H', 'TREEBH', 'TREEBH1', 'TREEGH', 'TREEGH1',
  'TREEGH2', 'TREEPH', 'TREEPH1', 'TREEPH2', 'TREEPAH', 'TREEPAH1', 'TREEPAH2', 'TREEWH',
  'TREEWH1', 'FLOWERS', 'FLOWERS2', 'FLOWERS3', 'GRASS',
])

/** Whether a breakable of this model gets the heal-back — its `[obj+0xB2]`. */
export const healsBack = (name: string): boolean => !NO_HEAL_BACK.has(name.toUpperCase())

/**
 * Whether this model is a piece of a BUILDING — one of the seven building
 * sets' floors (F), roofs (R), walls (W) or stairs (S). The sets share a
 * two-letter prefix and the piece letter follows it, and the pattern is
 * exact over the whole table: STUMP1, SNOWB, CACTUS and BRIDGE_S all fail
 * the piece letter. What it is FOR: play ruled the floating damage number
 * prints only over pigs, buildings and enterable vehicles — not over every
 * bush and fir the blast catches ("дамаг земли показывает урон — надо
 * показывать урон только по свинам и строениям"). `[play]`
 *
 * They are the kinds 0x6E to 0x15F, all 242 of them and no other, by the name table
 * 0x4D9680: the ones a nudge that wakes them throws as well (0x48E534..0x48E548,
 * lib/game/wokenPieces.ts). `[exe]`
 */
export const isStructure = (name: string): boolean =>
  /^(S1|ST|BR|M1|SN|CA|W1)[FRWS]/.test(name.toUpperCase())

/**
 * Whether this model is a piece of a BRIDGE, the kinds 2 to 11: what goes with it is
 * what is beside it, not only over it (0x4A9883..0x4A98A6, lib/game/nudge.ts;
 * `objects/breakable-wake.md`). `[exe]`
 */
const BRIDGES = new Set([
  'BRIDG_C2', 'BRIDGE_C', 'BRIDGE_S', 'BRID2_C', 'BRID2_C1', 'BRID2_C2', 'BRID2C3', 'BRID2_S', 'BRID2_S2', 'D_BRID',
])
export const isBridge = (name: string): boolean => BRIDGES.has(name.toUpperCase())

/** The spent canopy, kind 0x1D: no nudge finds it (0x4A9D95, `effects/chimney-smoke.md`). `[exe]` */
export const CANOPY_MODEL = 'WE_CHUT2'

/**
 * The breakables whose own TakeDamage prints the number of a hit: the kinds
 * 0x43..0x4B, by the name table TARGET to TARGET5, the stands T_SUP to T_SUP3
 * and DUMMY (0x48D9C2..0x48D9D4; `damage/dummy.md`, a target shows the hit and
 * a wall does not). `[exe]`
 */
const PRINTS_HIT = new Set([
  'TARGET', 'TARGET2', 'TARGET3', 'TARGET4', 'TARGET5', 'T_SUP', 'T_SUP2', 'T_SUP3', 'DUMMY',
])

/** Whether the breakable's own TakeDamage prints a number for this model. */
export const printsHit = (name: string): boolean => PRINTS_HIT.has(name.toUpperCase())

/**
 * The breakables a BLADE can strike: the kinds 0x43, 0x44 and 0x45 and 0x4B,
 * by the name table TARGET, TARGET2, TARGET3 and DUMMY — the only kinds the
 * melee's pass over the scenery answers (0x4762FB..0x476313;
 * `damage/dummy.md` § What reaches it, `weapons/melee.md` § The training dummy
 * gets the same test). Every other piece of scenery — a tree, a wall, a
 * dead pig's boots — a blade passes through. `[exe]`
 */
const BLADE_KINDS = new Set(['TARGET', 'TARGET2', 'TARGET3', 'DUMMY'])

/** Whether the melee's scenery pass answers this model at all. */
export const bladeStrikes = (name: string): boolean => BLADE_KINDS.has(name.toUpperCase())

/**
 * …and whether it is MADE OF METAL — a gun, a machine, a drum, a gate.
 *
 * `I_METAL` had been written up as "a blast inside a bunker", which made it
 * unplayable: nothing can ask whether a burst went off indoors. **Play read
 * the sample the other way, 2026-08-24 — "взрыв по танку, пушке и прочему"
 * — and that is a question the engine can answer**, because what a blast
 * hits is a named model. `[play]` for the reading, and the list is a name
 * pick like the rest of the bank: correct it by ear.
 *
 * The BIG GUN and the PILLBOX are not here: they are the BUILDING class
 * (0x4bc5d0, its own OnHit), which rings on the exe's own word rather than
 * by name (lib/game/wreck.ts, `ringsMetal`). The TANK is a vehicle, and
 * nothing in the remake breaks one yet.
 */
// Every name here must also be in the health table above — a metal name
// that nothing builds a target for is a sound that can never play, which
// `unit/breakable.spec.ts` checks so nobody has to remember. (`DRUM` was in
// this list for a minute and is not breakable at all.)
const METAL = new Set([
  'BARREL', 'IRONGATE', 'GATE', 'GATES', 'MACHI', 'PIST', 'RADAR', 'RADAR1',
  'TV', 'WATSTA', 'WATWHE', 'WINDM', 'MONO', 'LAMP', 'CHECKB', 'CHECKP', 'MAST',
  'BARBWIRE', 'BARBWIR2', 'SWILLARM', 'SW2ARM', 'TUN'
])

/** Whether a blast on this model rings — `I_METAL` (audio/battle.ts). */
export const isMetal = (name: string): boolean => METAL.has(name.toUpperCase())

/**
 * Whether this model is the OUTHOUSE, `BOG` — name-table index 0x3B, which the
 * breakable keeps as `[+0x84]` = 0x1F. Its break handler 0x48D750 switches on
 * that byte (0x48D842), and the 0x1F arm alone makes a noise of its own: a
 * bang and a pig's squeal (`anim/moment-sounds.md` § A thing breaking;
 * audio/battle.ts). Three of them in the shipped maps, all on SUPLINE.
 */
export const isBog = (name: string): boolean => name.toUpperCase() === 'BOG'
