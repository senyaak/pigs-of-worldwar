# The battle HUD

- `[exe]` **No mark hangs over the pig on turn**, on foot, in a mount or dead in
  one (`scanner/acting-pig-mark.md`, 0x44E290..0x44E5E5). The camera behind it
  tells it from the rest, its blink on the battle map, and in the targeting view
  its X, which blinks (0x440B40..0x440B47). `unit/battleInPieces.spec.ts`,
  `e2e/002/suicide-removed.spec.ts`.

- `[exe]` **The pig NAME plates are SMALL — settled twice, and the font
  GLOBALS are context-switched slots, not files.** The plates tried BIG,
  then CHARS2, and play sent both back; the 2026-08-28 re-read pinned the
  real chain (the 2026-08-27 one had named a clip test and an overlap
  counter as "print helpers"): dispatcher 0x459B20 → drawer 0x45A5C0 →
  `[0x51BA54]` only — and `[0x51BA54]`/`[0x51BA58]` hold CHARS2/CHARS3 in
  the frontend but are REBUILT as `FETEXT\small`/`big` on the way into a
  battle (0x480D10 at 0x47E187). So frontend/notes.md's "0x51BA54 =
  CHARS2" and library/notes.md's "= small" were both right about different
  program states. GameChars/BigChars are PSX leftovers no PC binary loads.
  `PLATE_FONT` in `ui/hud.ts`, no metrics — the battle's letters carry no
  tracking (the frontend flag is clear in a mission) — and STRETCHED ×2
  vertically, width 1:1, which is the library's own glyph quad
  (`min(2·h, 45)`, text/notes.md): SMALL stands 24 tall on screen. The
  full text-object read (no outline pass exists; the /C colour escapes;
  the heart being a blinking font glyph coloured by status) is
  text/notes.md in the disasm repo.

- `[exe]` **The name plates come and go by the CAMERA, all of them at once**
  (`scanner/plates-up.md`). On a picture on which it stands exactly where it
  stood the picture before, facing the same way, they are up, and on one on
  which it moved, turned or tilted at all they are down (0x4A0E38..0x4A0E9B). Up
  gains 25 of 255 a picture, eleven from nothing; down loses 40, seven
  (0x457859..0x4578B6). Neither a pig's standing still nor its being hurt has
  anything to do with it: the half second's wait, the two seconds after a hurt
  and the 0.3 s fade were `[play]`'s dials and are gone. MAP VIEW, which the
  pause flies, and the targeting view hold them up whatever the camera does;
  the camera that stands and turns after a bullet, a thrown body or a strike, the
  follow camera after a blast, the rifle cam, the barrel cam and the press view a
  pause has cut (0x4A36C5) leave them as they were; the cut to a pig not dying, at the turn's end or in the
  ending's tour, holds them up, and the cut to a dying one or to nobody touches
  nothing. Which view of the remake's is which of the exe's
  modes is one table, `CAMERA_OF` in `lib/game/platesUp.ts`;
  `unit/platesUp.spec.ts`, `e2e/002/plates.spec.ts`.
  - **A picture here is 40 ms of the screen's own time**, the battle's step
    ([time.md](time.md)), under a pause too: the exe draws at most one picture a
    step, after its camera has moved, and a stalled pass draws one
    (`scale/frame-rate.md`). It is not counted in the battle's steps, which a
    pause stops and the camera's flight does not.
  - **Unmoved is less than one of the exe's units**: a world unit along an axis, a
    4096th of a turn in yaw or pitch.
    The exe compares whole numbers, so nothing smaller is a move of its camera;
    the remake's eases run on under that after the exe's has stopped. The pose is
    the drawn one, so a blast's shake is a move, as it is in the exe.
  - The exe's think for the computer draws extra pictures with no step
    (0x47FCA0), each of which steps the fade; the remake's think draws none.

