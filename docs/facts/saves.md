# Saves

- **An older save is brought up to the current version at the door**, one
  version a step, before anything is checked (`upgrade` in
  `src/lib/game/save.ts`), so nothing after `parse` meets an old shape. Version
  3 added each pig's voice rotations ([pig-voices.md](pig-voices.md)); a
  version 2 file reads with every pig's at nought, which is what a version 2
  build had opened every mission on. Version 4 added `careerChosen`, whether
  the team has ever chosen a career, the exe's `[team+4]` bit 0 (`[exe]`
  `frontend/help-box.md` § The hint, 0x42C63F..0x42C644): a version 3 file
  reads as yes when a pig of its squad, or of a finished mission's record,
  wears a rank, which only a career's choice gives. One that lost every such
  pig, with no record of them, reads as no and may hear the promotion hint
  ([sergeant-promotion-hint.md](sergeant-promotion-hint.md)). Version 5 added the
  army's sound and keys, below. Version 6 added each pig's `lossMark`, the
  loss page's 1 an EDIT SQUAD leaves in the slot, which the exe's save
  carries because SAVE TEAM writes the record whole (`[exe]`
  `debrief/edit-squad.md` § What the save holds, 0x42C414..0x42C41B,
  0x42C425; [debrief.md](debrief.md)): a version 5 file reads with every pig
  unmarked, as a version 5 build never marked one. Version 7 added each
  pig's `face`, the portrait of its name's row, and `origin`, the row's
  nation, whose tongue it speaks (`[exe]` `frontend/mardy-pigs.md` § The
  pigs, the roster slot's `+0x3C` and `[slot+3]`), in its squad slot and in a
  mission's record: a Team Lard pig's differ from its identity and its team's
  nation. A version 6 file reads with every pig's face its identity and its
  origin the team's nation, the only rows a version 6 build fielded
  (0x4D3040). A saved nation may be 6, Team Lard. Version 8 added the team's
  `lap`, the lap byte `+0x54`, and each pig's `deathOrder`, the order of
  death its slot keeps, `+0x2C` (`[exe]` `army/campaign-lap.md` § 1;
  [campaign-lap.md](campaign-lap.md)). A version 7 file reads on the first
  lap with every pig's order −1, which is all a version 7 build could know:
  it cleared a pig's order when it got up. A version 7 build also kept the
  roll at each position won, where the debrief stamps the player's own
  nation (0x484F2E): every paid win behind the file's position is stamped at
  the door. Version 1 has no way up:
  its medal count cannot be turned back into medals. Specs:
  `unit/save.spec.ts`, `unit/armySettings.spec.ts`, `unit/editSquad.spec.ts`.

- `[exe]` **A save keeps no record of each mission's medals or squad.** The
  team record holds none (`army/notes.md` § Header, +0x00..+0x6F): a win
  steps the position and pays its award once, at the debrief's SPACE
  (0x484EC5..0x484F3D, `debrief/close-keys.md`), and there is no replay to
  bank against (`frontend/cheat-mission-select.md`). The remake's own
  `medals` and `fought`, kept for the replay #703 removed, are dropped at the
  door with no version step, so a file that carries them reads with
  everything else as it was (`parse` in `src/lib/game/save.ts`). Specs:
  `unit/save.spec.ts` (#703), `unit/campaign.spec.ts` (#703 R3).

- `[deliberate]` **A save is REPAIRED at the parser, never downstream.**
  `parse` fills a short enemy table and defaults a missing `tutorial`, so
  nothing after it has to wonder. The rule was bought: a campaign begun before
  the enemies were drawn at birth saved `enemies: []`, which passed every
  check — `every` over nothing is true — and the pig map then painted all 25
  territories the brown "nobody". Play asked how a save could break a screen,
  and the answer is that it should not be able to: a file describing a
  campaign that cannot exist must not get past `parse`. Repairs there are
  SEEDED off the save itself, so they are pure and a file reads the same twice.

- `[exe]` **An army is kept only when SAVE TEAM saves it.** The exe has no
  autosave: the one writer of `savearmy0..7` is SAVE ARMY's SELECT (0x42C399,
  the write at 0x42C41B), and neither a new team nor a mission's end touches
  the disk (`army/notes.md`, 0x42C3E7). So a campaign left without it is gone,
  back to the last save. The remake's one writer is `saveTo` in
  `src/renderer/src/campaign.ts`; specs `unit/campaign.spec.ts`,
  `e2e/001/saveArmy.spec.ts`.

- `[exe]` **SAVE ARMY is record 21, LOAD GAME's screen over the same eight
  files** (`frontend/load-save.md`), opened by SAVE TEAM, the squad's second
  action. What differs is four things:
  - **The light goes to every slot.** LOAD GAME's steps over the empty ones
    and, opening on one, goes down to the next full one; both are asked of its
    kind alone (0x42A749, 0x42A8BD, 0x4277A1). Either screen opens on the
    first slot (0x42DD97).
  - **SELECT writes over the lit slot and asks nothing**, whatever is in it,
    and the squad comes back (0x42C399). The exe never looks at how the write
    went; the remake reports one that failed on the strip and goes back to the
    squad too ([failures.md](failures.md)).
  - **The title** is fetext 79.
  - **ESC asks REALLY QUIT?** (0x47ECEA), whose NO leads to the squad and not
    back to the slots (0x42DB17..0x42DB40).

  `ui/slotScreen.ts` draws both, `lib/game/saveSlots.ts` is the light and the
  press; specs `unit/saveSlots.spec.ts`, `e2e/001/saveArmy.spec.ts`.

- `[exe]` **A slot that cannot be read is an empty slot.** The scan as either
  screen opens marks a missing file and a file whose nation is above 6 the
  same (0x42D3E3, 0x42D36A), and both draw `---`. So SAVE ARMY writes over
  such a file like over any other. The remake's files are its own JSON, so
  what cannot be read is what `parse` refuses; the main process reports it as
  well (`src/main/saves.ts`).

- `[exe]` **The army's sound and its keys are in its file.** The team's record
  holds SFX, MASTER, VOICES and MODE at `+8..+0xC`
  (`army/header-fields.md`), the sixteen keys at `+0x0E` and the sixteen pad
  buttons at `+0x2E` (`frontend/control-bindings.md`), and the whole record is
  the file. `lib/game/armySettings.ts`; version 5 of the remake's file added
  them, and an older one reads with what a team gets where no engine hands it
  levels: 10, 10, on, STEREO (0x482322..0x48232E), and the default bindings.
  - **The bindings in force go into the team as it is saved**
    (0x42C39F..0x42C3C8) and come back into force on LOAD, unless something
    was rebound since the program started: then the saved ones are lost, a
    defect ([exe-fixes.md](exe-fixes.md)).
  - **A LOAD gives the army its sound and leaves the engine alone**: VOLUME
    CONTROL shows the saved levels at once, and they are heard from the next
    battle's start (0x4307B0 at 0x47E2B2), or each from the next step of its
    own row on VOLUME CONTROL.
    A new team takes the engine's levels, divided by ten
    (0x4822C6..0x48231B): 8 and 8 at the program's start, and lower after a
    battle ([menu.md](menu.md), VOLUME CONTROL). So does the army at a
    battle's end, so what the pause menu set is kept (0x430A40 at 0x47E5A3); a
    network battle's end is [network-battle.md](network-battle.md) § The voices.
    `audio/armySound.ts`.
