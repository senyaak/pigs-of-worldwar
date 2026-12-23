# A battle two computer sides never end

What the exe comes to when one computer side has only a SCOUT, SNIPER or SPY
left and it has no clear shot at anybody: every turn hands over, and nobody is
hurt again. Built as the exe has it, by the parts named below and nothing of
its own. Read in `ai/walk/refusal.md`, `ai/inside.md` § A failed plan, and the
give-up, `ai/walk/think.md` and `weapons/espionage.md`.

- `[exe]` **The hider's turn.** None of its guns has a shot that reaches and has
  a clear line: the aim's first test flight meets the ground between the two, or
  falls short, so each is dropped (0x445C9A;
  [computer-aim.md](computer-aim.md)); a crate, a charge and the target once
  more need a walk, and no computer pig walks on the PC (0x461AD8..0x461B0F;
  [exe-fixes.md](exe-fixes.md), "The computer walks"); the late drop's shot
  from where it stands is dropped too (0x445772). Out of plans, classes 8..10
  on foot ask for 55 HIDE (0x44A0CE..0x44A0F2; [computer-plan.md](computer-plan.md)
  § The list).
- `[exe]` **The other side's turn.** The disguise lasts until the hider's own
  next turn (0x470425; [weapons/hide-and-pickpocket.md](weapons/hide-and-pickpocket.md)),
  so it covers every turn between. A hidden pig is on neither the enemy list
  (0x44A81A) nor the picker's (0x448FDD): with no target the lister lists
  nothing, a crate or an air strike included (0x441A83..0x441A97), and the turn
  ends in 65 SKIP TURN (0x441914..0x441929).
- `[exe]` **The crates for passing do not break it.** The ladder
  ([turns.md](turns.md)) hands the passing side its BAZOOKA, SPECIAL OPS,
  JETPACK and AIR STRIKE, which still need a target. The hider gets none: HIDE
  puts its count of passes back to nought (0x46964E).
- `[exe]` **Neither SUDDEN DEATH nor the random drop ends it in the
  campaign**: both are armed only in a game of more than one player
  (0x430862..0x430933, 0x497442; `skills/random-drop.md`).
- `[measured]` Machine against machine, 400 turns each: 8 of 24 battles on DEVI
  and SNIPER, seeds 1 to 12, end so, nobody hurt after turn 34 to 86. Over the
  25 campaign maps with two sides, seeds 1 and 2, stopped after 80 turns with
  nobody hurt, 12 of 50 stood so (RUMBLE, DEVI, SNIPER, GUNS, MASHED, LIBERATE,
  DESVAL). Which seeds do moves with any change to a battle.
- `[measured]` **It is the ground between them, more than the reach.** In all
  seven of the standoffs looked at (five on DEVI, two on SNIPER) the ground
  rises 570 to 1510 over the straight line from each hider to each enemy.
  SNIPER's hiders hold 11 SNIPER RIFLE, which reaches (90 + 3) × 299 = 27807
  (`ai/aim-solver.md` § The straight branch), and their enemies stand 12300 to
  16800 away: there it is the ground alone. DEVI's SCOUT holds 7 RIFLE, 9867,
  with its enemies 10800 to 18100 away: there it is both.
- `[measured]` A MEDIC with a hurt friend among those who pass lists the heal it
  cannot walk to all through its turn, and passes at the end (seen on GUNS): the
  battle stands as still, and the soak below does not take it for this one.
- `[measured]` The missing walk is most of it: with the patch `walk` on, DEVI
  has 2 of 12 instead of 6. There the hider finds no path, or walks and still has no line of fire.
- A player who meets it is not stuck: the disguise is an object he can see and
  hit ([weapons/hide-and-pickpocket.md](weapons/hide-and-pickpocket.md)).

## A long shelling

- `[exe]` **Two sides with a BAZOOKA each and no landing for its shells throw
  them all the same, turn after turn.** The late drop throws a lob its search
  could not land, at the aim it held last (0x445766..0x445797; [computer-aim.md](computer-aim.md)), so
  nobody passes and the ladder hands out nothing (0x46964E). It ends when a
  shell happens to reach somebody.
- `[measured]` TRENCH, seeds 1 and 2: 80 turns with nobody hurt and both sides
  firing; EMPLACE, the same seeds: a winner after 364 and 362 turns.

`unit/grunt.spec.ts` (#1295) pins the standoff's two turns;
`e2e/002/machine-soak.spec.ts` counts a HIDE for the standoff only when the
map's ground or the gun's reach denies the pig every gun shot it has and it
holds nothing to throw, worked out apart from the computer's own aim. Any other
battle nobody wins within its 400 turns fails it. It does not see a blow or a
charge the pig ought to have used on an enemy beside it.
