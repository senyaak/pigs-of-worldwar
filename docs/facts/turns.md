# Turn order, and who takes the field

- **A side's FIRST turn falls on its SECOND pig.** The team is a linked list
  in POG-marker order and the turn is a round-robin over it, dead-skipped
  (`Team::NextPig`, 0x499370) — but `NextPig` with an EMPTY cursor takes the
  first living pig and returns the one AFTER it, and only the side that opens
  the game has its cursor seeded (`StartGame`, 0x496918). So the player goes
  slot 0, 1, 2… and every other side goes 1, 2, 3, …, 0. `lib/game/game.ts`,
  `NO_CURSOR`. `[exe]`

- **On the training ground the floor costs the turn.** A pig cannot die on
  CAMP: whatever would take it under one point leaves it on one, and if it is
  the pig being played its turn ends, whatever hurt it — a blow, a fall, the
  water or the poison. Landing on exactly one point is an ordinary hit, and
  another pig reaching the floor costs the acting pig nothing.
  `damage/training-floor.md`, 0x467c76; `lib/game/health.ts`, `hurtPig`. `[exe]`

- **A computer pig that keeps passing is handed crates.** Every pig counts
  the turns in a row it ended with 65 SKIP TURN; any other skill used puts the
  count back to nought, and a turn the clock ran out leaves it alone. At the
  start of the turn of a pig of the COMPUTER's side, holding fewer than fifteen
  skills, with fewer than 20 pickups alive (10 in a game of more than one
  player), a crate appears at its feet: an unlimited 29 BAZOOKA after four
  passes, two 57 SPECIAL OPS after three more, an unlimited 50 JETPACK after
  three more, five 58 AIR STRIKE after two more; each rung starts the count
  over, and after the fourth no more crates come. Each mark is an exact count,
  so one passed while the gate was shut is missed until another skill resets
  the count. A human side's pig gets nothing however often it passes.
  `skills/crate-makers.md` § The skip-turn ladder, 0x496EB7..0x4972F9; the
  side's kind, `army/team-kind.md`, 0x496ED6; the cap, 0x48F168 and
  0x430895. `lib/game/skipLadder.ts`. `[exe]`

- `[gap]` **The fourth crate also frees every computer side to call down air
  strikes.** With the air strikes handed out, the ladder raises a flag of the
  game's (0x4972F9) that only a new game lowers, and that firing a 58 or 59
  raises too (0x494208): from then on the computer's price for 58 AIR STRIKE
  and 59 CLUSTER AIR STRIKE no longer waits out the early rounds before it
  will drop one on a single pig (read at 0x44387D and 0x4438E9).
  `skills/crate-makers.md` § The skip-turn ladder. The remake's computer
  prices no air strike yet, so the flag has nothing to open: it waits for the
  computer's prices, [#441](https://github.com/senyaak/pigs-of-worldwar/issues/441)
  and the scorer's read
  [senyaak/pigs-disasm#229](https://github.com/senyaak/pigs-disasm/issues/229).

- `[gap]` **Two sides, though a map offers up to six.** The spawn markers name
  six (FINAL uses all of them, the arenas four); the battle fields the first
  two it finds, because there is no AI for the rest. There is no filling in
  either way: CAMP fields ONE side of ONE pig, because that is what the
  training ground carries, and a map with no markers refuses to open.

- `[play]` **EVERYONE drops in together.** The POG's parachute bit picks out
  one side of a campaign map — the player's, with the enemy standing on the
  ground, which is what the exe builds — and play rules otherwise: "все
  свины падают на парашютах". One flagged marker among the fielded sides
  puts the whole battle under canopies (`mapSquads`, lib/game/muster.ts); a
  map that flags nobody still stands everyone, and the bit itself stays read
  as the exe reads it (`e2e/002/parachute.spec.ts` pins the data).
