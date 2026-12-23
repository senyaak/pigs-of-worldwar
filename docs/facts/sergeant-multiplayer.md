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
  - the side behind is commiserated when it killed none and lost pigs of its
    own BOTH ways, one that died on dry ground and one at a death site: in the
    water, blown apart, crushed, past the map's edge or with no shore in reach
    (0x498571..0x498581). Deaths of one kind alone, however many, are not
    enough: then, as with nothing lost, it is one turn in four when no foe was
    left hurt that way (0x498583..0x498593);
  - a side whose poisoned pig dies as its turn comes is judged with older deaths
    still counted, so it can be praised for a pig of its own or commiserated for one
    of the other side's ([sergeant-turn-end.md](sergeant-turn-end.md));
  - the pig that took the turn reacts while he speaks, kind 15 for the praise
    and 16 for the commiseration ([animation.md](animation.md); 0x49790B).

  `lib/game/battle/sargeBeat.ts`, `beginSarge`. `[exe]`

- **What the end-of-turn arm counts: the turn-end pass's finds, and the deaths at
  the death sites.** A foe hurt and under 20 points is the pass stopping on a
  living pig it found with damage taken since the last pass (`[pig+0x1AC]`,
  `[pig+0x4C]` < 0xA00; 0x49771E, 0x49784A), whatever dealt it, the water's bite
  too (0x467B53, 0x4700FF; `unit/waterHurt.spec.ts`); a pig lost on dry ground is one the
  pass found dying, `[0x537F08]` for a foe and `[0x537F0C]` for one of the acting
  side's own (0x4977D2, 0x4977DF). A corpse that ends in the water is never found:
  it marks itself and steps the death sites' own counts, `[0x537F14]` and
  `[0x537F18]` (0x46F5FD, 0x46F605, 0x46F60D), whatever killed it; so do an
  overkill, a crushed pig, one past the edge and one with no shore, which never
  lie dying (0x467CFE, 0x46D88D, 0x46D064, 0x473105; `damage/dying-body.md`,
  `damage/remains.md`). One death is in one of the counts. `TurnTally` in
  `lib/game/sergeant.ts`: `found` and `wounded` counted by `turnEndPass`
  (`lib/game/battle/hurtWatch.ts`), `sites` by `lib/game/battle/listeners.ts`. The
  one-player arm reads the same counts and asks either kind (0x498442..0x498452;
  [sergeant-turn-end.md](sergeant-turn-end.md)), and when each is cleared is there
  too. `[exe]`

- **A corpse is never counted as a wounded pig.** The pass would take a pig in
  state 7, its dying clip on, for one (0x497734 → 0x49784A), and no wait lets it
  run while there is one: the clip holds the busy flag (0x46FA64), which the
  waits before the pass ask first (0x495288, 0x49537E; `turns/pass-state-7.md`).
  The remake counts only the living. `[exe]`
