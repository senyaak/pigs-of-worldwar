# B22. WHAT IS LEFT OF THE FIRE TABLE'S BUILD LIST

The fire table is read to its last arm (`weapons/fire.md`'s sized list carries
a pointer per row), and 15 ROCKET, 30 GRENADE LAUNCHER and 50 JETPACK are
built from it (the jetpack's screen half is B18's), and so are 16 GUIDED
MISSILE ([docs/facts/weapons/guided-missile.md](../facts/weapons/guided-missile.md))
and 34 HOMING MISSILE
([docs/facts/weapons/homing-missile.md](../facts/weapons/homing-missile.md)).
What is still open:

- Smaller threads, none blocking: the per-turn pass's own gate
  `[[0x537f24]+0x510]` and the `0x47D080(0)` at its tail (B20);
  `0x49F6D0(0xFA0)` and the `[[pig+0x194]+0x18]` counter in the suicide
  arm.
