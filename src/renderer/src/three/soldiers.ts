// Which model in `Chars/british.mad` dresses which pig class.
//
// The archive holds nine families — ace, gru, hvy, leg, med, sap, sab, sni,
// spy — and the map's spawn markers say which class each one is for, since
// a marker carries BOTH its family (its name) and its class (its type):
// GR_ME is class 0, HV_ME 1/2/3, CO_ME 4, SA_ME 5, SN_ME 8, SP_ME 9,
// SB_ME 10, ME_ME 11/12/13, LE_ME 14, AC_ME 16.
//
// Read that table and the family names do NOT line up with the class names
// at those indices — `sni` art dresses class 8, which `gtext` calls Scout,
// and `spy` art dresses Sniper. The families are named for the promotion
// TIER, not for one rank in it. The markers are the evidence, so the
// markers win; nothing here is inferred from a name.
//
// Two gaps, both honest: CO_ME's class 4 has no family of its own in the
// archive, and six classes never appear on any shipped marker. Both fall
// back to the grunt.
//
// **Every family ships three models, and a pig wears all three**: `pcXXX_hi`
// (627..668 vertices), `pcXXX_me` (457..496) and the short `XX_hi` (168..201), a
// triple in that order in the archive, which is how the library takes them and
// picks among them by distance (`[exe]` `frontend/detail-level.md`, dll
// 0x10011F8A..0x10011FCA; lib/game/detailLevel.ts, three/battle/bodies.ts).
//
// The finest is rigged apart from the other two, and that shows: `pcXXX_hi`
// hangs 30..35 vertices off bone 0, the ROOT, and bone 1 stops short of the hip,
// so the pelvis is welded to a bone the shipped clips barely move; the other two
// put 6..8 vertices on the root, the tail, and carry the hip band on bone 1, the
// torso. So a pig running right in front of the camera at High Detail does not
// swing its behind and the same pig farther off does: the original's own.
//
// `_me` is what a class is NAMED by here and what its body is measured on
// (lib/game/body.ts), so that nothing in the rules hangs on the Detail Level.

import { BodyModel } from '../../../lib/game/detailLevel'

/** Each family by its middle model, with the third of its triple in
 * `british.mad`, the coarsest, whose short name is its own. */
const COARSEST = {
  pcace_me: 'ac_hi',
  pcgru_me: 'gr_hi',
  pchvy_me: 'hv_hi',
  pcleg_me: 'le_hi',
  pcmed_me: 'me_hi',
  pcsap_me: 'sa_hi',
  pcsab_me: 'sb_hi',
  pcsni_me: 'sn_hi',
  pcspy_me: 'sp_hi'
} as const

/** What a class is dressed in: its family, by the middle model's name. */
export type Dress = keyof typeof COARSEST

/** The default dress — and the fallback for a class off the table's end. */
export const GRUNT_ART = 'pcgru_me' satisfies Dress

/**
 * The exe's own dressing, whole: `ClassToModel` (0x4C2E50) is sixteen words —
 * `1 2 2 2 6 5 5 5 7 7 8 4 4 4 3 3` — and the kind indexes the archive's nine
 * families in file order: 0 pcace, 1 pcgru, 2 pchvy, 3 pcleg, 4 pcmed,
 * 5 pcsap, 6 pcsab, 7 pcsni, 8 pcspy (`frontend/notes.md`, read 2026-08-26).
 * This table used to be guessed off the marker suffixes and had five classes
 * wrong — the SNIPER and the SPY swapped models, the COMMANDO, ENGINEER and
 * SABOTEUR falling through to the grunt. Class 16 sits past the exe table's
 * end; pcace is unreachable through it, and the AC_ME marker is what names it.
 */
const BY_CLASS: Record<number, Dress> = {
  0: GRUNT_ART, // GR_ME
  1: 'pchvy_me', // HV_ME — the heavy family, and the one that wears a hat
  2: 'pchvy_me',
  3: 'pchvy_me',
  4: 'pcsab_me', // COMMANDO — kind 6
  5: 'pcsap_me', // SA_ME
  6: 'pcsap_me', // ENGINEER — kind 5, the sapper's own dress
  7: 'pcsap_me', // SABOTEUR — kind 5
  8: 'pcsni_me', // SN_ME
  9: 'pcsni_me', // SNIPER — kind 7, the scout's dress, NOT the spy's
  10: 'pcspy_me', // SP_ME — kind 8
  11: 'pcmed_me', // ME_ME
  12: 'pcmed_me',
  13: 'pcmed_me',
  14: 'pcleg_me', // LE_ME
  15: 'pcleg_me', // kind 3, the hero's own dress
  16: 'pcace_me' // AC_ME
}

/** The three models of the family `base` is the middle one of. */
export const bodyNames = (base: Dress): Readonly<Record<BodyModel, string>> => ({
  [BodyModel.Finest]: base.replace(/_me$/, '_hi'),
  [BodyModel.Middle]: base,
  [BodyModel.Coarsest]: COARSEST[base]
})

/** The archive base name that dresses `pigClass`. */
export const classArt = (pigClass: number): Dress => BY_CLASS[pigClass] ?? GRUNT_ART

/** Every base name a set of classes needs, each once. */
export const artFor = (classes: number[]): Dress[] => [...new Set(classes.map(classArt))]
