// A pig's RANK — which is its class byte, and nothing else.
//
// The original keeps one number per pig at `team + 64*slot + 0x71` and reads
// everything off it: the name (`fetext` 467 + class), the badge its career
// wears, the stripes its step in that career wears, and where it can be
// promoted to. All four tables are the exe's and are named below;
// `army/notes.md` in the disasm repo carries the derivation.

/** Where the fifteen rank names start in `fetext` — 467 GRUNT … 481 HERO. */
export const RANK_TEXT = 467
export const RANKS = 15

/** `fetext` 466, the `PROMOTE - ` a rank is printed after. */
export const PROMOTE_TEXT = 466

/**
 * The six CAREERS, in the order the badge table counts them (0x4D29C0's first
 * byte). A career is what a pig can DO; the four in the middle are the ones
 * the CAREER PATH screen offers.
 */
export const CAREERS = ['heavy', 'espionage', 'engineer', 'medic', 'commando', 'hero'] as const
export type Career = (typeof CAREERS)[number]

/**
 * Class → its career and its step in it, out of the table at **0x4D29C0**:
 * three bytes a class, the first the career and the second the step, 0..2.
 * Seventeen rows, 0..16: the two past HERO share its career and its step 0.
 * Their third byte is 1 and 2 (every other row's is 0) and nothing reads it —
 * the readers take bytes 0 and 1 only (0x41D599/0x41D66C, 0x42E370/0x42E3A0).
 *
 * The multiplayer screen has a table of its own at 0x4D29F8; it differs only
 * in flattening the steps, so it is not carried here.
 */
const TABLE: readonly (readonly [number, number])[] = [
  [0, 0], // 0  GRUNT
  [0, 0], // 1  GUNNER
  [0, 1], // 2  BOMBARDIER
  [0, 2], // 3  PYROTECH
  [4, 0], // 4  COMMANDO
  [2, 0], // 5  SAPPER
  [2, 1], // 6  ENGINEER
  [2, 2], // 7  SABOTEUR
  [1, 0], // 8  SCOUT
  [1, 1], // 9  SNIPER
  [1, 2], // 10 SPY
  [3, 0], // 11 ORDERLY
  [3, 1], // 12 MEDIC
  [3, 2], // 13 SURGEON
  [5, 0], // 14 HERO
  [5, 0], // 15
  [5, 0] //  16
]

/**
 * What a class past row 16 reads. The readers index the table at class·3 with
 * no bound (0x41D592, 0x42E36B), so rows 17..23 land on the padding at
 * 0x4D29F3 and the head of 0x4D29F8 — and every one of them reads career 0,
 * step 0.
 */
const PAST_THE_END = [0, 0] as const

function rowOf(rank: number): readonly [number, number] {
  return rank < TABLE.length ? TABLE[rank] : PAST_THE_END
}

/** Which career a class belongs to. */
export function careerOf(rank: number): Career {
  return CAREERS[rowOf(rank)[0]]
}

/** Which step of that career it is: 0 wears no stripes, 1 and 2 wear one each. */
export function stepOf(rank: number): number {
  return rowOf(rank)[1]
}

/**
 * The debrief's badge pictures, numbered as the page loads them into its
 * picture array (`debrief/notes.md` § The art): the six career badges, then
 * the two pips.
 */
export enum DebriefPicture {
  Heavy = 0,
  Sniper = 1,
  Engineer = 2,
  Medic = 3,
  Commando = 4,
  Legend = 5,
  Pip1 = 6,
  Pip2 = 7
}

/** A row of the debrief's table: the picture, and the second picture or pip;
 * null where the exe has −1, nothing drawn. */
type DebriefRow = readonly [DebriefPicture | null, DebriefPicture | null]

const P = DebriefPicture

/**
 * What the DEBRIEF pins on a class: the page has a table of its own at
 * **0x4D35C8** (`debrief/notes.md` in the disasm repo), seventeen rows of two
 * dwords — the picture, then a second picture or a pip, −1 for none — and
 * does not read 0x4D29C0 (0x484A45, 0x484A55).
 *
 * Rows 0..15 pin what `careerOf`/`stepOf` say; row 16 is the legend TWICE
 * (0x4D3648: 5, 5), so class 16 wears two medals here and one everywhere else.
 */
