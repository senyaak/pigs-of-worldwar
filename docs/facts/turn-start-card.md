# What ends the card at the top of a turn

GET READY stands while the exe is in mode 4, START OF TURN, before the turn's
clock starts. Read whole in `turns/start-waits.md` (0x4910AB..0x4913B0). What the
turn brings its pig once the card is over is in [turns.md](turns.md).

- **A key ends it once it has stood for more than half a second.** At 50
  hundredths or under no key is looked at (0x4912D7); one let go before that is
  dropped, not kept. `lib/game/game.ts`, `TURN_START_FLOOR_SECONDS`;
  `unit/turnStartCard.spec.ts`. `[exe]`

- **With no key it ends by itself after 998 hundredths** (0x4912EE).
  `TURN_START_SECONDS`. `[exe]`

- **Neither ends it while a line of the sergeant's plays** (0x491300..0x491308),
  on any side's turn, the computer's included. When his line is over it takes a
  key, or ends at once if the time-out is already past. A pig's own line and the
  training instructor's do not hold it (0x43BB75, 0x43BB67,
  `speech/sarge-builder.md`), nor does anything with SPEECH off, when he has no
  line. `lib/game/battle/turnStart.ts`; `unit/turnStartCard.spec.ts`. `[exe]`
  `[gap]` Ours still starts his line about a made crate with SPEECH off,
  unheard, and the card waits it out (senyaak/pigs-of-worldwar#1743).

- **His line is up from the moment it is asked for until the one last asked for
  is over**: the exe has one current line, cut by the next one (0x43BAAD,
  0x43BAEF; 0x43BB10 looks at that one alone). One cut, failed, or stopped by
  SPEECH, an aborted mission or the battle's end is up for nobody, its file still
  loading or not. `audio/sarge.ts`; `unit/sargeLineUp.spec.ts`. `[exe]`

- **In a network battle he never holds it**: SPEECH is off at every machine for
  the whole of it ([network-battle.md](network-battle.md) § The sound). `[exe]`
  Ours asks the acting machine's flag, carried with its frames, so the card
  would end on the same step everywhere even with a line playing at one machine;
  `unit/networkLink.spec.ts`.

- **The computer answers the card after a second and a half** (0x44159F).
  `lib/game/ai.ts`, `AI_START_SECONDS`. `[exe]`
