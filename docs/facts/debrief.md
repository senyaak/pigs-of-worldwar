# The debrief and the roster

- `[exe]` **The DEBRIEF draws five rows, always.** The row loop's bound is a
  literal 5 (`debrief/notes.md` § How many are FIELDED, 0x484B77, back to
  0x4849A7). The fielded count (`fieldedAt`, 0x450AB0, called per row at
  0x4849C0, compared at 0x4849C5) changes only the PORTRAIT: a row past it
  wears the pig's plain, unwounded face, and its uniform, name and class badge
  are drawn as on any other row. So after the first mission (three fielded)
  rows 4 and 5 are the bench, plain-faced, on the win page and the loss page
  alike. `ui/debriefRows.ts`; `unit/debrief.spec.ts` R1,
  `e2e/001/debrief-rows.spec.ts`.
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
- `[exe]` **A LOST mission's page draws its dead as R.I.P. and stands them all
  up again.** The loss arm walks the five front slots: an occupied slot gets
  the wounded face, an emptied one (a pig the battle killed) `r_i_p`, and in
  the same loop it writes 1 into every one of the five, the dead included, with
  no fielded gate (`debrief/edit-squad.md` § The order of events,
  0x4848CF..0x4848EF, 0x4848DB). An ABORT lands on the same page.
  `ui/debriefRows.ts`, `markFront` in `lib/game/lossMark.ts`;
  `unit/editSquad.spec.ts` R2.
- `[exe]` **The SPECIAL BONUS row is as long as the level's own table says**
  (0x4D3560, 0x484D05, 0x484D0E), whatever was earned, and a token is lit while
  its index is under the number earned (0x484CEB). The pay counts all that was
  earned (0x48488B): BAY won with its PROMOTION POINT taken shows one token, lit,
  and is paid for two. `bonusPoints` in `lib/game/missions.ts`, `ui/debrief.ts`;
  `e2e/001/debrief-token.spec.ts`.
- `[exe]` **RETRY rolls the team back; EDIT SQUAD keeps what the page left.**
  SPACE returns 0 and the wrapper copies the whole team back from the backup
  START MISSION wrote: squad, points, position, the dead, the page's marks
  (0x482B95, 0x450954..0x45095F), and the same level is set up again with no
  squad screen between. ESC returns 2 and skips the rollback (0x484F5A..0x484F63,
  0x482BCC): the squad screen has all eight pigs, the dead alive again under
  their own names, ranks and faces in their own rows, because the fill finds
  no empty slot and drafts nobody (0x482827). Neither key runs
  `Team::EndOfMission` or the award (both past 0x484EC7), so the points, the
  missions and kills, the position and the medals are as they were, and the
  PROPOINTs picked up in that battle are never paid; the voice lines the battle
  stepped on the roster stay stepped (`debrief/edit-squad.md` § RETRY, § EDIT
  SQUAD). `missionLostResult` in `renderer/src/campaign.ts`;
  `unit/editSquad.spec.ts` R1, R2, R5.
- `[exe]` **The next won mission's newspaper counts an EDIT SQUAD's marks as
  losses.** Its count is the front slots whose byte is not 2 (0x450B00,
  0x450B0A), read after `Team::EndOfMission`: a pig lost for good leaves 0,
  one that went down and got up is given 2 (0x4509F5), and one that came
  through keeps what it had — so each front pig still carrying the page's 1
  counts as lost, and a flawless win straight after an EDIT SQUAD counts 5:
  `pic05` and none of the six maps' special stories. The 1 goes for a pig that
  gets up, a DRAFT or a new team, and at a win that empties a slot for a
  standing pig whose slot keeps an old order of death: the returning test
  reads that order alone, over all eight slots (0x4509DE..0x4509F5), so a pig
  EDIT SQUAD revived and the player benched loses its mark
  (`debrief/edit-squad.md` § Byte `+0x00` = 1; `givenTwo` in
  `lib/game/roster.ts`). SAVE TEAM keeps the 1 ([saves.md](saves.md)).
  `paperCount` in `lib/game/lossMark.ts`; `unit/editSquad.spec.ts` R3. Which
  photo and story the count picks is [newspaper.md](newspaper.md).
- `[exe]` **After a win that lost pigs for good, the bottom of the bench steps
  into the holes and the DRAFTs stand at the bottom.** The fill points a tail
  at slot 8 − k for k empty slots, recruits a DRAFT into each empty slot in
  order and swaps it with the tail, moving the tail on (`debrief/edit-squad.md`
  § Compaction, 0x482810, 0x482833..0x48287C; `[measured]`
  `army/roster-fill.py`): slot 7 for one, 6 and 7 for two, 5..7 for three,
  every other pig in its own slot. `regroup` in `lib/game/roster.ts`;
  `unit/editSquad.spec.ts` R4.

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

## The lettering

One rule for all three pages, the campaign's and the two BATTLE RESULTS below;
`ui/debriefLetters.ts`, `unit/debriefLetters.spec.ts`,
`e2e/001/debrief-lettering.spec.ts`.

- `[exe]` **A page's heading is in the battle's BIG letters, 45 px tall,
  centred at (320, 5)**: the team's name on the campaign's page (0x484978),
  BATTLE RESULTS on the other two (0x484049, 0x4850A2). It is the one thing BIG
  prints (`debrief/fonts.md` § Which text each font prints).
