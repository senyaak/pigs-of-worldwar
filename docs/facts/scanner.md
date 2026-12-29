# The battle map — the library's scanner

- **The battle MAP is the library's SCANNER, it is never opened and it is never
  closed.** The exe draws none of it: it loads `chars\top.mad` only to have an
  object to pack two screen coordinates into, and the dispatcher keeps that
  object out of the world and hands the pair to `_d3d.dll`'s `DrawScanner`
  (0x454913/0x4582F0, dll 0x1000485C/0x10009810). It slides in over twenty
  pictures when a battle starts, one entry of its table each 40 ms step, so 0.8
  s (0x4582F0; `scale/frame-rate.md`, 0x47FC49), and stays: its enable bit has
  exactly two writers in `.text`, a zero in the constructor and a one in the
  HUD setup, so the slide-out is dead code. It sits **110 in from the left and
  75 up from the bottom**. `scanner/notes.md`, `scanner/chain.md`.
  `unit/battleMap.spec.ts` pins the pace. `[exe]`
- **The map SHRINKS while the power gauge is up and while the camera is mode
  7**, from 0.151072 to 0.121060: drawing a weapon whose record has a gauge
  raises the gauge and shrinks the map together (0x493CBD / 0x493CC9), and
  every writer that lowers the gauge grows it back with it (0x493D67 /
  0x493D74, the shot, the turn's end); mode 7 — MAP VIEW, the PAUSE and
  a generated level's card, which enter it — shrinks it on the way in (0x49FBF0 / 0x49FC16) and grows
  it back on the way out unless the gauge is up (0x49F867). The drawn size
  ramps 0.0015 a picture toward the asked-for one and lands on it exactly:
  21 pictures, 0.84 s, from one size to the other, the widget sliding left
  with it so its left edge holds still. The ramp plays under the pause menu,
  which still draws, and a battle opens at whatever size is asked for, with
  no ramp. `lib/game/scanner.ts` (`scannerWanted`, `easeScannerScale`),
  `ui/battleMap.ts`. `[exe]` `scanner/board.md` § The scale and § The ease,
  `scanner/chain.md`, `scanner/map-view.md`, `frontend/pause-camera.md`
- **The map is TILTED, it does NOT follow the camera, and nothing about it is
  masked.** The board is a square of the WHOLE level seen through a camera
  28.125° above the ground (the library's Euler angles are `(0, 3776, yaw)`
  against a full turn of 4096), with a real ±15% ground-plane recession — 167
  pixels wide at its near edge, 128 at its far one, 70 tall. The camera's
  POSITION cancels out of the vertex arithmetic exactly, so the board only
  TURNS; and there is no clipper, no scissor and no viewport change anywhere on
  the path, so its corners sweep round in the open. `[exe]`
- **The map's picture is one texel a tile, and its colours are the library's.**
  `afInitScanner` locks a 64×64 surface once per battle and writes
  `palette[type & 0x1F] * shade >> 9` into every texel, shade running 64..194
  with one vertex's height across the map's range — then hands it over with
  `afOverwriteTexture`. `lib/game/mapRaster.ts` carries the palette. `[exe]`
- **The shade lights the PEAKS, the channel is five bits, and the WHITE on the
  board is the original's.** `height` is an elevation, positive up — proved
  four ways, of which the plainest is that water sits at the map's MINIMUM
  (`scanner/notes.md`) — so shade 64 is the lowest vertex, where the
  arithmetic is the exact 8→5 bit conversion, and 194 the highest. Each
  channel is then CLAMPED at 31 by the library itself (`cmp ecx,1Fh / jle /
  mov ecx,1Fh`, dll 0x1000A3F4), so any palette row over 82 blows out on high
  ground: row 9 is `100,100,100`, and CAMP's boundary plateau turns the whole
  rim pure white. Play reported that as four white stripes; it is what the exe
  draws, and `unit/scanner.spec.ts` pins both ends of the scale. `[exe]`
- **The shade's range is over the ground the library COPIES, not over the
  file.** `afSetMap` takes the map's lowest and highest heights only in the
  arm that copies a record (dll 0x1000252C..0x10002556, behind the skip at
  0x10002517), and what it copies is the exe's 64×64 cells: each block's
  vertex rows 1..4 and columns 0..3 as the remake counts them. The rims no
  cell holds — the vertex row at z = −16384 and the column at x = +16384 —
  never count, though the remake's blocks carry them. `[exe]`
  `scanner/board.md` § Which tile a texel shows. `[measured]` with a
  throwaway script over `Maps/*.PMG`: 14 of the 61 shipped maps have an
  extreme only on those rims, so their boards shade over a narrower range
  than the file's — BOOM, BRIDGE, CMASS, DBOWL, DVAL, DVAL2, FJORDS, FOOT,
  GENBRACK, GENCHALK, GENLAVA, LUNAR1, RUMBLE, ZULUS (BRIDGE and the three
  GEN maps 384..10624 rather than 64..10624; DBOWL 64..15360 rather than
  64..16000). `lib/game/mapRaster.ts`. `unit/scanner.spec.ts` pins both
  rims.
- **The board is stretched BILINEARLY**, which was the last open question about
  the widget. The library writes `D3DTSS_MAGFILTER` and `MINFILTER` = LINEAR
  once at start-up (dll 0x10006518/0x1000652C — the only two filter writes in
  its whole `.text`) and `DrawScanner` never touches the state, so the 64×64
  picture is smoothed across its 167 pixels, not point-sampled. `[exe]`
- **An espionage pig on foot is off the map on anybody else's turn, and there is
  no range.** Classes 8, 9 and 10 — SCOUT, SNIPER, SPY — get marker 0xFF whenever
  their team is not the team whose turn it is (0x440C67), and the library drops
  the blip; the same test hides the name over the pig's head. It cuts both ways:
  your own scout is off your own map through the enemy's turn. Only four model
  names get a marker at all — CRATE1, CRATE2, CRATE4, PROPOINT — and DRUM sits
  one place past the window on purpose. `[exe]`
- **A pig inside a building or a vehicle stays on the map**, its usual marker in
  its side's colour at the middle of what it is in; the mount has no marker of
  its own. **A scout, a sniper or a spy inside is there on the other sides' turns
  too, in WHITE**: the marker's own greys, untinted, holding steady where the
  camera's pig blinks. On its own side's turn it is an ordinary coloured blip.
  One climbing in or out on foot is still drawn, and goes by the rule for a pig
  on foot. It cuts both ways again: your own sniper in a tank is a white blip on
  your map through the enemy's turn. Its name plate stays hidden (0x459BA7). It
  is a defect of the exe ([exe-fixes.md](exe-fixes.md)). The targeting view shows
  no such blip (0x440B7E..0x440BA1). `[exe]` `scanner/inside-blip.md`, 0x440E0F,
  dll 0x1000493A, 0x100049A1. `lib/game/scanner.ts` (`pigBlips`),
  `unit/insideBlip.spec.ts`, `e2e/002/inside-blip.spec.ts`.
- `[gap]` **In the targeting view the map keeps the blip of the pig on turn
  alone**: the exe hands the library no other pig there (0x440B3B..0x440B9B) and
  stands a cross at each in the field instead
  ([weapons/target-crosses.md](weapons/target-crosses.md)). The remake's map
  still shows every pig (senyaak/pigs-of-worldwar#1648).
- `[gap]` **Which of two blips on one spot lies on top**: the library lays them
  far to near by the depth each model carries (dll 0x10008DB0), and the remake
  in squad order, the crates last. `scanner/inside-blip.md` § What is still open;
  senyaak/pigs-of-worldwar#1642.
- **A minefield IS on the map — as red GROUND, not as a marker, and only the
  mines that were there when the battle opened.** The same fill loop writes a
  solid red texel wherever the tile's mine bit is set, unconditionally and for
  everybody; the texture is never rebuilt, so a mine laid during play never
  shows, and one that goes off stays red: the map's copy of the flags is taken
  when the map loads. `bomb` in `MAPICONS.MTD` really is dead art — it has no
  reference in the library at all. The other way a buried mine shows is on the
  ground, not on the map: [terrain.md](terrain.md). `scanner/visibility.md`,
  dll 0x1000A3E6, 0x10002561. `[exe]`
- **A tile is drawn one column up z from its own row.** The library builds each
  texel's column from one vertex and the tile on that vertex's -z side, so a red
  texel sits one tile up z from its mine, tile row 0 fills the first two columns
  (the copy at dll 0x1000A431), and tile row 63 is not on the picture. No shipped
  map has a mine in that row. `scanner/board.md` § Which tile a texel shows, dll
  0x1000258D. `[exe]` for the place, `[measured]` for the row.
