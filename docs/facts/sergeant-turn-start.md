# The sergeant at the top of a turn

One arm of the exe decides what the sergeant says as a turn starts
(0x497F80, called once a turn from `Game::NextTurn` at 0x48FBC0): first the
two hints, then the goad. Read whole in `turns/sarge-turn-start.md`. The
section numbers are the builder's argument; the file is one higher
(`lib/game/sergeant.ts`, `sargeFile`).

- **He speaks at the handover, before the turn's own opening**, and over whatever
  is coming down for the turn. The battle's first turn has no remark: START OF
  GAME goes to its card by itself (0x490CF9..0x490DF5). `startTurn` in
  `lib/game/battle/handover.ts`; `unit/sargeOpening.spec.ts`. `[exe]`

- **His hint or his goad takes the turn's opening away**: the acting pig plays no
  opening clip and says no opening line (0x48FBC7 jumps 0x48FC02), and its line's
  rotation stays where it was. The card, the clock's tick and the rest of the turn
  are as on any other. `opens` on the `turnBegan` event;
  `unit/sargeOpening.spec.ts`. `[exe]`

- **Not on a turn that opens on a drop.** The card and the opening come as the drop
  ends, once he is silent, whether he spoke or not (0x49118A..0x4911F8,
  0x491234). `arrivalBeat`; `unit/sargeOpening.spec.ts`. `[exe]`

- **Nor in a game of more than one player**: there the opening plays under his
  praise, a computer's sting too (0x4982D2, 0x4982D9), an oversight listed in
  [exe-fixes.md](exe-fixes.md). Only a human pig's spoken line is not heard: no
  pig speaks over him ([pig-voices.md](pig-voices.md)). `[exe]`

- **Nothing of it on the training ground, over the computer's turn, or in a
  game of more than one player.** The arm leaves on `[game+0x329]` (0x497F96),
  wants the acting side to be kind 0, the human at this machine (0x498009;
  kind 2 is the computer, `army/team-kind.md`), and sends a game of more than
  one player to an arm of its own (0x497FF6). `[exe]`

- **The hints wait for the enemy's LAST pig.** They are looked at only when
  the computer's first side in the team list has exactly one pig still on the
  map and at least one gone (0x498043, 0x498053) — a pig is gone once its
  death has played out, the exe's state 8 (`Pig.gone`, 0x468232).
  `lib/game/battle/hintField.ts`. `[exe]`

- **File 11, "there may be things lying about, medals included"**, section 10:
  said the first time something on the map still carries a command that pays a
  medal — opcode 2, made when its object is finished, or opcode 8, made when
  its pig reaches the drop point — not yet run (0x498090..0x4980C1,
  0x4980E2). A pig carrying its marker's command counts only while it is on
  the map, not inside a vehicle or a building. `[exe]`

- **File 12, "collect medals or you will not be promoted"**, section 11: said
  the first time a PROPOINT lies on the map, when file 11 is not said
  (0x49805C..0x49808E, 0x498114). `[exe]`

- **Each first time comes once a battle; after it, one turn in four.** The
  latches `[game+0x53A]` and `[game+0x53B]` are cleared only by the game's
  constructor (0x48F408, 0x48F40E). With no first time owed, `rand() & 3`
  nought says file 11 again while its gate holds, else file 12 while its own
  does (0x498129..0x498152). Each line is rolled from 1..8 (0x4980DC).
  `lib/game/sergeant.ts`, `sargeHint`; `unit/sergeant.spec.ts`,
  `unit/sargeHints.spec.ts`. `[exe]`

- **A hint said is the turn's one remark**: the goad is not looked at
  (0x498166). `lib/game/battle/handover.ts`, `hintOrGoad`. `[exe]`

- **Not a word of the arm with SPEECH off, or while he is still talking.**
  Two gates leave the whole arm before anything is looked at or rolled: the
  sound manager's byte `[[0x51BBD4]+0x18]` clear (0x497FCE), which is the
  pause menu's SPEECH switch (written 0 at 0x4923E1 and 1 at 0x492529,
  `frontend/escape-and-pause.md`), and a line of his still playing
  (`0x43BB10() == 3`, 0x497FDC). Neither hint nor its latch, nor the goad: a
  hint owed waits for a turn he is quiet at. The renderer hands both to the
  rules once a frame (`setSpeechOn`, `setSargeSpeaking`);
  `lib/game/battle/handover.ts`, `remarkTakesOpening`; `unit/sargeHints.spec.ts`.
  `[exe]`

- **Nor for a side with no pig on the map** (0x497FBD): the whole arm leaves
  at once. `[exe]`

- **The goad is about the player's own side, over the player's own turn**: file
  04 (section 3) when he leads on health, file 02 (section 1) when he trails.
  Both are strict: ahead of every other side, or behind every other
  (0x498174, 0x498201; `winOrLose`). `lib/game/sergeant.ts`,
  `sargeAtTurnStart`; `unit/sargeGoad.spec.ts`. `[exe]`

- **File 04 also wants the enemy nearly beaten**: the computer's first side
  with two pigs or fewer on the map and at least one gone (0x498190,
  0x4981A0). **File 02 wants three or more of the player's own gone**
  (0x498215), and asks nothing about the enemy. A pig still dying, or waiting
  off the field, counts as on the map in both. `[exe]`

- **One turn in four, each file's eight lines in turn.** `rand() & 3` nought
  (0x4981AE, 0x498223), drawn only once the counts are met; the line's byte
  steps after it is said and goes back to 1 past eight (0x4981D1, 0x498246).
  `[exe]`
