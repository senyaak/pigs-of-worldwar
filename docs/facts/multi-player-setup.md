# MULTI-PLAYER's set-up: the slots, each side's PLAYER screen, the battle it fields

How a game of more than one side is set up before its battle: MULTI-PLAYER's
four slots (record 16), DONE, and the PLAYER screen every side gets once a level
is picked (record 34). The two records' pictures and motion are in
[menu.md](menu.md); what a pig's class wears is in [ranks.md](ranks.md).

## The slots and DONE

- `[exe]` **The slots start A PLAYER, B PLAYER, C CPU, D OFF** (0x41AA77..
  0x41AAAB) and stand from one visit to the next: only the program's start and
  the quit to the menu write the defaults (0x426EF6, 0x426F1A), and the remake
  has no quit that starts the front end over (`frontend/multi-player-slots.md`).
  `lib/game/multiPlayerSlots.ts`; `unit/multiPlayerSlots.spec.ts`.
- `[exe]` **MULTI-PLAYER opens with DONE lit** (0x42CFA4). **SELECT and RIGHT on
  a TEAM row step its slot PLAYER, CPU, OFF and round, LEFT the other way**,
  `(state + n + 3) mod 3` (0x42B738..0x42B757; SELECT 0x42C82E, RIGHT 0x42AAE3,
  LEFT 0x42AC7E), with `Indu006` at 50 and `Indu037` at 100 (0x42B6E5,
  0x42B75E). On DONE and NETWORK the two keys step two numbers no row shows
  (0x520794, 0x520798): nothing on the screen changes, and the two sounds are
  heard, neither item being the dead action 22 the step leaves alone
  (0x42B6F3; DONE is action 11, NETWORK action 1 to record 47,
  `frontend/fifty-two-menus.md`; `frontend/multi-player-setup.md` § Action 19). `ui/multiPlayer.ts`,
  `ui/kindTwo.ts` (`opens`, `sideways`); `e2e/001/multiplayer.spec.ts`.
- `[exe]` **DONE refuses fewer than two slots not OFF, or no PLAYER**, with
  `Crunch` at 100 and nowhere to go (0x42BFCD..0x42BFD8, 0x42C08D..0x42C0A1).
  **Otherwise the slots not OFF close up into A, B, … in their order**
  (0x42BFE9..0x42C02D), one side each, and DONE goes on to MULTI-PLAYER SELECT
  LEVEL. The sides are made afresh there (`Team::Create`, 0x42C061..0x42C086):
  every side's screen will open as a first visit again.
  `lib/game/multiPlayerSlots.ts` (`startable`, `packSlots`),
  `lib/game/multiPlayerSetup.ts` (`newSides`).

## Each side's PLAYER screen, record 34

- `[exe]` **A level picked opens record 34 once for every side, in team order,
  a computer side's included**: neither NEXT PLAYER nor the screen's entry tests
  the side's human flag (0x42BF4F..0x42BF8E, 0x42D11D). Nothing on the screen
  marks a computer side. It is arrived at with no back link (0x42C60F..0x42C621).
  `ui/sideScreen.ts`, wired in `main.ts`.
- `[exe]` **The first time a side's screen opens, the side is dressed**
  (0x42D11D..0x42D25C): slots 0..7 COMMANDO, GUNNER, SCOUT, SAPPER, GRUNT and
  three COMMANDOs nobody sees (0x4D2A30, by 0x450B20); a nation no EARLIER side
  has; the nation's team name `fetext(0xA6 + 10·nation)` and a name of the
  nation for each of pigs 0..4 not renamed by hand, none twice among the eight
  (0x42A080, 0x482520). The light comes up on NEXT PLAYER (0x42D21E). Later
  visits leave the side as it was, and so does a battle between them
  (0x427116..0x42714D). `openSide` in `lib/game/multiPlayerSetup.ts`;
  `unit/multiPlayerSetup.spec.ts`.
- `[exe]` **Which draw decides a side's random nation: the front end's own
  `rand() % 6`**, drawn again until a nation no earlier side has comes up
  (0x42D1F8..0x42D20B). It is not the battle's stream. The remake hands
  `Math.random` in from `main.ts` (`Math.floor(random() · 6)`), so the pure
  layer never draws for itself, and the battle is told the nation.
