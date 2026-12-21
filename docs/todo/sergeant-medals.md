# The sergeant: what is still open

All 22 of his files have their moment read out of the exe, and every one a
campaign or a game of more than one player reaches is built. What each is,
and what it says, is printed by `pow.sarge.list()` (`SARGE_CATEGORIES` in
`src/renderer/src/audio/sarge.ts`); the rules are in
[../facts/objectives.md](../facts/objectives.md) (05..10),
[../facts/sergeant-turn-start.md](../facts/sergeant-turn-start.md) (02, 04,
11, 12),
[../facts/sergeant-multiplayer.md](../facts/sergeant-multiplayer.md) (13..21)
and [../facts/sergeant-promotion-hint.md](../facts/sergeant-promotion-hint.md)
(22, whose line 7 is the MARDY PIGS campaign's,
[../facts/campaign-lap.md](../facts/campaign-lap.md)). Two things are left:

- **02 and 04 do not follow the exe's arm yet**: the files are the wrong way
  round, and the count gates and the training and multiplayer exits are
  missing, written as a `[gap]` in
  [../facts/sergeant-turn-start.md](../facts/sergeant-turn-start.md).
- **A medal TAKEN BACK (08) is not subtracted from the debrief's award**, a
  `[gap]` in [../facts/objectives.md](../facts/objectives.md): the remake
  pays the special bonus off the PROPOINTs picked up, each named by its map
  record, where the exe adds the pigs' signed tallies, and a take-back has no
  record to name (senyaak/pigs-of-worldwar#732).