- `[exe]` **A plate stands over its pig, and beside it when that would cover
  another pig or another plate** (`scanner/plate-spread.md`,
  0x459D3E..0x45A44F). Its box is 70 × 48 pixels of the screen, its bottom on
  the top of a square 182400 / depth across round the body's centre. One that
  covers another pig's square tries right up, left up, left down and right down
  for the first that is clear and on the screen, and goes home if none is; then
  one that covers another plate does the same with home first, or takes the place
  that covers least. A plate moved has a curved arrow in its team's colour back to
  its pig (`arrow000` of `FACETIMS.MAD`), only while the plates are fully in
  (0x45A8E9). In MAP VIEW and the targeting view none is moved (0x459DFD). A pig
  whose body is off the screen has no plate, and one alone on it keeps its place
  over the pig even half off the edge. `lib/game/plateSpread.ts`,
  `ui/hud/plates.ts`; `unit/plateSpread.spec.ts`, `unit/plates.spec.ts`.

- `[exe]` **The words of a centred card lie over the plates**
  (`turns/end-of-game.md` § The words lie over the name plates). MISSION
  ACCOMPLISHED!, MISSION FAILED! and the other lines of that drawer are printed in
  the big letters at depth 0 (0x45BE97..0x45BEBE, 0x480D8E, 0x431205; dll
  0x1000DEE5), a plate behind them (dll 0x1000DF00, 0x1000F3EF): a pixel of a
  letter is the letter's, and the plate shows between and round the letters.
  `ui/hud.ts`; `unit/titleOverPlates.spec.ts`,
  `e2e/002/plates-under-paint.spec.ts`. Under the pregame card's band a plate is
  cut off ([generated-level.md](generated-level.md)).

- `[exe]` **A swimming pig's own plate is up at full strength on every picture**,
  whatever the rest are (0x440D50 → 0x45A705..0x45A727): in clips 5, 6 and 74,
  where any other pig has its shadow ([shadow.md](shadow.md)).
  `unit/plates.spec.ts`, `e2e/002/plates.spec.ts`.

- `[exe]` **The letters, the number and the arrow are in the team's colour**, off
  the seven records at 0x4CF1E0 by the pig's skin (0x45A3F9..0x45A405,
  0x45A937..0x45A950; the table in `turns/strength-strip.md`): British
  (70, 240, 70), American (70, 240, 240), French (70, 70, 240), German
  (255, 255, 255), Russian (240, 70, 70), Japanese (240, 240, 70), Team Lard
  (255, 32, 255). The map's marks have a table of their own.
  `lib/game/nations.ts`, `TEAM_COLOURS`; `unit/nations.spec.ts`.

