# The promotion point turns and bobs, and never stops

`objects/pickup-height.md` § The height and § The medal's count is the arm's alone,
`movement/turned-bodies.md` § The other classes, in the disasm repo.
`lib/game/medalSpins.ts`; specs `unit/medalSpins.spec.ts`, `e2e/002/medal-spins.spec.ts`.

- `[exe]` **One cycle is 201 battle steps, 8.04 s, and then the next.** 50 steps at one
  height, turning 64 of 4096 a step; 50 in which the turn gains 6 a step, the last 25 of
  them rising 3 a step; 50 up, turning at 364; 50 in which the turn loses 6 a step, the
  first 25 of them sinking 3 a step; and one that puts the count back
  (0x464D22..0x464EEC). So it rises 75 in a second, stays up for two and sinks in one.
- `[exe]` **The first step turns it to an angle of its own**, 0xC40, whatever its record
  says: the count of the turn starts at 0 (0x46456C) and is written less 0x400
  (0x464ED8).
- `[exe]` **Its box goes with it.** The arm writes the body's own height and 3×3
  (0x464E06, 0x464EEC), so whatever reads the body has it 75 up and turned: a pig's
  touch, a round, a blast, the computer's gun test, the shadow, which is 48 across at the
  top instead of 50 (`library/shadow.md` § A pickup's height). The computer's path grid
  marks it by its place on the map and asks no height (`ai/path-search.md`, 0x461E3B).
- `[exe]` **Its count stands, and this arm does not run,** while it is hidden for its
  handover, sinking in water, or between its drop and its first touch of anything
  (0x4648CE..0x464994, 0x464BD4..0x464BE5; [counted-crates.md](counted-crates.md)). Until
  that touch the drop turns it, 0x40 a step (0x464C16); `[gap]` here it comes down
  without turning: #1690. One a round or a body has touched on its way down turns and
  bobs as it falls.
- `[exe]` **One a blast has thrown turns and bobs in the air**, upright, and not as the
  blast spun it: the arm writes the whole 3×3 after the body's step.
- `[exe]` **It bobs from where it is, not from where it lay.** The arm adds to the height
  it finds and nothing else writes its count, so one thrown that lands while it should be
  up sinks into the ground afterwards ([exe-fixes.md](exe-fixes.md)).
