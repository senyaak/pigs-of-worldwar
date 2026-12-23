# The sergeant at the end of a turn

One routine of the exe decides what the sergeant says as a turn ends
(0x498310, asked by the turn-end pass at 0x49787E once nobody hurt is left to
look at). Read in `turns/turn-end-arm.md` and `turns/sarge-multiplayer.md`
§ The end of a turn. This is its head, which every game goes through, and the
arm of a one-player game; the arm of a game of more than one player is in
[sergeant-multiplayer.md](sergeant-multiplayer.md). The section numbers are the
builder's argument; the file is one higher (`lib/game/sergeant.ts`,
`sargeFile`).

- **Not a word with SPEECH off, or while a line of his still plays.** The sound
  manager's byte `[[0x51BBD4]+0x18]` clear (0x498356), which is the pause menu's
  SPEECH switch, and `0x43BB10() == 3` (0x498393) both leave the routine before
  the split by players, so nothing is rolled and no line is used up: the next
  remark earned is the one this would have been. Both are asked as the turn
  ends, not remembered. `lib/game/battle/sargeBeat.ts`, `beginSarge`;
  `unit/sargeTurnEnd.spec.ts`. `[exe]`

- **A turn without a remark goes straight to the next one.** The routine answers
  0 and the pass calls `Game::NextTurn` itself (0x4978A3..0x4978B1): the camera
  is not brought back to the pig that took the turn, the pig does not react, and
  there is no wait for him. `lib/game/battle/hurtWatch.ts`, `turnEndPass`;
  `unit/sargeTurnEnd.spec.ts`. `[exe]`

- **SPEECH turned off while he says it ends it there.** The pause cuts the line
  (0x4923E1..0x492406, `anim/pause-sound.md`), the turn's wait for it is over,
  and turning SPEECH on again brings nothing back: one remark a turn (0x498325).
  `lib/game/battle/sargeBeat.ts`, `sargeBeat`; `unit/sargeTurnEnd.spec.ts`.
  `[exe]`

- **The counts are cleared at two moments, not one.** What the turn-end pass
  counted goes as soon as the remark has been asked for, said or not
  (0x497885..0x49789D). The deaths at the death sites go, with the rest, when a turn
  that is PLAYED begins: the frame after its START OF TURN card, ahead of the
  per-turn pass (0x48FD92..0x48FDBC; under SELECT PIG and on the battle's first turn
  too). So a death at a death site under his line, under a card or in a lost turn is
  no part of the next turn played. The poison's victim of a lost turn, left on LAND,
  is: that turn's pass finds it and counts it (0x49772F, 0x4977C8..0x4977DF).
  `lib/game/battle/sargeBeat.ts`, `beginSarge`; `lib/game/battle/turnPass.ts`,
  `newTurnBeat`; `unit/sargeCounts.spec.ts`. `[exe]`

- **A turn missed or lost clears none of the site deaths.** A turn missed has the
  block's flag lowered at the handover (0x48F90A) and a turn lost never has it raised
  (0x48F837), however many come in a row. So a pig the poison kills as its turn comes
  is remarked on with every site death since the last played turn began, each on the
  side it was counted on then:
  - With more than one player its side, behind and with no foe dead, is commiserated
    for certain when the OTHER side lost a pig at a death site in its own turn and
    the poisoned pig died on dry ground. In water it is one turn in four: the corpse
    is a site death itself, and the pass finds none (0x46F5FD).
  - A pig of its own killed at a site in the other side's turn counts as a foe.
    Ahead, the side is praised for it (0x4984C4; one player, 0x4983D1); behind, it
    shuts the certain commiseration (0x49855F). It is a defect of the exe's
    ([exe-fixes.md](exe-fixes.md)).
  - Under SELECT PIG there is no missed turn, and the counts are cleared before the
    pick (0x48FE61).

  `lib/game/sergeant.ts`, `TurnTally`; `unit/sargeCounts.spec.ts`. `[exe]`

- **One player: praise for a kill while ahead, file 03, and commiseration for a
  loss while behind, file 01.** Ahead and behind are the side's total health
  against every other side's (0x4983CD, 0x498439; `winOrLose`), a kill from
  behind or a loss from in front is met with silence, and each file's eight
  lines come round in turn (0x498402, 0x498473). `lib/game/sergeant.ts`,
  `sargeAfterTurn`; `unit/sergeant.spec.ts`. The pig that took the turn reacts while he speaks
  ([animation.md](animation.md)). `[exe]`

- **Over a computer's turn in a one-player game: silence, and no line used up.**
  The arm asks whose turn it is before it looks at who died and before a file's
  counter steps (0x4983BA..0x4983C7, ahead of 0x498402 and 0x498473), so the next
  line the player earns is the one after the last the player heard. The arm rolls
  nothing, on any turn. `lib/game/battle/sargeBeat.ts`, `beginSarge`;
  `unit/sargeTurnEnd.spec.ts`. In a game of more than one player a computer's side
  is remarked on like any other
  ([sergeant-multiplayer.md](sergeant-multiplayer.md)). `[exe]`

- `[gap]` **Three more gates of the one-player remark are not asked.** The exe
  says nothing on the training ground (0x498331), with the acting side down to
  no pig on the map (0x498343), or with no other side left on it (0x4983B2): the
  kill that wins a battle has no remark. The remake asks the three only in a game
  of more than one player. senyaak/pigs-of-worldwar#1606.

- `[gap]` **The turn's end does not wait for a line of his already playing.** In
  the exe the wait before the pass holds until it is over
  (0x4952EC..0x495303, `turns/aftermath.md`), so the remark comes after it. The
  remake's wait asks nothing about him (`settling`,
  `lib/game/battle/waits.ts`), so a line that outlasts the wait costs the turn
  its remark. senyaak/pigs-of-worldwar#1607.
