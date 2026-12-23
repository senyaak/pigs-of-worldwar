# The sergeant in a game of more than one player

A game for more than one player — `[0x5206F0]` above 1, the MULTI-PLAYER
screen's count (`ui/multiPlayer.ts`, `Game.playerCount`) — has lines of its
own: the "hurry up" pool as the turn clock runs down, and praise and
commiseration in the acting side's own nation's file. Read whole in
`turns/sarge-multiplayer.md`. Section numbers are the builder's argument; the
file is one higher (`lib/game/sergeant.ts`, `sargeFile`). The rules are
`lib/game/sargeMultiplayer.ts`, fed by `lib/game/battle/sargeMultiplayer.ts`;
`unit/sargeMultiplayer.spec.ts`.

- **None of it asks whose turn it is.** The three arms have no kind test, so
  a computer's side hears them too (0x4915CF, 0x498276, 0x4984AA). `[exe]`

- **The clock's line: files 13 and 14, between ten and six seconds left.**
  Said once a turn, on a turn longer than 15 seconds, with more than 6 and
  less than 10 seconds left, both ends open (0x4915FC, 0x491621, 0x49162A);
  not on the training ground, while the fire gauge charges, while the clock is
  held, or while a line of his still plays. In ordinary play the block runs
  every step; with the skill menu up (mode 10) one step in eight, `rand() & 7`
  drawn ahead of every gate but the training ground's (0x491753). It is said in
  no other mode, so not over the gesture of 53 MEDIC or 55 HIDE or the wait
  after it, where the clock runs on ([turns.md](turns.md)). The
  renderer tells the rules whether the menu is up (`setSkillMenu`). `[exe]`

- **The sixteen come round in order over the battle.** Section 12, its line
  `[game+0x540]` passed whole and spilling past eight into file 14; seeded 1
  by the game's constructor (0x48F430) and back to 1 past 16 (0x491687).
  `[exe]`

- **With SPEECH off the turn's clock line is spent in silence.** The block
  does not ask; the builder refuses (0x43B856..0x43B86B), and the pool steps
  and the turn latches all the same. `[exe]`

- **The nation's file is 15 + the acting pig's SKIN**: 15 British,
  16 American, 17 French, 18 German, 19 Russian, 20 Japanese, 21 Lard
  (section 14 + `[pig+0x1E4]`, 0x4982A1; [nations.md](nations.md) for the
  skin). Lines 1..4 are praise and 5..8 commiseration, each side keeping its
  own place in each: seeded 1 and 5 with the side (0x498C97, 0x498CA4), back
  to 1 past 4 and to 5 past 8. `[exe]`

- **At the top of a turn, praise for the side ahead, one turn in eight**
  (0x498276, 0x498280), in place of the hints and the goad
  ([sergeant-turn-start.md](sergeant-turn-start.md)), under the same gates
  over the routine. A turn that opened with it has no remark at its end:
  the praise raises the end-of-turn byte `[game+0x538]` (0x4982D2), which
  the handover lowers (0x48F759). `lib/game/battle/handover.ts`,
  `announceTurn`. `[exe]`

- **At the end of a turn, praise or commiseration** (0x4984AA), while another
  side still has a pig on the map — a pig whose death is still playing
  counts — and not on the training ground (0x498331), nor with SPEECH off or
  while he still talks, the gates of every game
  ([sergeant-turn-end.md](sergeant-turn-end.md)):
  - the side ahead on health is praised for a foe killed, else one turn in
    four for a foe left hurt this turn under 20 points;
  - the side behind is commiserated when it killed none and lost a pig of
    its own on dry ground, else one turn in four when no foe was left hurt
    that way — lost anything or not;
  - the pig that took the turn reacts while he speaks, kind 15 for the praise
    and 16 for the commiseration ([animation.md](animation.md); 0x49790B).

  `lib/game/battle/sargeBeat.ts`, `beginSarge`. `[exe]`

- **What the end-of-turn arm counts is the turn-end pass's.** A foe hurt and
  under 20 points is the pass stopping on a living pig it found with damage
  taken this turn (`[pig+0x1AC]`, `[pig+0x4C]` < 0xA00; 0x49771E, 0x49784A);
  an own pig lost "on dry ground" is one the pass found dying (0x4977DF).
  A corpse that ends in the water is never found: it marks itself
  (0x46F60D), whatever killed it; nor is an overkill or a crushed pig, which
  never lies dying (`damage/dying-body.md`, `damage/remains.md`). The battle
  keeps the pigs hurt this turn, and counts an own corpse when its dying
  starts on dry ground — the remake's mark, the `dying` event with `wet`
  false (`BattleState.passTally`, `lib/game/battle/listeners.ts`). `[exe]`

- `[gap]` **A corpse still lying in state 7 when the pass walks** is counted
  by the exe as a wounded pig (0x497734 → 0x49784A); the remake counts only
  the living. Whether a corpse is ever still in state 7 by then is open in
  `turns/sarge-multiplayer.md`, to be read in senyaak/pigs-disasm#542.
