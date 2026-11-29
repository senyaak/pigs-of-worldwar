# B22. WHAT IS LEFT OF THE FIRE TABLE'S BUILD LIST

The fire table is read to its last arm (`weapons/fire.md`'s sized list carries
a pointer per row), and 15 ROCKET and 50 JETPACK are built from it (the
jetpack's screen half is B18's). What is still to build:

- **30 GRENADE LAUNCHER** — a bazooka that throws a grenade (`fire.md`);
  senyaak/pigs-of-worldwar#50.
- **16 GUIDED MISSILE** — flown by the pad for thirty seconds at 5.6° a frame
  with camera mode 4 on it, and blown up by hand (`weapons/missiles.md`);
  senyaak/pigs-of-worldwar#51.
- **34 HOMING MISSILE** — the target and the flight are built
  (`lib/game/targeting.ts`, `lib/game/homing.ts`,
  [docs/facts/weapons/homing-missile.md](../facts/weapons/homing-missile.md));
  the targeting view, the wiring into the fire ladder and the missile on
  screen are left, senyaak/pigs-of-worldwar#52. The view needs where camera
  mode 9 settles read first (`weapons/targeting.md` § Still open).
- **23 CONFUSION GAS** has no arm at all — its entry points at the fire
  routine's shared tail — so what it does when fired is
  senyaak/pigs-of-worldwar#222.

Smaller threads, none blocking: the per-turn pass's own gate
`[[0x537f24]+0x510]` and the `0x47D080(0)` at its tail (B20);
`0x49F6D0(0xFA0)` and the `[[pig+0x194]+0x18]` counter in the suicide arm;
and where a no-gauge weapon's charge of 1 becomes 0xFFF, which both the guns
and the mortar stand on.
