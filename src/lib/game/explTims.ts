// `Language/Tims/EXPLTIMS.MAD`: the images the effects, the shadows and the
// marks on the ground wear, and which of them an effect particle draws.
//
// The nine a hoofprint picks from are lib/game/hoofprint.ts's, a scorch's is
// lib/game/scorch.ts's and the shadow's is lib/game/shadow.ts's.
//
// `[exe]` A particle's setter names an entry of the archive (its a0,
// `[p+0x16]`), and the draw adds it to the archive's base (0x489D36..0x489D58;
// `effects/particle-setter.md`, `library/notes.md`). An image is asked for by
// its NAME here, because the reader drops an entry it cannot parse and a count
// would then slide. Names are as `loadTims` gives them, lower-cased.

export const EXPLTIMS_ARCHIVE = 'Language/Tims/EXPLTIMS.MAD'

/** Entry 0: the flame. `[measured]` 64×64, dark red through orange to near white
 * on a transparent field (`effects/puff-textures.py`). */
export const PTP0 = 'ptp0'

/** Entry 1: the grey puff. `[measured]` 64×64, a neutral grey of 7..21 of 31 on
 * a transparent field (`effects/puff-textures.py`). */
export const PTP1 = 'ptp1'

/** Entry 3: the heart a heal's number lets rise. `[measured]` 32×32, neutral grey. */
export const HEART = 'heart'

/** Entries 4..13: the digits of a damage number, 0 to 9 (0x489F5E). `[measured]` 32×32,
 * neutral grey, so a number is in its particle's colour alone. */
export const NUMBER_DIGITS: readonly string[] = Array.from({ length: 10 }, (_, digit) => `num${digit}`)
