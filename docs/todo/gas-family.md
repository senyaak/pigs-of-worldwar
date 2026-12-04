# P2b. THE GAS FAMILY — 26 POISON and 24 FREEZE built, and what is still open

The canister streams, the cloud touches for fifteen flat and leaves the bit,
the bit costs ten at every one of the pig's own turns until any heal, the AI
prices the throw (`weapons/gas.md` in the disasm repo is the read;
`docs/history/weapons.md` the write-up; lib/game/gas.ts and poison.ts the
build; 24 FREEZE is `docs/facts/weapons/gas.md` § 24 FREEZE). Still open,
smallest first:

- **The AFFLICTED STANCE.** `Pig::ChooseIdleAnim` gives an empty-handed pig
  with a status bit up clip 37 SNEEZE when `rand & 0xF <= 2` and clip 32
  LOOKING GORMLESS otherwise (0x4721d9, `anim/idle.md`), re-picked one frame in
  eight from the standing state. Here a poisoned or frozen pig stands about
  like anyone, because the idle cycle is not modelled at all
  (`docs/facts/animation.md`; [#514](https://github.com/senyaak/pigs-of-worldwar/issues/514)).
- **25 MADNESS** — row corrected, status not built: bursts as a plain
  stand-in.
- **FREEZE's edges**: the SELECT PIG arm waits on the option
  ([#495](https://github.com/senyaak/pigs-of-worldwar/issues/495)); the healing hands at full health do not thaw
  or cure (the exe's skill 53 gates on a status too, 0x47BD57;
  [#515](https://github.com/senyaak/pigs-of-worldwar/issues/515)); and mode 3's other door, a poisoned pig on ten
  points or fewer (0x48F8F2), is not built ([#516](https://github.com/senyaak/pigs-of-worldwar/issues/516);
  `docs/facts/weapons/gas.md`).
- **Skill 41 GAS SHELL** (`artgas`) streams the same clouds off the same
  numbers — lands with the artillery, whenever that is.
- **The AI does not know a PLUME lingers**: it prices the throw and the
  poison's instalments (`POISON_WORTH`, evaluate.ts) but never avoids walking
  through a standing cloud, and never walks a poisoned friend toward a heal.