- `[exe]` **Every other word and number is in the battle's SMALL letters, 24 px
  tall, white with a black edge**, MISSION RESULTS and MISSION FAILED! among
  them. The debrief builds the pair itself (0x480D10); the library draws a glyph
  its own width across and twice the art's height down, 45 at most
  (`_d3d.dll` 0x1000DFE4..0x1000E005).
- `[exe]` **Nothing between two letters, a space 8 px, each text centred on its
  spot**, half its width cut toward nought (0x431A0D, 0x481C46..0x481C66), in
  the art's own colours (0x481CE2). The spots are the page's own numbers, `LAYOUT`
  in `ui/debrief.ts` and `ui/battleResults.ts`.
- `[exe]` **The letters are cut from `language\tims\fonttims.mad`**, SMALL from
  entry 0 and BIG from entry 1 (0x481CC1..0x481CDA), by the glyph boxes of
  `FEText/SMALL.tab` and `BIG.tab`. `[measured]` SMALL's picture there is
  not the loose one beside its table: 785 of its 12288 pixels differ from
  `SMALL.tim`'s, along the letters' edging. BIG's is the same
  (`debrief/fonts.py`).
- `[gap]` **The library leaves out a letter's first row of art; the remake
  draws it.** It stretches the other 11 of SMALL's 12 rows, or 31 of BIG's 32,
  over the same 24 or 45 px (`text/notes.md` § Battle glyph geometry, § The rest
  a faithful renderer needs; 0x430DCC, `_d3d.dll` 0x1000DFCC..0x1000E0C7), where
  the remake stretches them all. So a letter's rows sit up to about 2 px off:
  the solid body of a SMALL letter covers rows 4..18 of its 24 in the exe and
  5..18 here, BIG's rows 7..37 of 45 against 8..36. Owned by
  senyaak/pigs-of-worldwar#119.

## After a battle that is not the campaign

- `[exe]` **A survival skirmish ends on the SKIRMISH TABLE, BATTLE RESULTS**
  over `multipl1.bmp`: a column per side under a pill (`dbpill.mtd`, 61 × 15
  at 284 + 76·i, 95) tinted in its nation's colour, with ENEMY GRILLED
  `+kills`, FRIENDS FRIED `-friends killed`, VICTORY BONUS `+3` under the
  side left with the most health (none after an abort or a level end),
  SPECIAL AWARDS and TOTAL, each centred on 313 + 76·i; the labels centred on
  x 171 at y 121..241 (`debrief/skirmish-table.md`, 0x483CC0; the wrapper's
  pick 0x482B6B..0x482B72). A hot-seat game ends with end code 3 whichever
  side is left alone, so the bonus goes to that side, and to nobody when no
  side is left (`turns/game-over-counters.md`, 0x496660, 0x4966A0).
  `lib/game/skirmishTable.ts`, `lib/game/battleResults.ts`,
  `ui/battleResults.ts`; `unit/skirmishTable.spec.ts`,
  `unit/battleResults.spec.ts`, `e2e/001/battle-results.spec.ts`.
- `[exe]` **One special award a battle**, the first that holds: THE
  ANNIHLATOR!!! (4+ enemies in one turn, 5), TRIPLE RIP REAPER!!! (3, 3),
  MASTER SADIST!!! (over 350 dealt, 3), DOUBLE DEATH DEALER! (2, 2), SADISM
  AWARD! (over 175, 2), PIG OF THE BATTLE (1) for the pig that dealt most
  (0x483E75..0x483FA5). The best turn is folded at each handover before the
  game-over test (0x48F6F7..0x48F717); a tie keeps the first side, then the
  first slot. The second team never gets the first four — a defect, in
  [exe-fixes.md](exe-fixes.md). The box names the side with the highest TOTAL
  with WINS!! (nobody when it is shared), and below it, on its own test,
  SPECIAL AWARD, the pig's name and the award's words (0x484055, 0x4840FC).
  `lib/game/scoreboard.ts` keeps the friends killed and the best turn.
- `[exe]` **A death match ends on its own page** over `deathm1.bmp`: each
  team's name (centred on 193) and score (on 450) at y 137 + 30·i; the score
  is +2 for each enemy killed on its turns and −1 for each pig of its own
  dead, never below 0 (0x499240; 0x467DFF..0x467E5B), and the box names the
  highest, the first listed on a tie, with WINS!! unless the outcome is −1 or
  −2 (`debrief/death-match-page.md`, 0x484F70). `lib/game/deathMatchPage.ts`;
  `unit/deathMatchPage.spec.ts`, `e2e/001/battle-results.spec.ts`. A battle
  picked under DEATH MATCH ends on it ([menu.md](menu.md)); its own rules are
  in [death-match.md](death-match.md).
- `[exe]` **Both pages close the same way**: SPACE or FIRE held → the level
  select; ESC or the pad's ACTION held → the same level again; BACKSPACE does
  nothing and refuses ACTION for the rest of the page (`debrief/close-keys.md`,
  0x47ED88, 0x485230; 0x4845AB, 0x4851FF). The teams are rolled back either
  way (0x482B95..0x482BF0), which in the remake is nothing to do: a
  skirmish's teams are mustered afresh for every battle. The level select is
  lit on the item the skirmish was started from ([menu.md](menu.md)). After a
  network battle every key continues, and neither page offers RETRY
  ([network-screens.md](network-screens.md) § NETWORK: PLAYERS).
  `lib/game/resultsKeys.ts`;
  `unit/resultsKeys.spec.ts`.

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
