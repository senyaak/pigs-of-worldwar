# The debrief and the roster

- `[exe]` **The DEBRIEF draws five rows, always.** The row loop's bound is a
  literal 5 (`debrief/notes.md` § How many are FIELDED, 0x484B77, back to
  0x4849A7). The fielded count (`fieldedAt`, 0x450AB0, called per row at
  0x4849C0, compared at 0x4849C5) changes only the PORTRAIT: a row past it
  wears the pig's plain, unwounded face, and its uniform, name and class badge
  are drawn as on any other row. So after the first mission (three fielded)
  rows 4 and 5 are the bench, plain-faced, on the win page and the loss page
  alike. `ui/debriefRows.ts`; `unit/debrief.spec.ts` R1,
  `e2e/001/debrief-rows.spec.ts`. A replay's page lists the record's squad
  and then the live roster's other pigs as its bench — the remake's own, as
  the exe has no replay.
- `[exe]` **The training ground never sees the debrief.** The level runner
  compares the map id with 10 (CAMP, position 0) before the debrief call and
  jumps past it, whatever the outcome (`debrief/notes.md` § Position 0,
  0x47E61F). A win there runs `EndOfMission` with no award — boot camp is
  worth zero points — and an abort settles nothing (0x47E69A..0x47E6B1);
  either way the squad screen comes next, over the load picture (0x47E7DC,
  0x47E809). `showsDebrief` in `lib/game/missions.ts`; `unit/debrief.spec.ts`
  R2, `e2e/002/pause.spec.ts`.
- `[exe]` **The survival bonus counts an EMPTY front slot as fallen.** The
  page's count of the fallen walks slots 0..4 and adds every slot that holds
  no pig, with no fielded gate (0x484879..0x484897), and that count is what
  the bonus asks (0 needed; below 3 on FINAL, 0x4848F1) and what decides who
  is gone for good (0x4848A2). `fallenCount` in `lib/game/roster.ts`;
  `unit/debrief.spec.ts` R3. No campaign path leaves a front slot empty at a
  win — the fill packs every hole first (`debrief/edit-squad.md` §
  Compaction) — so this is the exe's arithmetic, not a defect anything can
  show, and it is not in [exe-fixes.md](exe-fixes.md).

- `[exe]` **The roster keeps no count of deaths.** The battle → roster
  writeback names every field it hands the slot — the slot emptied, kills,
  damage, PROPOINTs and the order of death `+0x2C` — and none is a number of
  deaths (`debrief/notes.md` § The battle → roster writeback, 0x497930): a
  death is the fall order and the slot emptying. The roster pig carries none
  (`Pig` in `lib/game/roster.ts`), and a save written while the remake still
  kept one loads with it dropped (`parse` in `lib/game/save.ts`);
  `unit/kills.spec.ts` R1 and R2.
- `[exe]` **The squad board prints two counts: battles and kills.** Its last
  line for a lit pig is the slot's missions and score behind the `battle` and
  `kills` icons (`frontend/player-screen.md` § The BOARD's words,
  0x428A59..0x428A8B); `ui/playerScreen.ts`.
- `[exe]` **A kill counts for the pig whose TURN it is, not the weapon's
  owner, and only for a victim of another side.** The slot's kills are the
  battle pig's `+0x1D0`, copied over by the roster writeback
  (`debrief/notes.md` § The battle → roster writeback, 0x497930), and that
  byte has one writer, the kill handler, which credits the acting pig
  `[[game+0x4FC]+0x10]` whoever did the killing (`damage/kill-handler.md`,
  0x467DB9..0x467DC5, 0x467E11): a mine laid earlier, a charge or a shot that
  lands next turn counts for whoever is playing when the victim dies, and a
  victim of that pig's own side is no kill (0x467DCE). The debrief reads the
  engine's scoreboard (`lib/game/scoreboard.ts`, `killsBySlot` in
  `lib/game/roster.ts`); `unit/kills.spec.ts`, R1 and R2.

## The spinning tokens

- `[exe]` **The tokens are the map's own PROPOINT model, drawn live in 3D over
  the page** (`debrief/token.md`, 0x480BC0): one under LEVEL COMPLETE, one
  under SURVIVAL BONUS, and the SPECIAL BONUS row, standing in the page's world
  at (1950, 700, 7000), (1950, −500, 7000) and (1950 ∓ 375·…, −1700, 7000),
  750 apart (0x484C06, 0x484C52, 0x484D05). The page's camera stands 50 up
  looking straight along +z (0x481BB0), with the screen's height as its focal
  length when unzoomed (`_d3d.dll` 0x10006709..0x10006731), so on 640×480
  their centres are (454, 195), (454, 278) and the row at y 360, 51.4 px
  apart; each is about 53 px tall and up to 75 across, so the row's
  neighbours touch (`e2e/001/debrief-token.spec.ts` paints them).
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
- `[exe]` **An unearned special token keeps its colours and takes alpha
  100/255**: the draw writes 100 where an earned token gets 255
  (0x480C84..0x480CA0), and the library puts that byte in the top of every
  vertex colour (`_d3d.dll` 0x10008303). The alpha byte, not a darker colour.
- `[gap]` **Whether that alpha blends is unread; the remake blends it**, so an
  unearned token is drawn see-through at 39 %. The object draw turns no blend
  state on along this path and leaves whatever was set before
  (`debrief/token.md` § What is still open), so the original may as well draw
  it solid. Read in senyaak/pigs-disasm#739. `three/tokenScene.ts`.
- `[gap]` **Whether the tokens are fogged is unread; the remake draws them
  unfogged.** The battle leaves fog on, and the object draw turns it off only
  for an object flagged so; what the token's object carries in that flag is
  not read (`debrief/token.md` § What is still open). Read in
  senyaak/pigs-disasm#739.
- `[gap]` **The page's very first frame is unread; the remake uses the page's
  camera from it.** The view is built before the page's camera is copied in,
  so that one frame is drawn with whatever camera the battle left
  (`debrief/token.md` § What is still open). Read in senyaak/pigs-disasm#739.
- `[gap]` **Whether a zoom the battle left carries over is unread; the remake
  uses the unzoomed focal length.** Nothing on the page sets or resets the
  zoom, so a mission ended with the scope up may draw the tokens larger
  (`debrief/token.md` § What is still open). Read in senyaak/pigs-disasm#739.
- `[exe]` **One side of each face is drawn**: the library culls one winding for
  good (`library/coplanar-faces.md` § Culling), and twelve of the PROPOINT's 32
  triangles lie on another's corners, so drawing both sides would lay an
  unearned token's alpha twice over its thin parts.
