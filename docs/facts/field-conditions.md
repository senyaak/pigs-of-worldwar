# FIELD CONDITIONS — LEVEL SETUP's six rows, and what a battle makes of them

Record 17 of the front end, kind 21, stands beside MULTI-PLAYER SELECT LEVEL's
LEVEL SETUP. Its six rows are bytes the battle's setup reads. The note is
`frontend/custom-level-options.md` (the disasm repo); the sudden death's strike
is `turns/sudden-death.md`. Code: `lib/game/fieldConditions.ts` (the rows),
`lib/game/levelSelect.ts` (the record beside the items), `ui/levelSelect.ts`
(the screen, which keeps the states), `lib/game/battleSetup.ts` (what a battle
reads), `lib/game/suddenDeath.ts`; specs `unit/fieldConditions.spec.ts`,
`e2e/001/field-conditions.spec.ts`.

## The screen

- `[exe]` **Beside LEVEL SETUP stands record 17, grey, six rows**: the
  record-beside table answers 17 for item 5 (0x42823B..0x42825B), its count is
  6 (0x42D040). Each row is the label fetext `297 + row`, a space and the value
  fetext `base + state`, all in the record's head colour with no colour set
  between them (0x429B64..0x429BF2), left-aligned at the box edge (0x431B90
  sets the record's left flag). The head colour is (40, 40, 40) while record 17
  is not the current record, (120, 120, 100) the lit row and (90, 90, 70) the
  others once it is (0x429964..0x4299AC). `fieldRows`, `RowAlign.Left`.
- `[exe]` **SELECT on LEVEL SETUP puts the cursor in it**, the row carried
  (0x42C890..0x42C8A9, 0x42822C..0x428235). Up and down step a row with wrap
  over six, none skipped: the walk's table answers 0 for item 5
  (0x428312..0x428341). BACK and ESC hand the cursor back to the items
  (0x42D9A2). `Focus.Field`.
- `[exe]` **SELECT and RIGHT step the lit row on, LEFT back, with wrap both
  ways**, each step `INDU006` at 50 (0x42CAD7 → 0x42C834, 0x42AAD5..0x42AAE3,
  0x42AC70..0x42AC7E; the step 0x42B9F7, its counts 0x42BA07..0x42BA48, the
  wrap 0x42BA4D..0x42BA6C, the click 0x42B6E0..0x42B6EB). `stepField`.

| row | label | byte | states (fetext) | first-time |
|---|---|---|---|---|
| 0 | PIGS | `[0x5207B2]` | −1, NORMAL, +1 (314..316) | NORMAL (0x41AB02) |
| 1 | TURN TIME | `[0x5207B1]` | 10, 20, 30, 45, 60, 99 (308..313) | 45 (0x41AAFB) |
| 2 | DEATHMATCH LIMIT | `[0x5207B3]` | 3..10, 20 (321..329) | 5 (0x41AA7D) |
| 3 | HEALTH | `[0x52077C]` | NORMAL, HALF, DOUBLE (303..305) | NORMAL (0x41AAB7) |
| 4 | SUDDEN DEATH | `[0x52077D]` | OFF, 10, 20, 30 (317..320) | OFF (0x41AABC) |
| 5 | SELECT PIG | `[0x52077E]` | OFF, ON (306, 307) | OFF (0x41AAC1) |

## When the rows go back

- `[exe]` **The first-time values are written at the cold start, and kept for
  the whole run**: 0x41AA70 writes them, called only by the front end's entry
  0x426CE0 in its modes 0 and 3 (0x426EF6, 0x426F1A). The entry has two
  callers: the cold start, mode 0 (0x47DFEA), and the return from a battle
  (0x47E82E), which passes 3 only after a DEMO MODE battle (0x47E817..0x47E821)
  and 1 or 2 otherwise. DEMO MODE never runs in the shipped exe: its flag
  `[0x51A5C4]` has one store, a 0 (0x426D48; `frontend/watch-only-flag.md`).
  So a skirmish, a campaign battle and a quit all come back keeping the rows.
  `FIRST_FIELD_STATES`, the screen's own state in `ui/levelSelect.ts`.
- `[exe]` **NEW GAME puts HEALTH back to NORMAL, alone**: record 3's entry
  writes 0 into `[0x52077C]` (0x42CE5A). `newGameFields`, called from
  `main.ts` when SELECT TEAM opens.

## What the battle reads

- `[exe]` **PIGS: a side fields the row less the sides plus 5**
  (0x450ABB..0x450ACD, read at 0x4A6328 and 0x4A68D0): four, three or two at
  NORMAL with two, three or four sides; one fewer at −1, one more at +1.
  `pigsPerSide`; [multi-player-setup.md](multi-player-setup.md).
- `[exe]` **TURN TIME: a battle of more than one side plays the row's
  seconds**, `{10, 20, 30, 45, 60, 99}`, times 100 into the turn clock
  (0x4309AD..0x430A01). A game of one takes its level's own off the campaign
  table (0x430862 → 0x4309DE..0x4309F1). `battleTurnSeconds`;
  [turns.md](turns.md).
- `[exe]` **DEATHMATCH LIMIT is the score game's target** (0x43095A..0x4309A6).
  [death-match.md](death-match.md).
- `[exe]` **HEALTH scales every pig's health, every battle, by 2, 1 or 4
  halves**: `[0x4D1008] = {2, 1, 4}[row]` (0x430783..0x4307A6), on every way
  into a battle (0x47E298); the pig constructor sets its health and its heal
  ceiling `[pig+0x3B8]` to `record hp × [0x4D1008] / 2` (0x466A6F..0x466AAB),
  and a respawn the same (0x4672D7..0x467309). `HEALTH_FACTORS`,
  `startingHealth`, `Game.healthFactor`, `respawnHealth`.
- `[gap]` **The heal ceilings do not follow HEALTH**: first aid, the healing
  hands, a hospital and the other heals stop at the record's health
  (`maxHealthFor`), where the exe stops at `[pig+0x3B8]`, the scaled one. Under
  HALF a heal can take a pig past what it stepped in on; under DOUBLE it stops
  at half: [#1440](https://github.com/senyaak/pigs-of-worldwar/issues/1440).
- `[exe]` **SUDDEN DEATH: at the first turn of its round every living pig
  drops to one point, once**: the setup writes the round `{−1, 10, 20, 30}` to
  `[game+0x418]` and 1 to `[game+0x414]` with more than one side
  (0x430904..0x430933); the once-a-round block tests the round for equality
  (0x497329..0x497340) and calls the strike (0x497344 → 0x496CD0), which sets
  every pig of every side with health above 0 to 0x80, one point
  (0x499270, 0x49927F..0x499286). From that round a respawned pig comes back
  on one point (0x46731D..0x46732A). `suddenDeathFor`, `strikesAt`,
  `strikeSuddenDeath` in `lib/game/battle/roundStrip.ts`.
- `[exe]` **SELECT PIG: the turn opens in PIG SELECTION**, more than one side
  only (0x43093A..0x430943). [turns.md](turns.md).
- `[exe]` **A game of one reads HEALTH and nothing else**: the setup's arm for
  more than one side holds the other five (0x430862..0x430869). So a HEALTH set
  for a skirmish reaches the campaign — a defect, listed in
  [exe-fixes.md](exe-fixes.md).
- `[gap]` **The network game does not send the rows**: the host's block copies
  the six bytes to the other machines (0x42EB93..0x42EC00;
  [../netplay.md](../netplay.md)); the remake's lockstep carries none of them:
  [#1441](https://github.com/senyaak/pigs-of-worldwar/issues/1441).