- `[gap]` **Four things of a plate are not built**
  (senyaak/pigs-of-worldwar#1331). In the exe a pig with a weapon drawn and not
  swimming has no plate (0x459B71..0x459B8C). On foot the name line is the pig's
  name and its class's by turns, and in a mount the mount's name
  (0x45A764..0x45A7E2). The heart is a glyph of four frames
  (0x45A612..0x45A61D); here it is one picture that pulses. An amount can rise
  over the plate (0x45A5E0..0x45A6A8), and what sets it is not read.

- `[exe]` **What a plate says** (`scanner/name-plate.md`). The name, and under it
  a heart and the health in whole points; at nought or under, RIP (gtext 0x10F)
  for both (0x45A88E), a dying pig's among them. In a mount it is the mount's
  health, and of the pigs in one only the first has a plate (0x459BC9, 0x45A7AC,
  0x45A7CC). The heart's colour is the pig's own status, off the table at
  0x4CF2A0: red (255, 8, 100), and for a mad pig too; blue (100, 100, 230)
  frozen; green (100, 230, 100) poisoned; frozen over poisoned (0x45A6C1..0x45A6DB,
  0x45A851). In a game of one player at campaign position 0, BOOT CAMP, a plate
  is the name alone, with no heart, number or RIP (0x45A805..0x45A815); the
  PROVING GROUND is on the same ground but no campaign position, and shows them.
  `lib/game/plateHealth.ts`, `lib/game/heartTint.ts`, `ui/healthLine.ts`,
  `LAYOUT.plate.heart`; `unit/plateHealth.spec.ts`, `unit/healthLine.spec.ts`,
  `unit/plates.spec.ts`.

- `[exe]` **The gauge's red lens is whole or absent, never half.** It is the
  `pcpie4` sprite the gauge routine draws (0x457FB0), behind two gates: the
  gauge is on screen (0x457FF5), which it is only for a weapon whose record
  has the gauge byte +0x14 set, and the skill in hand is outside 19..26
  (0x458155..0x458168) (`library/lens.md`). `[measured]` the gauge byte is
  set on exactly 19..27, 29..34, 39..44, 47 and 48
  (`library/hand-skill-sites.py --lens`). So the whole red disc shows for
  27, 29..34, 39..44, 47 and 48; the eight grenades 19..26 bring the gauge
  up dark; every other skill, and empty hands, has no gauge and so no lens.
  The `[play]` "half-filled circle" was the weapon port's own art: the exe
  has no half state. `lensFor` in `src/renderer/src/ui/battle/lines.ts`,
  drawn in `src/renderer/src/ui/hud/instruments.ts`; its place on the gauge
  (`LAYOUT.gauge.lens`) is still play's eyework. `unit/lens.spec.ts`,
  `e2e/002/weapon-lens.spec.ts`.

- `[exe]` **THE SIGHTS OVERLAY: the rifle cam and the barrel cam black out the
  screen round the aim.** Entering camera mode 0x0E or 0x11 raises the HUD's
  sights flag and leaving either drops it (`library/sights-switches.md`,
  0x49F8D6..0x49F8DE, 0x49F87D..0x49F8A9); while it is up the overlay 0x457EB0
  lays, in screen pixels, the same at every Display Mode but the bars' height: on foot, the black
  screen with a round hole of `chars\sight.mad` — its 46 triangles laid at 0.8
  of the model's units a pixel about a centre 9 above the screen's, a
  42-sided hole 190.5 to 192 pixels open (`library/sights-art.md`,
  0x454A14..0x454C1B); in a building or a vehicle (the acting pig's state 3 or
  4), two opaque black bars 240 wide and the screen's height at its left and
  right edges, never the hole, which is the barrel cam's case
  (`weapons/fire/barrel-cam-sights.md`, 0x457EEB..0x457F85); and in both, last,
  `target` (dashtims entry 24, 48 by 48, at its own size and in its own
  colours) at W/2 − 24, H/2 − 24 (0x457F8E..0x457F95, 0x454641..0x454675). The
  four `sights` quarters the HUD builds are never drawn (`sights-art.md` § The
  four `sights` records), and the remake no longer draws them. Leaving, the
  overlay goes and the zoom is back to none on the next frame with no glide
  (`afResetZoom`, dll 0x1000FB90; the remake's zoom drops to 0 the frame the
  sights are let go, `lib/game/zoom.ts`). `src/renderer/src/ui/hud/sights.ts`,
  the mask loaded with the dashboard; `unit/sightsOverlay.spec.ts`,
  `unit/sights.spec.ts`, `e2e/002/sights-overlay.spec.ts`. Where the overlay
  stacks against the dial and the clock is not read (`sights-art.md` § What is
  still open): the remake lays it over the briefing bar and under the dial,
  the clock and the map.
- `[gap]` Not built: **the ground cut finer near the eye in the two sights modes**
  (`afSetGroundSubDiv`, `library/sights-switches.md` § afSetGroundSubDiv;
  the read is senyaak/pigs-disasm#952). The
  note leaves open whether the finer cut shows at all — its pieces' corners are
  averages of the corners already projected, so only how the texture and the
  colour spread inside a cell can differ (§ What is still open); the remake's
  ground is drawn as it always is in these views.

- `[exe]` **The aim dial's face is green where the aim can go and red where it
  cannot** (`library/aim-dial.md`, senyaak/pigs-disasm#466). The brass is always
  drawn. Over it, four 45° fans (`wedge1`, `wedge2` and their flipped twins), the
  stops `divide1`/`divide2` and the needle `angpoint` fade in over 17 pictures
  when a weapon that aims (6..34, 39..50: 0x46909E) is taken out, and out over 17
  when it is put away; the menu opening puts it away (0x4584E0, 0x492A6E). The
  fans are 0x32C832 or 0xC83232 at most 51 of 255, a fifth opaque, and under the
  library's alpha test of 8 not drawn, so the first two steps of a fade show no
  face; the stops and the needle end solid. The needle shows the chosen first
  angle while the dial fades in, then the aim, level pointing left and up up
  (0x458584). Which fans, which stops and which first angle (0x45C130):
  - a gun, 6..18 but 16: all green, no stop, from level;
  - a lob, 19..34 but 28 (also 39..44, 47..49 on foot): all green, no stop, from
    45° up;
  - 16 GUIDED MISSILE, 28 MORTAR, 50 JETPACK: the steep upper quarter green, the
    rest red, a stop at 45° up, the needle never shown lower;
  - the BIG_GUN: level..45° up green, stops at level and 45° up;
  - any vehicle: both upper quarters green, both lower red, a stop at level;
  - the PILLBOX: 45° up..45° down green, stops at 45° up and 45° down;
  - a tent or the shelter: nothing written, and nothing there raises the dial.

  The choice is made for the local player when the skill menu shuts after the
  weapon slot's counter has run down to 0 (0x4594EF): five pictures from a fresh
  counter, fewer after a short open left it lower (an exe defect,
  [exe-fixes.md](exe-fixes.md)); for another side on the first picture a new
  skill is in hand (0x458535). Each piece stands at its record's place against
  `ang1`'s (0x4CF468, 0x4CF580, 0x4CF620). The dial runs once a picture of the
  screen's time, under the pause too, as the map does. `lib/game/aimDial.ts`,
  `src/renderer/src/ui/hud/dial.ts`; `unit/aimDial.spec.ts`,
  `e2e/002/aim-dial.spec.ts`.

  Open (senyaak/pigs-disasm#972): whether a band choice is ever made with the
  dial fully up, which would leave the face cut by the alpha test until the next
  fade (0x45C2C6), and whether the arms for a tent, a shelter or a mount with no
  record are ever met, which take stack bytes as colours (0x45C221, 0x45C234,
  0x45C289). The remake builds both arms as read; neither is listed as a
  defect until it is shown reachable.
- `[exe]` **The dashboard keeps its 640x480 size in pixels at every Display
  Mode** (`library/dashboard-anchors.md`; the HUD's constructor 0x4544E0 moves
  each piece and scales none). At 800x600 and 1024x768 it covers a smaller part
  of the screen. The black of the sights is the exception, and reaches the
  screen's edges at each size: the two bars are 240 wide and as tall as the
  screen (0x457EEB..0x457F85), and the mask on foot, itself no larger, reaches
  past every edge.
- `[exe]` **Each piece keeps its place against its own corner, edge or middle**
  (`library/dashboard-anchors.md` § The anchors and § The pieces placed as they
  are drawn):

  | piece | kept against | read at |
  | - | - | - |
  | the dial, the icon in its slot | the top right corner | 0x45467C..0x4546C0, 0x455F1A..0x456006 |
  | the clock | the bottom right corner | 0x4546CC..0x454719 |
  | the gauge, its pie, its slider | the middle of the bottom edge | 0x454720..0x454785, 0x45474A..0x45475D |
  | the map | the bottom left corner | 0x454597, 0x4545AC |
  | the skill menu | the right edge, half way down | 0x4592E0..0x459323, 0x459670..0x4596D9 |
  | the sights' `target`, the pause panel, ARE YOU SURE | the middle of the screen | 0x454641..0x454675, 0x454850..0x4548A6, 0x45AC5B |
  | the briefing bar, the strength strip | the middle of the top edge | 0x45E55C..0x45E596 |
  | the opening card | the middle across, 160 from the top | 0x45BB99 |
  | the score lines | the top left corner | 0x45F700 |
  | a name plate | the point its pig is drawn at | 0x459D6D..0x459DCC |
  | the network chat line | the point (320, 240) at every size, a defect of the exe's ([exe-fixes.md](exe-fixes.md)) | 0x45B838, 0x45B840 |

  `src/renderer/src/ui/hud.ts` and the pieces' own modules;
  `unit/dashboardAnchors.spec.ts`, `e2e/002/dashboard-size.spec.ts`.
- `[exe]` The heart's ×2: the original's plate heart is a GLYPH of the plate
  font, blinking, riding the same ×2 vertical stretch the battle draws every
  glyph with (text/notes.md).
- `[gap]` **The power gauge waits for a weapon.** `newpow1..7` and `powg1` are
  the gauge — which the original shows only when the weapon in hand needs one.
- `[exe]` **The skill menu stands against the right edge in a frame of twenty
  FACETIMS pieces, and slides in and out in five pictures each way**
  (`skills/menu-draw.md`, 0x4591F0 and 0x459550). The frame is `wepn01..wepn20`
  of `FACETIMS.MAD`, five across and four down, 64 px apart, the last row 51
  tall: a brass grid of four by four windows over the caption's strip, its left
  edge at W − 312 and its top 107 px above the screen's middle, its own right
  side 8 px past the edge. `MENUTIMS.MAD`'s `menu.bmp` is loaded and never drawn
  (0x4576DE). The weapon slot's counter slides it through the table 0x4D1954:
  5, 10, 70, 90, 100 % on the way in, 87, 65, 5, 2, 0 % on the way out after it
  shuts; a menu shut before it came all the way in vanishes at once and comes
  back from there. The icons stand four by four from W − 309 (+16, +88, +157,
  +229 across, +25, +71, +117, +164 down), the highlight 15 left and 11 up of
  its icon. The caption, in
  the battle's SMALL letters from 25 in and 215 down, reads `GRENADE X3`, or the
  name alone for an unlimited skill: white, or grey (128) for none left.
  `lib/game/menuSlide.ts`, `src/renderer/src/ui/skillMenuLayout.ts`,
  `src/renderer/src/ui/skillMenu.ts`; `unit/skillMenuDraw.spec.ts`,
  `e2e/002/skill-menu.spec.ts`.
- `[exe]` **The skill menu opens on its first cell every time**
  (`tutorial/steps.md` § Clip 4, `skills/menu.md` § The builder): the opening
  calls `Game::ClearMenu` (0x492A8B → 0x492FD0), which zeroes the cursor's
  column and row without a branch (0x492FFD, 0x493003), so the cell left at the
  last shut is forgotten. The refresh while the menu is up (0x491725) builds
  without it and keeps the cursor. A pig with nothing to list has an empty first
  cell, and its menu opens on SKIP TURN's (`skills/menu-cursor.md` § Where the
  cursor starts, 0x492AB2..0x492ACC). `src/renderer/src/ui/skillMenu.ts`;
  `unit/skillMenuCursor.spec.ts`, `unit/skillMenuCells.spec.ts`.
- `[exe]` **A direction moves the skill menu's cursor one window a press**
  (`skills/menu-cursor.md` § The four arms, 0x493077..0x4932DE), and it stops at
  the grid's edges: it does not wrap, nor go on to the next row. It never stands
  on an empty window by a press: down or right towards one goes to SKIP TURN
  (0x4931AF, 0x4932D1), up or left to the last skill (0x493108..0x493141,
  0x493232..0x49326B). Up or down goes before left or right when both are pressed
  at once (0x4931BC), and SELECT in that step takes the window reached (0x4932E4).
  On a menu of SKIP TURN alone they do nothing (0x493077..0x49308A). The clicks
  are in [moment-sounds.md](moment-sounds.md). `cellTowards`,
  `src/renderer/src/ui/skillMenuCells.ts`; `cursorSteps`, `lib/game/controls.ts`;
  `unit/skillMenuCursor.spec.ts`, `unit/battlePad.spec.ts`.
- `[exe]` **SKIP TURN stands in the bottom right window, cell 15, whatever the
  pig has** (`skills/menu.md` § The builder, 0x468F13..0x468F39): what the pig
  may choose from fills the windows in order from the top left, fifteen at most
  (0x465787), and those between are empty. The same in a building and in a
  vehicle. `src/renderer/src/ui/skillMenuCells.ts`;
  `unit/skillMenuCells.spec.ts`, `e2e/002/skill-menu.spec.ts`.
- `[exe]` **An open menu follows its pig, half a second behind at most.** Once
  more than fifty hundredths have gone since it opened, or since the last time
  was due, the windows are filled anew from what the pig has now
  (0x491706..0x491725): a skill from a crate that came down on it, a number that
  changed, a skill that is gone with those after it moved up. The cursor stays
  on its window, whatever that holds then, for the builder writes the cells
  alone (0x468BD0..0x468F43). An empty one is not chosen (0x493333). `menuBeat`,
  `lib/game/battle/menuGate.ts`; `src/renderer/src/ui/battle/menu.ts`;
  `unit/menuGate.spec.ts`, `e2e/002/skill-menu.spec.ts`.
- `[exe]` **The skill menu does not open on a pig that is off the ground,
  wedged, in the water, dead or acting a skill out** (`turns/kept-turn.md` § The
  skill menu opens again, 0x468B90 asked at 0x492A29): state 5, which is a jump
  from its crouch's first frame (0x46C243), a fall, a flight, a jetpack's ride
  and a canopy (0x468B96); 6 and up, dying to removed (0x468B9E); a frame or more
  with its point in a wall (0x468BA8) or in water (0x468BB2); a shot pending or
  its attack running (0x468BBE, 0x468BC6). It is not the gate of a press
  ([weapons/may-act.md](weapons/may-act.md)): a pig getting up off a landing, or
  still drawing, opens it. The planted charge's own refusal is in
  [turns.md](turns.md). `lib/game/menuGate.ts`, `lib/game/battle/menuGate.ts`;
  `unit/menuGate.spec.ts`, `e2e/002/skill-menu.spec.ts`.
- `[exe]` **An open menu asks the same every half second, and shuts by itself at
  a no.** The builder that fills it anew asks the gate first (0x468BD6): the
  menu shuts with a sound ([moment-sounds.md](moment-sounds.md)), the turn goes
  on and the old skill is drawn again (0x493530). A pig back on its feet before
  the half second is up keeps its menu.
- `[exe]` **The turn's end shuts it at once** (`Game::EndTurn`,
  `turns/notes.md` § The END of a turn, 0x494482..0x4944A2): a blow on the acting pig, or the clock run out, with the
  skill put away. `menuBeat`, `lib/game/battle/menuGate.ts`.
- `[exe]` **A cell of the skill menu shows its count as one small digit, and with
  none left its icon is half-toned** (`skills/menu-draw.md` § 0x459550). The digit
  is a 6×10 glyph of `smlfont.bmp`, 9 for anything over 9, its top left 2 px left
  of the icon's, keyed on green, which the strip has none of, so in a black box
  (0x45982A..0x4598D6, 0x457738, 0x44DA4A); an unlimited skill has none. The
  half-tone is `smlhalft.bmp`, a chequer of dark grey keyed on black and as big as
  the icon, under the digit,
  which then is a 0 (0x4597C1..0x459825, 0x457722). A cell with none left is a
  mount's spent shell or an EJECT PIG with nobody to put out: a pig's own emptied
  slot leaves the menu. `countDigit`, `halfToned`,
  `src/renderer/src/ui/skillMenuLayout.ts`; `unit/skillMenuDraw.spec.ts`,
  `e2e/002/skill-menu.spec.ts`.
- `[gap]` **What the skill menu does not draw yet** (`skills/menu-draw.md`): a
  newly chosen skill's icon and the highlight do not fly to the weapon slot as
  the menu slides away. And a spent cell that crosses the screen's right edge as
  the menu slides is half-toned here, where the exe, which copies the half-tone
  uncut (0x459825), leaves that one picture's icon plain.
