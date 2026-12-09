# The debrief and the roster

- `[play]` **The DEBRIEF lists only the pigs that FOUGHT** — one after boot
  camp, three after the first mission, five from then on (`fieldedAt`). The
  exe draws five rows always and uses that count only to swap a benched pig's
  portrait for a plain one, its name and badge still printing. What makes this
  play's call rather than a mistake: the exe never shows this page after boot
  camp at all (0x47E61F), so the screen a player meets there is the remake's.
- `[deliberate]` **The debrief SHOWS after the training ground and pays
  nothing for it.** The exe sends CAMP straight to `EndOfMission`; here the
  roll call is wanted, so `paysPoints` gates every token the page draws
  against what `missionReward` actually hands out. The two must never be
  allowed to disagree again — play caught the screen promising two points for
  a mission worth none.

- `[deliberate]` **The roster counts DEATHS, and nothing draws them.** The
  exe has no deaths number at all — a death there is the fall order and the
  slot emptying — and the remake keeps one on the roster pig (`deaths`,
  counted by `regroup` when a pig gets up, so a replay counts nothing and a
  pig gone for good takes its number with it). It was on the `pigpro` board
  as a third pair beside battles and kills, and **play took it off again**:
  "третья иконка не нужна — только сколько битв и сколько убил врагов". The
  board is the original's two counts. `lib/game/roster.ts`,
  `ui/playerScreen.ts`.

## The spinning tokens

- `[exe]` **The tokens are the map's own PROPOINT model, drawn live in 3D over
  the page** (`debrief/token.md`, 0x480BC0): one under LEVEL COMPLETE, one
  under SURVIVAL BONUS, and the SPECIAL BONUS row, standing in the page's world
  at (1950, 700, 7000), (1950, −500, 7000) and (1950 ∓ 375·…, −1700, 7000),
  750 apart (0x484C06, 0x484C52, 0x484D05). The page's camera stands 50 up
  looking straight along +z with the screen's height as its focal length
  (0x481BB0), so on 640×480 their centres are (454, 195), (454, 278) and the
  row at y 360, 51.4 px apart; each is about 53 px tall and up to 75 across,
  so the row's neighbours touch (`e2e/001/debrief-token.spec.ts` paints them).
  `ui/debriefTokens.ts`, `three/tokenScene.ts`.
- `[exe]` **They all turn by one angle, on the wall clock**: 0x19/4096 of a turn
  for every whole 5 ms, 1.2207 turns a second, from zero when the page opens,
  the side facing the player travelling left to right (0x4845EE,
  0x484D40..0x484D80). The draw turns by the angle less a quarter turn and
  stands the model up with y = −1 (0x480BD8, 0x480C33), on top of a half turn
  baked into the model's vertices — not its normals — when it is built
  (0x482AFD; `_d3d.dll` 0x10010D80). `three/tokenTurn.ts`.
- `[exe]` **The light is the library's one object light**, the same on every
  map: each vertex's normal, turned by the token's own matrix, against the
  direction (−0.891, 3.482, 0.891) gives a level from 112 to 248, which moves
  the ambient (43, 91, 168) toward the lit (255, 219, 167) — (136, 147, 167)
  facing away, (249, 215, 167) facing the light, each channel cut toward zero
  (`_d3d.dll` 0x10011600, 0x100082CB..0x10008331, 0x10014210; the pair written
  at 0x47F1B6..0x47F206). The colour multiplies the texture (stage 0 keeps
  Direct3D's MODULATE, `objects/prop-texturing.md`). `three/objectLight.ts`.
- `[exe]` **An unearned special token is see-through, not darker**: the same
  colours at alpha 100/255 (0x480C84..0x480CA0, `_d3d.dll` 0x10008303).
- `[exe]` **One side of each face is drawn**: the library culls one winding for
  good (`library/coplanar-faces.md` § Culling), and twelve of the PROPOINT's 32
  triangles lie on another's corners, so drawing both sides would lay an
  unearned token's alpha twice over its thin parts.
