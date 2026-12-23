/** A length as an effect holds it, a signed 16-bit word: past ±32768 it comes round from the
 * other side, a particle's place (0x48A753..0x48A774), a cloud record's
 * (0x48A807..0x48A818) and a ring's radius (0x48A878..0x48A882) alike. Only what a stage
 * builds in its own parent's slot goes so far (lib/game/rowMinusOne.ts). The fraction the
 * remake keeps is left on it. */
export const wrapped = (v: number): number =>
  v >= -0x8000 && v < 0x8000 ? v : ((((v + 0x8000) % 0x10000) + 0x10000) % 0x10000) - 0x8000
