# The death match: the score game, its comeback and its end

A battle started under MULTI-PLAYER SELECT LEVEL's DEATH MATCH
([menu.md](menu.md)) with two players or more is the exe's score game. A pig
that dies in it comes back, and the battle ends on a target score. The score
itself, +2 a kill and −1 a loss, and the page the battle ends on are in
[debrief.md](debrief.md).

## The score game

- `[exe]` **A death match of two players or more is the score game, a game of
  one never is.** The battle's setup returns at once for one player and sets
  `[game+0x33D]` when the death match flag is set (0x430862, 0x43094A..
  0x430953; `damage/respawn.md` § When it runs). `scoreGameFor` in
  `lib/game/deathMatch.ts`, carried by `Game.scoreGame` from `ui/battle/open.ts`;
  `unit/deathMatch.spec.ts`.
- `[exe]` **The target is FIELD CONDITIONS' DEATHMATCH LIMIT: 3, 4, 5, 6, 7, 8,
  9, 10 or 20**, 5 at the row a game starts on (0x43095A..0x4309A6, 0x41AA7D;
  `frontend/custom-level-options.md` row 2). `deathMatchTarget`,
  `DEFAULT_DEATH_MATCH_ROW`.
- `[gap]` **Every death match plays to 5**: the screen that moves the row is
  senyaak/pigs-of-worldwar#695.

## The end

- `[exe]` **The battle ends at the handover once a side's score has reached
  the target**, and on nothing else: who is left on the field is never asked
  (0x4966EA..0x49672C; `turns/notes.md` § The game ends at the handover). The
  end code is 1, the emptied game's, so the results name no leader and no
  music plays (0x47E50D..0x47E531; [music.md](music.md)). `targetReached`;
  `lib/game/battle/handover.ts`; `unit/respawn.spec.ts`.

## The comeback

- `[exe]` **A dead pig is gone until the next player's turn, then drops in by
  aeroplane and canopy at one of its side's spawn points**, 2624 over the
  ground: the respawn leaves it 0x40 over it and the arrival lifts it 0xA00
  (0x467220, 0x46767A, 0x467702, 0x467820; `damage/respawn.md`,
  `parachute/drop-heights.md` § The arrival). The death dispatcher calls the
  respawn last of all, after the pig's command (0x468B0A..0x468B29).
  `lib/game/respawn.ts`, `Game.standBy`, `dropIn.arrive`; `unit/respawn.spec.ts`.
- `[exe]` **It comes back on its record's full health, or one point once
  SUDDEN DEATH's round has come**, with its family's kit and nothing it picked
  up, not winded, poisoned, frozen or disguised, its hand empty. Its kills,
  damage dealt, best turn and medals stay (0x4672D7..0x46749B, 0x467570,
  0x467595). `respawnHealth`; `unit/deathMatch.spec.ts`,
  `unit/respawn.spec.ts`.
- `[gap]` **SUDDEN DEATH is always OFF**: its row is
  senyaak/pigs-of-worldwar#695, and the battle passes `SUDDEN_DEATH_OFF`.
- `[exe]` **The point is its side's**: every player's marker in file order,
  sides 2 and 3 folded onto 0 and 1 in a game of two (0x4A5F4F..0x4A604D;
  `objects/multi-player-fielding.md`). Up to ten draws find one not taken; with
  no other pig's box on it, the pig stands there facing the marker's own yaw,
  else 0x180 off the first other free point, or off point 0. A point is taken
  until its pig is down (0x4995F0, 0x46784B; `damage/respawn.md` § The spawn
  picker). `lib/game/respawnPoints.ts`; `unit/respawnPoints.spec.ts`.
- `[exe]` **A pig waiting to come back can be handed the turn**: in the score
  game neither `Team::NextPig` nor `Pig::CanTakeTurn` passes over state 1, and
  the walker lets it in at the top of that turn (0x4993CB..0x4993ED,
  0x46A7CB..0x46A7DE, 0x48FBB9). `Game.sitsOut`; `unit/respawn.spec.ts`.
- `[exe]` **A land death leaves no boots**; its crates still spill (0x468525..
  0x468533). `lib/game/corpses.ts`; `unit/deathSpill.spec.ts`,
  `unit/respawn.spec.ts`.
- `[exe]` **The computer's skip-turn ladder is shut** (0x496EB7).
  `lib/game/skipLadder.ts`; `unit/skipLadder.spec.ts`.
- `[exe]` **Every comeback drops the bar with its strength strip and every
  team's score at the top left** (0x45EC50 at 0x4677F1..0x467803;
  `turns/strength-strip.md`): [strength-strip.md](strength-strip.md).

## The sergeant

- `[exe]` **The win or lose value weighs the score first**: ahead of every
  other side on score is winning, behind every other losing; health settles
  only a tie at the end it ties (0x4986E7..0x49885F; `turns/win-or-lose.md`).
  A side's health leaves out its pigs off the field (0x4991BB). He speaks at a
  turn's end with no foe on the map (0x4984AA..0x4984B2). `scoreWinOrLose`,
  `lib/game/battle/sargeBeat.ts`, `lib/game/battle/sargeMultiplayer.ts`;
  `unit/deathMatch.spec.ts`, `unit/sargeMultiplayer.spec.ts`.
