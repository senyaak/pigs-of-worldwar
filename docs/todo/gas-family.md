# P2b. THE GAS FAMILY — 26 POISON built 2026-08-27, and what is still open

The canister streams, the cloud touches for fifteen flat and leaves the bit,
the bit costs ten at every one of the pig's own turns until any heal, the AI
prices the throw (`weapons/gas.md` in the disasm repo is the read;
`docs/history/weapons.md` the write-up; lib/game/gas.ts and poison.ts the
build). Still open, smallest first:

- **The AFFLICTED STANCE.** `Pig::ChooseIdleAnim` gives an empty-handed pig
  with a status bit up clip 37 SNEEZE when `rand & 0xF <= 2` and clip 32
  LOOKING GORMLESS otherwise (0x4721d9, `anim/idle.md`), re-picked one frame in
  eight from the standing state. Here a poisoned pig stands about like anyone,
  because the idle cycle is not modelled at all (`docs/facts/animation.md`).
- **A poisoned pig SOUNDS sick** — `P_SICK` at its turn's opening and in
  place of its death line; `P_COUGH1` is never played
  (senyaak/pigs-of-worldwar#206). Its FACE is built (there is no green one,
  [../facts/animation.md](../facts/animation.md)); a speaking pig's lip flap
  and the face a hit sets are senyaak/pigs-of-worldwar#261.
- **24 FREEZE, 25 MADNESS** — rows corrected, statuses not built: both burst
  as plain stand-ins.
- **23 CONFUSION does nothing when used**, as in the PC exe — play's ruling,
  2026-11-28 ([../facts/weapons/gas.md](../facts/weapons/gas.md)). It still
  bursts as a stand-in; what a press of it shows is being read
  (senyaak/pigs-disasm#61) and the build is senyaak/pigs-of-worldwar#222.
- **The SWAMP poisons in the original** — tile type 11 in the water tick sets
  the same bit (0x4700de). Not built; the bogs on the shipped maps currently
  only drown.
- **Skill 41 GAS SHELL** (`artgas`) streams the same clouds off the same
  numbers — lands with the artillery, whenever that is.
- **The AI does not know a PLUME lingers**: it prices the throw and the
  poison's instalments (`POISON_WORTH`, evaluate.ts) but never avoids walking
  through a standing cloud, and never walks a poisoned friend toward a heal.
