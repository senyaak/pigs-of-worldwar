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
  `toLevelSelectStopped` in `src/renderer/src/main.ts`.
- `[gap]` **What a level picked there does** is not read (`army/campaign-lap.md`
  § Open; the read is senyaak/pigs-disasm#963). The remake opens no side screen for it and stays on the level
  select, with a warning in the console.

## Not built here

- On the scanner the lap's pigs, skin 6, are the brown blips every Team Lard
  pig shows ([exe-fixes.md](exe-fixes.md)); the blue flag over each in the air
  strike's view is not drawn for any team, senyaak/pigs-of-worldwar#1381.
- The drafts a Team Lard army takes on the lap, their rows and origins, are
  senyaak/pigs-of-worldwar#1382's.
- The squad screen's picture of the team's nation for nation 6 is
  senyaak/pigs-of-worldwar#1364's.

Specs: `unit/campaignLap.spec.ts`, `unit/save.spec.ts`, `unit/films.spec.ts`,
`unit/finalArmy.spec.ts` (#706 R4), `unit/grunt.spec.ts` (#706 R3); in the
running build `e2e/002/campaign-lap.spec.ts`, FINAL won into the lap and
into the stop.
