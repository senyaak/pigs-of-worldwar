# The targeting view's crosses

While the camera is in mode 9 (34 HOMING MISSILE, 57 SPECIAL OPS and the air
strikes 58 and 59) no pig is drawn: an X stands in the place of each. All of it
is `weapons/targeting.md` § The flag over each pig, in the disasm repo.
`lib/game/targetCross.ts` says who has one, where and in what colour;
`three/battle/crosses.ts` takes the pigs off the picture and
`three/targetCrossArt.ts` draws. Specs: `unit/targetCross.spec.ts`,
`e2e/002/target-crosses.spec.ts`.

- `[exe]` **From the start of the flight up until the mode changes** (0x440B2B)
  a pig has neither its model nor its shadow (0x440C23, 0x440E23, before the
  shadow's 0x440D42).
- `[exe]` **The picture is an X**, `cross.tim`, the only one in
  `Language/Tims/FLAGTIMS.MAD` (0x485344..0x485362): greys with a near-black
  edge, times the colour, so the edge stays black. It has no frames.
- `[exe]` **The colour is the pig's skin's**, from 0x4C2E78 (0x440BD8..0x440C01),
  a table darker than the words' ([nations.ts](../../../src/lib/game/nations.ts),
  `TEAM_COLOURS`). Team Lard's is read past its end and comes out blue
  ([exe-fixes.md](../exe-fixes.md)).
- `[exe]` **22 pixels a side at any height and in any picture** (0x440BC8,
  0x440BCE; `_d3d.dll` 0x1000F1DA..0x1000F218), about the whole pixel the pig's
  feet are in: its body's point, truncated, with 160 off its height
  (0x440AAA..0x440B1E).
- `[exe]` **Nothing of the field hides one**: every corner is at the depth of a
  point 76 units from the eye (`_d3d.dll` 0x1000F3C7..0x1000F401). Where two
  meet the nearer pig's is on top, and the name plates' letters are over both.
- `[exe]` **Who has one.** The pig on turn's blinks, whatever its class: up for
  the first 0.64 s of the turn, then down for as long (0x440B40, the clock
  `NextTurn` zeroes at 0x48F4E5). Another side's scout, sniper or spy has none
  (0x440B7E..0x440B96); every other pig's is steady, the side on turn's own
  scouts, snipers and spies included. A pig inside a building or a vehicle has
  one, under the mount's centre; one removed, hidden by HIDE or still to come in
  has none (0x440A4D, 0x44E43E..0x44E4F7).
- The scanner's blips in this view are [scanner.md](../scanner.md)'s.