- `[exe]` **The four actions**, fetext 130..133, NEXT PLAYER reading 134 START
  GAME on the last side (0x428F18..0x428F58):
  - **RENAME TEAM** opens the team-name entry over the screen; the name typed is
    the team's (0x42B161..0x42B18B). Its flag `[0x51AB94 + t]` has no reader, so
    the next CHANGE TEAM writes the nation's name over it.
  - **CHANGE TEAM** steps the nation the screen keeps for the side
    (`[0x4C1F58 + 4t]`, written by the first visit and by every CHANGE TEAM)
    `(nation + 1) mod 6` past every such nation a side set up holds, its own
    included (0x42B935..0x42B94D), and names the team and the pigs not
    renamed by hand for it, with `Indu006` at 50 (0x42B86D..0x42B95D, 0x42A080,
    0x42B6E5).
  - **CHANGE RANKS** puts the light on the first pig (0x42C86E).
  - **NEXT PLAYER** opens the next side's screen; START GAME the battle.
  - **A side renamed MARDY PIGS** becomes TEAM LARD on the spot, nation 6,
    its eight pigs Lard Grunts (`frontend/mardy-pigs.md`, 0x42B190 →
    0x42B2C4; [menu.md](menu.md)). The kept nation is not written, so CHANGE
    TEAM gives it the nation after its old one, and the Grunts stay, 0x42A080
    writing no class. Back from a skirmish every side's kept nation is its
    team's (0x427116..0x42714D), Team Lard's 6. `mardySide` in
    `lib/game/mardyPigs.ts`, `afterSkirmish` in `lib/game/multiPlayerSetup.ts`;
    `unit/mardyPigs.spec.ts`.
- `[exe]` **The light** (0x42ACE0): UP and DOWN walk the four actions or the five
  pigs, each stopping at its ends, and never cross from one to the other; LEFT
  and RIGHT on a pig step its class COMMANDO, GUNNER, SCOUT, SAPPER, ORDERLY,
  GRUNT and round, with `Indu006` at 50 (0x42B7AD..0x42B85A), and do nothing on
  an action. Every move of the light is the kind's selection arm and its
  `click2` at 20 (0x427E95, `frontend/help-box.md`). `lib/game/sideRows.ts`;
  `unit/sideRows.spec.ts`.
- `[exe]` **SELECT on a pig** plays `Indu037` at 100 and opens the pig menu,
  record 32: RENAME (fetext 125) and SWAP POSITION (126), no PROMOTE
  (0x42BC83..0x42BCE5, `frontend/pig-menu.md`). A typed pig name marks its slot
  (0x42B118..0x42B15D) and CHANGE TEAM keeps it, but for the campaign's army
  after its stop ([campaign-lap.md](campaign-lap.md) § The stop). SWAP POSITION's second pick
  exchanges the two pigs whole, class included (0x42BCEA..0x42BD59).
  `ui/pigMenu.ts` (`SIDE_PIG_MENU`).
- `[exe]` **BACK** disarms an armed swap first (0x42D7EA); on a pig it puts the
  light on NEXT PLAYER (0x42DA14..0x42DA32); on an action it opens the side
  before's screen, the level chosen kept (0x42DA3A..0x42DA6C); from the first
  side it leaves for where the level was chosen (below). It is refused while
  the screen moves (`[0x512E48]`, 0x42D791..0x42D7A7), so a second press on its
  heels does nothing. ESC is the main menu; over the pig menu it closes the
  menu.
- `[exe]` **BACK from the first side's screen**, on one machine
  (0x42DA8F..0x42DAD2, `frontend/level-source-reset.md`): a level off a list
  goes back to that list, the cursor in it on the level; a generated one to
  RANDOM GENERATED LEVEL, the cursor in it on the item chosen, whichever it was
  — after a custom GENERATE too, not to CUSTOM LEVEL OPTIONS, whose rows keep
  their states. The code is on neither screen. Either way enters MULTI-PLAYER
  SELECT LEVEL, which makes the level source a listed one again (0x42D107), so
  what is chosen next is what plays: RANDOM a new code, CODE an empty entry
  (0x42CE6C..0x42CE9E), CUSTOM its options on the first row, a list its level as
  it is. The sides stay as they were dressed. A network game's host goes to the
  items instead ([network-screens.md](network-screens.md)). `backToGenerate` in
  `lib/game/levelSelect.ts`; `unit/levelSelect.spec.ts`,
  `e2e/001/generate-level.spec.ts`.
