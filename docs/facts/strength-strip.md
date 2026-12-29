# The strength strip: the tall bar of each side's health, and the death match's score lines

The briefing bar, the scroll that drops from the top of the screen with a
line of text (`tutorial/bar.md`), has one other message: no words, the tall bar, and across it a strip of each side's
share of the health on the field; in a death match the score of every team at
the screen's top left beside it. Read in `turns/strength-strip.md` (0x45EC50,
0x45EFB0, 0x45F700); the code is `lib/game/strengthStrip.ts`,
`lib/game/battle/roundStrip.ts`, `ui/briefingBar.ts` and
`ui/briefingBar/`; the specs `unit/strengthStrip.spec.ts` and
`e2e/001/strength-strip.spec.ts`.

## When it comes

- `[exe]` **Never at a battle's start, and never on the training ground.** It
  comes at the first turn after every side has had one, and at the first turn
  of every round after that: the latch `[game+0x420]` is set by the game's
  constructor (0x48F14F), cleared by `NextPlayer` when the handover count
  divides by the number of sides (0x4965F9..0x496613), and set again by the
  turn's top, which then queues the strip (0x497304..0x497324). The queuer
  refuses on the training ground (0x45EC50..0x45EC6B). `createRoundLatch`,
  `queueStrip`, `roundStrip`.
- `[exe]` **Every turn's top runs it**, the ordinary one and both of mode 3's
  (all three meet at 0x48F961, `damage/respawn.md`), so a round whose first
  side misses its turn still has its strip.
- `[exe]` **A round that opens on a wiped-out side's place has it too**, at the turn
  that follows: `NextPlayer` asks about the round at every side it steps onto
  (0x4965DD..0x496628). SUDDEN DEATH strikes there the same way
  (0x497329..0x497344). `handoversCounted`.
- `[exe]` **In a death match it also comes at every pig the respawn brings
  back**, the respawn's last call (0x467803). `lib/game/respawn.ts`.
- `[exe]` **Every turn's start cuts the bar first**: the battle clock goes to 0
  (0x48F4E5), the message on show is kept and sent up, and everything waiting
  behind it is dropped; a message still on its first drop since the bar was
  idle goes with them (0x45F840 at 0x48F4F7, 0x45EAC0). So anything the bar was
  showing goes up before the strip comes down. The event `nextTurn`; `cut` in
  `ui/briefingBar.ts`.

## The tall bar

- `[exe]` **Every piece is 64 × 64, at y = curve · 105 / 100 − 110**, −5 at
  rest (0x45E7BA..0x45E82F): the caps 64 off the bar's left end (mirrored) and
  from its right end, four tiles from its left end 64 apart, the bar's ends
  being the screen's centre −120 and +122. `ui/briefingBar/tall.ts`.
- `[measured]` **The caps are `npro2` and the tiles `npro1`**: the pieces are
  sprites +0 and +1 of the bar's range, which is `TBOXTIMS.MAD` in its
  archive's order, `npro2`, `npro1`, `npro4`, `npro3`
  (`tutorial/tbox-order.py`).
- `[exe]` **The strip lies across the bar** (`turns/strength-strip.md`
  § What the player sees). The exe hands the strip, the caps and the tiles to
  the sort list in that order (0x45E7E1..0x45E91C); which of them the sort list
  puts in front was not read, and the remake draws them the other way round,
  the tiles, the caps and the strip over them, as it draws the short bar's
  pieces.

## The strip

- `[exe]` **240 long and two rows of 8, a pixel in from the bar's left end, at
  y = curve · 105 / 100 − 75**, 30 at rest: it moves with the bar
  (0x45EFB3..0x45EFF6, 0x45F035..0x45F03E, 0x45F0B5..0x45F0E0, 0x45F152; 240.0
  at 0x4BC9A4).
- `[exe]` **One slice per side in the side list's order, unsorted**, each
  `trunc(copy / total · 240)` long, the list's last side taking the rest; all
  but the list's last are drawn a pixel short; a side whose copy is 0 has no
  slice, and the rest stays empty when that side is the last
  (0x45F05D..0x45F0D8). `stripFrame`.
- `[exe]` **What it shows is the bar's own copy of each side's health**,
  `[bar+0x8FC]`: −1 until the first strip takes the health as it is, then down
  a point on each frame the strip is drawn while it is above the side's health,
  and never up (0x45F009..0x45F017, 0x45F0A8..0x45F0B3). The remake counts
  those frames at the battle's 25 a second
  ([time.md](time.md)). Health gained never shows: the exe's defect,
  [exe-fixes.md](exe-fixes.md).
- `[exe]` **The side's health is `[side+0xE4]`, summed as the battle starts and
  at every turn's top** (0x496939, 0x48FC83): the health of its pigs not
  waiting off the field, a dying pig's under zero included (0x4991B9..
  0x4991CE). `Player.strength`, `Game.sumStrength`.
- `[exe]` **Each slice is its side's colour**, the 0x4CF1E0 record of the
  side's first pig's skin ([hud.md](hud.md) has the table). Row 1 shades from
  the colour less 0x46 a channel at its top to the colour at its bottom; row 2
  from the colour at its top to 0xFF807810 at its bottom (flags 0x501 and
  0x901 at 0x45F0F8, 0x45F16A; the library's quad corners top left, top right,
  bottom right, bottom left, `_d3d.dll` 0x1000F30F..0x1000F3C0,
  `turns/strength-strip.md` § The strip). Lard's shade underflows to a pale
  peach ([exe-fixes.md](exe-fixes.md)). `stripShade`, `STRIP_UNDER`.
- `[exe]` **It stays down 4 seconds**: 400 hundredths past the battle clock at
  the drop's first frame, a flat 400 of the turn's clock in a network game
  (0x45E73C..0x45E786). No sound plays (`turns/strength-strip.md` § No sound).
  `STRIP_DWELL_SECONDS`.

## The death match's score lines

- `[exe]` **While the bar is drawn in a death match, every team has a line
  `NAME : score` at the screen's top left**, x 10 and y 10 + 24 · rank,
  highest score first, a tie to the side earlier in the list, in the team's
  colour, in the battle's small letters, the name plates' own; they do not move
  with the bar (0x45EA92..0x45EAAE, 0x45F700..0x45F835). `scoreRanks`,
  `scoreLine`, `drawScores`.

## Not built

- `[gap]` **The sergeant's two moments sum the sides' health too** (0x498620's
  calls of 0x4991A0, `turns/win-or-lose.md`); the remake sums it only at the
  battle's start and each turn's top, so a strip queued after a turn's end
  remark can read an older sum. To be filed.
- `[gap]` **The bar's frame is a 30th here** (`SLIDE_FPS` in
  `ui/briefingBar.ts`), where the battle draws at most 25 a second
  ([time.md](time.md)): the tall bar drops in and goes up at the short bar's
  pace. To be filed.
