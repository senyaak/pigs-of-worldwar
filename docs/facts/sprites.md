# Sprites

- `[exe]` **A sprite TIM is drawn WHOLE, its ALIGNMENT PADDING included.** A
  TIM's width is stored in 16-bit units, and four of the world map's
  territory masks (`hog2`, `sau3`, `sau4`, `trot2`) plus all ten clock digits
  (`timer0..9`, 24 wide) ship with a full opaque-grey filler column the
  artist never painted. The PC exe draws it: the composer hands the 2D record
  a −1 size sentinel (0x483B83, 0x483B9C, again at 0x482D86) and the library
  substitutes the page-fitted TIM's padded width and UVs (dll 0x1000F1DA, its
  du/dv from 0x10012737; `library/notes.md`, read 2026-08-19). So those
  filler columns show as thin light lines on the world map and the clock,
  and the sprite loader keeps every column (`main/assets.ts`, `loadTims`).
  Pinned over the shipped archives in `e2e/000/timpadding.spec.ts`.