- `[exe]` **Between sides the whole screen leaves and comes in again**, its
  steam pair each way: the entry clears the record's standing flag (0x42D255),
  so NEXT PLAYER and BACK play the exit, put the next side on it, and come in
  again (`frontend/record-standing.md` § The record that leaves to come back).
- `[exe]` **An overlay closing does not run the record's entry**
  (0x42DC47..0x42DC4C): after RENAME TEAM or a pig's RENAME the light is where
  it was. `returning` in `ui/sideScreen.ts`. The remake's name entry is a view
  of its own, so the screen drives in again under the kept light, as the
  campaign's squad does after a rename.
- `[exe]` **What the screen draws** (`frontend/player-screen.md`): the campaign
  squad's arm, with the left column alone — five pigs on its panel and dial
  (0x41D8C9) — four option plates at tops 97, 153, 209 and 371 (0x41DA4D), the
  team's name as the title, each class's badge out of the record's own table
  with no stripes ([ranks.md](ranks.md)), and the lit pig's two arrows, `arws1`
  and `arws2` on script 1006 at x 148, y `74·row + 116`, either side of its badge
  (0x427F0E..0x427F4D, 0x41EDCA..0x41EE24). **The board** writes the lit pig's
  name, its class (fetext 482 + class) and its two counts, both 0 — a game of
  more teams than one always rolls back (0x482BC2..0x482BF0) — at tops 338, 355
  and 374, and nothing with an action lit (0x428916..0x428A8B). `ui/playerDraw.ts`,
  `ui/playerLayout.ts`, `ui/playerBoard.ts` (`sidePigRows`).
- `[exe]` **Only the swap-armed portrait breathes**: a pig's portrait swells
  only while its slot is the one SWAP POSITION armed (`[0x4C0C58]`, 0x42C812),
  and every other, the lit pig's included, is drawn at unity
  (0x41D356..0x41D363), so with nothing armed none breathes
  (`frontend/player-screen.md`, the paragraph on the swap-armed portrait).
  `breathes` in `lib/game/sideRows.ts`; `unit/sideRows.spec.ts`.
- `[gap]` **The name box and the portrait's backing are guesses**: the names
  stand in a box of the remake's, where the exe's is 0x42A560's, and the
  portrait lies on `backgr~1`, which only the record's enter arm reads, where
  the exe draws the nation's uniform picture (0x41B200)
  (`frontend/player-screen.md`; `ui/playerDraw.ts`):
  senyaak/pigs-of-worldwar#1364.

## The battle the sides field

- `[exe]` **Every side set up takes the field** and fields its slots 0, 1, …
  in order, `row − sides + 5` of them (0x4A6328), under the nation, names and
  classes its screen left (0x4A6390..0x4A64C3), the voice the slot's identity
  + 1 and the tongue its row's nation (`speech/pigs.md`), each pig on a
  random marker of its side ([turns.md](turns.md)). `mapSquads` in
  `lib/game/muster.ts`.
- `[exe]` **The machine plays the CPU sides and no other**: the side's human
  flag is the slot's, read by the battle's build alone (0x485A7F, 0x485C02). With
  A and B both PLAYER neither side is the computer's. `computer` in
  `ui/battle/open.ts`.
- `[exe]` **A computer side's spies start disguised**: the load's sweep hides
  every pig of a computer side that holds 55 HIDE and does not start inside
  (0x47D790, 0x47D7A6..0x47D7D2). A side left alone fields its SCOUT, record 20,
  which holds HIDE. `lib/game/engine.ts`; `unit/computerSideSweep.spec.ts`.
- `[exe]` **A computer side left alone is the loss**, end code 2
  (0x49675F..0x49676E): the music stops ([music.md](music.md)) and the results
  page leads nobody (0x47E50D..0x47E531). `endCodeOf` in
  `lib/game/endOfGame.ts`, `battleResults` in `lib/game/battleResults.ts`.
- `[exe]` **How many pigs a side fields is FIELD CONDITIONS' PIGS row less
  the sides plus 5** (0x450ABB..0x450ACD): four, three or two at NORMAL, one
  fewer at −1, one more at +1 ([field-conditions.md](field-conditions.md)).
  `pigsPerSide`; `unit/multiPlayerFielding.spec.ts`. The disguise's own defect
  is senyaak/pigs-of-worldwar#870.
