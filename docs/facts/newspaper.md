# The newspaper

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
