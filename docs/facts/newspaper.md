# The newspaper

- `[exe]` **The photo and the story go by the pigs LOST.** The count is the
  five front slots that do not hold a 2 after `Team::EndOfMission` (0x450B00,
  0x450B0A): the pigs gone for good, and the marks an EDIT SQUAD left
  ([debrief.md](debrief.md)). The table is 0x45CB68, the story turned by the
  position the win stepped to (`pigmap/notes.md` § The variant):

  | lost | photo | story, by the new position mod 4 |
  | - | - | - |
  | 0, two points or more this mission | `pic01` | `text1..4` |
  | 0, one point or none | `pic02` | `text5..8` |
  | 1, 2 | `pic03` | `text9..12` |
  | 3 | `pic04` | `text13..16` |
  | 4, 5 | `pic05` | `text16..19` |

  The last two fallen get up again, so a win with no marks loses three at the
  most, and with two down nobody. The last row starts at 16, the exe's slip
  ([exe-fixes.md](exe-fixes.md)). `paperAfterWin` and `paperFor` in
  `lib/game/newspaper.ts`; `unit/newspaper.spec.ts` R1.
- `[exe]` **The points are the award's low byte, read with no sign**
  (0x484F12, 0x45C724..0x45C72B): an award below nought is `pic01`. The
  campaign going round clears it before the paper (0x450A56, 0x450A9B), so
  FINAL won into the next lap with nobody lost is `pic02`.
- `[exe]` **Six maps have a story of their own, on every win that counts under
  five** (0x45C808, 0x45CB94), one with nobody lost included: RUMBLE (map 2)
  `text21`, GUNS (7) `text22`, BAY (16) `text23`, EMPLACE (19) `text24`, FOOT
  (23) `text25`, FINAL (24) `text26`. The photo stays the count's. Only a win
  whose five front pigs all still carry an EDIT SQUAD's mark goes without.
  `unit/newspaper.spec.ts` R2; on the canvas, `e2e/002/first-award.spec.ts`
  and `e2e/002/campaign-lap.spec.ts`.
- `[exe]` **The page is the art as it ships, and nothing tints it.** A
  campaign win prints the OWN nation's front page, picked by its skin
  (0x45C852..0x45C871 through `Team::SkinOf`, table 0x4CFA78), blitted
  opaque; then the STORY block at (23, 144) and the PHOTO at (309, 111), both
  blitted with a source colour key (0x45CAA6, 0x45CACD, 0x45CAF3). No nation
  colour reaches the page. `pigmap/notes.md` § The NEWSPAPER;
  `ui/newspaper.ts`.
- `[exe]` **Each block keys out its own top-left texel's colour.** The story
  and the photo are loaded keyed (0x44D9C0 with 1, 0x45C8E3 and 0x45C902),
  which sets the key through 0x44B170 with the colour −1; 0x44B070, handed
  −1, reads the loaded surface's first pixel back as the key. The front page
  is loaded with 0 and drawn without the key. `punchCorner` in
  `lib/formats/alpha.ts`.
- `[measured]` **The blocks ship on a red field**: 252,3,15 behind the
  stories `text1..25`, 255,0,0 behind `text26` and the photos `pic01..05` —
  always the top-left texel, and on all 31 the texels that match it at 5 or 6
  bits a channel are exactly the ones that match at 8, so the exact test is
  the exe's whatever the surface's depth. Play saw that field when the
  blocks were punched on magenta instead: "газеты кстати както странно
  красятся - у меня красныйм хотя я за синим" — the red was the key, not a
  nation. `e2e/001/newspaper.spec.ts` holds a blue player's page to the
  exe's composition, pixel for pixel.
