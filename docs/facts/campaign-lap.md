# The campaign after FINAL: the second lap, PRYING PIGS, the stop

What winning the last mission does to the army, every statement `[exe]`
`army/campaign-lap.md` in the disasm repo unless it says otherwise. The films
the step picks are [films.md](films.md); the save's fields are
[saves.md](saves.md).

## The step

- `[exe]` **Winning FINAL steps the position to 26, and only then does the
  campaign act** (0x450A23; `missionStep` in `lib/game/missionStep.ts`,
  `finishMission` in `lib/game/save.ts`):
  - **on the first lap with two or fewer fallen** the lap byte becomes 1 and
    the position 1, ESTU: no boot camp. Every pig is a Grunt again and the
    promotion points are 0; names, identities, faces, languages, missions and
    scores stay (0x450A35..0x450A56).
  - **on the first lap with three or more fallen** the campaign stops: the
    position stays 26, the lap byte 0, the points the debrief paid kept
    (0x450A63..0x450A6A, 0x484EFF). The team and side counts become 0.
  - **on a later lap, whatever the fallen**, the lap byte becomes 2 and the
    position 1, with the same Grunt and points writes (0x450A76..0x450A9B).
- `[exe]` **The fallen it counts** are the slots still carrying an order of
  death, all eight of them, when fewer than eight pigs stand; with eight up,
  none (0x4509C2..0x450A08). The order is written back from the battle for
  every pig that fought, −1 for one that stood (0x497A18..0x497A25), and a
  pig that gets up keeps it (0x4509F5). So a pig that fell in an earlier
  battle and has sat in reserve since is counted again, where the debrief
  counts five slots: a defect, built as the exe has it
  ([exe-fixes.md](exe-fixes.md); `endFallen`, `writeBack` in
  `lib/game/roster.ts`). The save keeps the order per pig, `deathOrder`.

## The squad's entry after a battle

- `[exe]` **After a battle of one player and after the PRYING PIGS show, the
  front end opens in mode 1** and runs two tests of the lap byte after the
  squad's own name compare, which its navigation runs (0x426F9A..0x4270FB;
  `lapEntry` in `lib/game/campaignLap.ts`, run by `enterSquad` in
  `lib/game/squadEntry.ts`). A LOAD goes to the squad without them.
  - **Lap 1 and the team not yet Team Lard**: the team becomes nation 6
    (0x427048), its name fetext 749, MARDY PIGS, and the sergeant says
    section 21's line 7, `SGEN2207`, with SPEECH on (0x427067..0x427097).
    Once: the next entry finds nation 6. The pigs wear Team Lard's uniform
    and face through the team; each keeps its identity, face and origin, so
    its voice and language. The next entry's compare then does nothing, the
    team being nation 6 already (0x42B2A9..0x42B2C4). A team that came round
    as NAUGHTY PIGS keeps the 99 points the compare had just given it
    ([menu.md](menu.md)).
  - **Lap 2**: the name becomes fetext 751, PRYING PIGS, on every entry
    (0x4270A2..0x4270E1), and a second compare raises the film show's flag
    (0x42B346; [films.md](films.md) § The PRYING PIGS show). From then on no
    mission of that army starts: a defect, built as the exe has it
    ([exe-fixes.md](exe-fixes.md)).

## Who the lap is against

- `[exe]` **Every paid win stamps the player's own nation over that
  position's enemy** (`SetOpponent` at 0x484F2E, from the debrief's accept),
  and the launch reads the enemy back off the same table (0x41A401). So the
  second lap's 25 missions are against the player's former nation, and its
  wins stamp nation 6 in turn. The training ground shows no debrief and is
  never stamped. `finishMission`; a version 7 save is stamped at the door
  ([saves.md](saves.md)).
- `[exe]` **FINAL on the lap**: IZZY keeps the launch's nation, the former
  one, and the ACE loop skips only nation 6, so the five ACEs are British,
  French, American, Russian and Japanese, never the German
  (0x41A5D4..0x41A633; `finalArmy` in `lib/game/finalArmy.ts`).
- `[exe]` **The lap's computer aims with no error and prices its air strikes
  from the first round**: the battle setup raises `[ai+0x509]` when the
  player's lap byte is above 0 (0x430A13..0x430A25), read at 0x446DF5,
  0x443864 and 0x4438D0 (`ai/aim-error.md` § The second lap). The remake
  carries it as `Game.secondLap`, set from the campaign's lap byte when the
  battle opens (`src/renderer/src/ui/battle/open.ts`), and hands it to the
  brain as `AiFacts.secondLap` ([computer-aim.md](computer-aim.md),
  [computer-plan.md](computer-plan.md)).

## The stop

