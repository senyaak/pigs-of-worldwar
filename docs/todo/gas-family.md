# P2b. THE GAS FAMILY — 26 POISON, 24 FREEZE and 25 MADNESS built, and what is still open

The canister streams, the cloud touches for fifteen flat and leaves the bit,
the bit costs ten at every one of the pig's own turns until any heal, the AI
prices the throw (`weapons/gas.md` in the disasm repo is the read;
`docs/history/weapons.md` the write-up; lib/game/gas.ts and poison.ts the
build; 24 FREEZE and 25 MADNESS are `docs/facts/weapons/gas.md` § 24 FREEZE and
§ 25 MADNESS). Still open,
smallest first:

- **The AFFLICTED STANCE.** `Pig::ChooseIdleAnim` gives an empty-handed pig
  with a status bit up clip 37 SNEEZE when `rand & 0xF <= 2` and clip 32
  LOOKING GORMLESS otherwise (0x4721d9, `anim/idle.md`), re-picked one frame in
  eight from the standing state. Here a poisoned or frozen pig stands about
  like anyone, because the idle cycle is not modelled at all
  (`docs/facts/animation.md`; [#514](https://github.com/senyaak/pigs-of-worldwar/issues/514)).
- **MADNESS's three effects**: 0x11 on the body every frame a mad pig is on
  the ground, 0x12 off its head with each shriek, and the fart's 0x24
  (0x46D3F0, 0x46D466, 0x46D4A0). What they look like is not read — both Init
  arms are 0x488C57 and 0x4890A6, unfollowed (`weapons/gas.md` § Not
  established; [senyaak/pigs-disasm#309](https://github.com/senyaak/pigs-disasm/issues/309)).
  The run, the sounds and the face are built.
- **A mad pig riding a mount** drives it: `Pig::Walk` and `Pig::Turn` hand
  over to the carrier in states 3 and 4 (0x46AA4D, 0x46AA68, 0x46AF56).
  Whether a cloud's sweep reaches a riding body at all is not read; the
  remake's gas touches no pig inside anything
  ([senyaak/pigs-disasm#311](https://github.com/senyaak/pigs-disasm/issues/311)).
- **A mad pig thrown out of a wall** faces the way it was thrown
  (`Pig::EjectFromWall`, 0x46FC85..0x46FCAB), where a sane one keeps its own;
  the eject here keeps the facing for everybody (lib/game/locomotion.ts;
  [#537](https://github.com/senyaak/pigs-of-worldwar/issues/537)).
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
  Nor does it price MADNESS's throw: the exe's +0x15E on a clear bit and its
  map-centre tile probe (0x442B07, 0x447110; `ai/scorer.md` § The probe) are
  the scorer's build, [#441](https://github.com/senyaak/pigs-of-worldwar/issues/441).
