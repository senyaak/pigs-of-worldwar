# SUICIDE

- `[exe]` **A SUICIDE (51) is seen before it lands.** The pig plays its "Hari
  Kiri" clip 81 through, and the fifty points land at its END: the skill's arm
  runs when the attack sequence runs out, after one pass of the clip, through
  the end-of-sequence path 0x473600 into the fire routine 0x479F60
  (`weapons/fire/press-camera.md` § How long it lasts, `weapons/suicide.md`).
  `hide.ts` lands the same clip's deed at its end by the same path. Inside the
  arm (0x47CBA0) the pig is taken out first and therefore does not take its
  own fifty (`lib/game/suicide.ts`).