const DEBRIEF_TABLE: readonly DebriefRow[] = [
  [null, null], //          0  GRUNT — bare
  [P.Heavy, null], //       1  GUNNER
  [P.Heavy, P.Pip1], //     2  BOMBARDIER
  [P.Heavy, P.Pip2], //     3  PYROTECH
  [P.Commando, null], //    4  COMMANDO
  [P.Engineer, null], //    5  SAPPER
  [P.Engineer, P.Pip1], //  6  ENGINEER
  [P.Engineer, P.Pip2], //  7  SABOTEUR
  [P.Sniper, null], //      8  SCOUT
  [P.Sniper, P.Pip1], //    9  SNIPER
  [P.Sniper, P.Pip2], //    10 SPY
  [P.Medic, null], //       11 ORDERLY
  [P.Medic, P.Pip1], //     12 MEDIC
  [P.Medic, P.Pip2], //     13 SURGEON
  [P.Legend, null], //      14 HERO
  [P.Legend, null], //      15
  [P.Legend, P.Legend] //   16
]

/**
 * The debrief's pictures for a class: none, one, or two — the second drawn
 * beside the first, straddling the same centre (0x484AAA..0x484B38). A class
 * outside 0..16 reads row 0, the GRUNT's nothing: the page takes the class
 * through 0x450810, which answers 0 for anything below 0 or past 16
 * (0x450817..0x450820).
 */
export function debriefBadgeOf(rank: number): readonly DebriefPicture[] {
  const row = rank >= 0 && rank < DEBRIEF_TABLE.length ? DEBRIEF_TABLE[rank] : DEBRIEF_TABLE[0]
  const [first, second] = row
  if (first === null) return []
  return second === null ? [first] : [first, second]
}

/**
 * Class → its TIER, the rung of the career ladder: a GRUNT 0, the three rungs
 * of each career 1, 2 and 3, COMMANDO 4, the three heroes 5, 6 and 7. The
 * byte table at **0x4C2F10**, which the computer's aim error reads for the
 * shooting pig (0x446E31; `ai/aim-error.md` § The rank tiers). The three
 * bytes after row 16 are zero, and nothing past them is a tier.
 */
const TIERS = [0, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 1, 2, 3, 5, 6, 7, 0, 0, 0] as const

/** A class's tier, 0..7. */
export function tierOf(rank: number): number {
  const tier = TIERS[rank]
  if (tier === undefined) throw new RangeError(`class ${rank} has no tier`)
  return tier
}

/** Where a rank's name is in `fetext`. */
export const rankText = (rank: number): number => RANK_TEXT + rank

export interface Promotion {
  /** The class the pig becomes. */
  to: number
  /** What it costs in promotion points. */
  cost: number
}

/**
 * Every way out of a class, out of the pair table at **0x4D2980** with the
 * per-class count at 0x4D29A8.
 *
 * A GRUNT has four — one per career, all costing one — which is why choosing
 * is a screen of its own (CAREER PATH, record 25, whose four items are these
 * four in this order). Every other class has exactly one, and a HERO has none.
 *
 * The shape play named before any of it was read: **all four careers converge
 * on COMMANDO, and COMMANDO becomes a HERO.** Twenty points from a GRUNT,
 * whichever way round.
 */
const TREE: readonly (readonly Promotion[])[] = [
  [{ to: 1, cost: 1 }, { to: 5, cost: 1 }, { to: 8, cost: 1 }, { to: 11, cost: 1 }], // GRUNT
  [{ to: 2, cost: 2 }], // GUNNER
  [{ to: 3, cost: 3 }], // BOMBARDIER
  [{ to: 4, cost: 6 }], // PYROTECH
  [{ to: 14, cost: 8 }], // COMMANDO
  [{ to: 6, cost: 2 }], // SAPPER
  [{ to: 7, cost: 3 }], // ENGINEER
  [{ to: 4, cost: 6 }], // SABOTEUR
  [{ to: 9, cost: 2 }], // SCOUT
  [{ to: 10, cost: 3 }], // SNIPER
  [{ to: 4, cost: 6 }], // SPY
  [{ to: 12, cost: 2 }], // ORDERLY
  [{ to: 13, cost: 3 }], // MEDIC
  [{ to: 4, cost: 6 }], // SURGEON
  [] // HERO — 0x4D29A8[14] is 0, and there is nowhere above it
]

/** Where a class can go, cheapest listing first. Empty for a HERO. */
export function promotionsFrom(rank: number): readonly Promotion[] {
  return TREE[rank] ?? []
}

/** What a promotion costs, or null when the class has no such way out. */
export function costOf(rank: number, to: number): number | null {
  return promotionsFrom(rank).find((step) => step.to === to)?.cost ?? null
}

/** What it costs to take a GRUNT all the way to a HERO down any one career —
 * 1 + 2 + 3 + 6 + 8. The four are equal by construction. */
export const HERO_COST = 20
