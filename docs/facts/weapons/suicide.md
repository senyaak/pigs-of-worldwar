# SUICIDE

- `[exe]` **A SUICIDE (51) is seen before it lands.** The pig plays its "Hari
  Kiri" clip 81 through, and the fifty points land at its END: the skill's arm
  runs when the attack sequence runs out, after one pass of the clip, through
  the end-of-sequence path 0x473600 into the fire routine 0x479F60
  (`weapons/fire/press-camera.md` § How long it lasts, `weapons/suicide.md`).
  `hide.ts` lands the same clip's deed at its end by the same path. Inside the
  arm (0x47CBA0) the pig is taken out first and therefore does not take its
  own fifty (`lib/game/suicide.ts`).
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
