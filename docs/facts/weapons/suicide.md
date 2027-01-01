# SUICIDE

- `[exe]` **A SUICIDE (51) is seen before it lands.** The pig plays its "Hari
  Kiri" clip 81 through, ten frames after the press (0x46937B, 0x46DBC3), its
  one charge spent as the clip goes on, and the fifty points land at its END: the skill's arm
  runs when the attack sequence runs out, after one pass of the clip, through
  the end-of-sequence path 0x473600 into the fire routine 0x479F60
  (`weapons/fire/press-camera.md` § How long it lasts, `weapons/suicide.md`).
  `hide.ts` lands the same clip's deed at its end by the same path. Inside the
  arm (0x47CBA0) the pig is taken out first and therefore does not take its
  own fifty (`lib/game/suicide.ts`).
- `[exe]` **The pig is removed, not killed.** The arm zeroes its health
  (0x47CBD7), sets its state to 8, REMOVED (0x47CBDE), and stops it being drawn
  (0x47CBE4), all before the blast, and calls neither `TakeDamage`, nor the
  kill handler, nor the death dispatcher (`weapons/suicide.md` § State 8). Code:
  `remove` in `lib/game/health.ts`, the same way off the field as a departed
  network side's pigs ([../network-battle.md](../network-battle.md)); specs
  `unit/suicideRemoved.spec.ts`, `e2e/002/suicide-removed.spec.ts`. So:
  - **no body, no dying, no boots**, and no number over it; the training
    ground's floor of one point, which is `TakeDamage`'s, does not hold it;
  - **nobody's kill**: no friend killed, no loss for the sergeant to remark on.
    A pig its blast kills is still the acting pig's kill, the suicider's;
  - **it is down for its side**: `Team::NextPig` passes over it, its side is out
    when it was the last one standing (0x4990D0, `turns/notes.md`), and it gets
    its order of death (0x47CC8A..0x47CC98), so the writeback empties its roster
    slot (0x497930, `ui/battle/record.ts`);
  - **the end of the turn has no dying to watch** (0x497709), so the camera
    stays the blast's, mode 2 ([../camera.md](../camera.md)).
- `[exe]` **Fifty points over 2048, at the pig's own feet.** The blast is
  made where the pig stood with 0x800 = 2048 as its reach and 0x1900 = 6400
  128ths = fifty points as its damage, literals in the arm's call at
  0x47CC3D rather than a row, the same figures as TNT's
  (`weapons/suicide.md`, `lib/game/suicide.ts`).
- `[exe]` **The ENGINEER, the SABOTEUR and the SNIPER carry one each.**
  Of the one-player kits (classes 0..16 of the class records at 0x4d02e0),
  skill 51 ×1 is in classes 6, 7 and 9 only (`weapons/mines/class-kits.md`,
  `lib/game/kits.ts`,
  [reachable.md](reachable.md) § The routes).