- `[exe]` **After the stop's films the front end opens in mode 2, MULTI-PLAYER
  SELECT LEVEL, with no side** (0x47E823..0x47E82E, 0x427100..0x42721D): the
  side count is 0, so no side is built and the loading picture's grunt is
  not the player's own. The army is not saved: nothing on this path reaches
  SAVE TEAM, and a save from before FINAL plays FINAL again.
  `toStoppedLevelSelect` in `src/renderer/src/main.ts`, the rules in
  `lib/game/campaignStop.ts`.
- `[exe]` **The army stays as the battle left it, no DRAFT in it**: the last
  two to fall get up (0x4509EE..0x4509F5) and every other lost pig's slot is
  empty, the fill 0x4828A0 being mode 1's alone (0x426A16, 0x426FB1).
  `finishMission` in `lib/game/save.ts`.
- `[exe]` **One level of each list is lit and the cursor stays on it**:
  GRAVEYARD SHIFT, ICE-FLOW, BRIDGE THE GAP and, under DEATH MATCH, ICE-FLOW
  again. The column read for a count of 0 falls on the row's path
  (0x4283C8..0x428412, 0x429B19..0x429B39). `offered` in
  `lib/game/skirmishLevels.ts`.
- `[exe]` **That level or a generated one opens the PLAYER screen on the
  campaign's army alone**, and its last action reads START GAME
  (0x42CA96..0x42CAA6, 0x42A2C8..0x42A2E2, 0x428F18..0x428F58). With no PLAYER
  screen seen since MULTI-PLAYER was last entered, or since the start, the army
  is dealt anew as any new side is ([multi-player-setup.md](multi-player-setup.md)):
  classes, a random nation with its name, new names for the first five
  (0x42D130..0x42D216). Otherwise it stands as the campaign left it. Its
  promotion points become 0 either way (0x42D23E).
- `[exe]` **On that screen** an empty slot has the headstone of the kills count
  in its portrait's frame and no portrait, badge or name (0x42A63B..0x42A66C, 0x41D33A, 0x41D555), nothing on
  the board (0x428968) and no answer to SELECT but the click
  (0x42BC97..0x42BCA6, 0x42BCEA..0x42BCFF); a pig's two counts are its own
  missions and kills; no arrows blink beside the lit pig (0x427F0E..0x427F1D);
  CHANGE TEAM passes over the nations the last set-up's sides kept
  (0x42B914..0x42B92F). `ui/sideScreen.ts`.
- `[exe]` **The army kept as the campaign left it has classes no set-up gives**,
  and every class has its badge there ([ranks.md](ranks.md)). LEFT on a pig of
  a class CHANGE RANKS does not offer gives GRUNT, the last of the six
  (0x42B807..0x42B827). `stepRank` in `lib/game/multiPlayerSetup.ts`.
- `[gap]` RIGHT on such a pig reads past the exe's list of six, onto stack this
  path does not write, so the class it gives is not known. The remake gives
  COMMANDO, the first of the list.
- `[exe]` **A pig named by hand there is named anew by CHANGE TEAM**: the slot
  is marked only with more than one side in play (0x42B120..0x42B126). A mark
  the last set-up left still holds. `renameSetUpPig`.
- `[exe]` **START GAME ends the program**, whichever level it is: the
  multi-player loading picture comes up, its bar makes 15 of its 17 steps, and
  the exe faults (0x47E905..0x47E983, 0x45F25D..0x45F26A). A defect, built as
  the exe has it ([exe-fixes.md](exe-fixes.md)): `ui/stoppedLoad.ts` steps the
  bar, logs the line and quits. Two things are the remake's: a step lasts one
  drawn frame, and Windows' error box is not shown.
- `[exe]` **BACK on the level select asks ARE YOU SURE YOU WANT TO QUIT?**; YES
  is the MAIN MENU, and MULTI-PLAYER works as ever from there
  (0x42DB68..0x42DB85, 0x42CE22, 0x42CE2E).
- `[gap]` BACK from that PLAYER screen stores a side number of −1
  (0x42DA8F..0x42DA97), and what follows is not read (`army/campaign-lap.md`
  § Open). The remake goes back to the level select as from any side's screen.
- `[exe]` On the scanner the lap's pigs, skin 6, are the brown blips every Team
  Lard pig shows, and in the targeting view their crosses are blue
  ([exe-fixes.md](exe-fixes.md)).

## Not built here

- The squad screen's picture of the team's nation for nation 6 is
  senyaak/pigs-of-worldwar#1364's.

Specs: `unit/campaignLap.spec.ts`, `unit/campaignStop.spec.ts`, `unit/save.spec.ts`, `unit/films.spec.ts`,
`unit/finalArmy.spec.ts` (#706 R4), `unit/grunt.spec.ts` (#706 R3); in the
running build `e2e/002/campaign-lap.spec.ts`, FINAL won into the lap and
into the stop, and `e2e/001/campaign-stop.spec.ts`, the stop's screens.
