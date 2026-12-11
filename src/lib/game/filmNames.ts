// THE FILMS BY NAME — every `.bik` the exe opens, by the name it opens it
// by: `language\streams\<name>.bik` (`pigmap/films.md` § The player,
// 0x43EE5B..0x43EEAF). The install spells them `FMV 03.bik` and the like;
// the main process matches the name case-insensitively (`main/assets.ts`).

/** A film, by the name the exe opens. */
export enum Film {
  // The cold start's (`pigmap/films.md` § 1; strings 0x4D2100, 0x4D20E4,
  // 0x4D20C8, 0x4D20AC).
  InfoLogo = 'infologo',
  Sheff = 'sheff',
  Fmv01 = 'fmv 01',
  Fmv02 = 'fmv 02',
  // The table 0x4D18D0's, after a won mission (§ 2).
  Fmv03 = 'fmv 03',
  Fmv04 = 'fmv 04',
  Fmv05 = 'fmv 05',
  Fmv06 = 'fmv 06',
  Fmv07 = 'fmv 07',
  Fmv08 = 'fmv 08',
  Fmv09 = 'fmv 09'
}
