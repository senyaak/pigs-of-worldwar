# THE GRENADE'S REPORT, AND THE GRENADE'S OWN MODEL

- **Whether a thrown grenade makes a report at all.** `weapons/fire/bazooka.md`
  gives 19/20 GRENADE `Sound::Play(40, 100, 100)`, `L_MINETR`, at its fire arm
  0x47b1ca — but that arm, read from 0x47b1ca to its jump into the shared tail
  at 0x47b2c3, calls `Sound::Play` (0x43A9D0) nowhere directly, and neither does
  the tail at 0x47cd88. Still unread: its two calls through the pig's controller
  (`[[pig+0x194]]` slots +0x18 and +0x1C, 0x47b2a7 and 0x47b2c0) and the tail's
  effect calls (0x4874f0, 0x487620). Until that is read, a grenade is thrown in
  silence (`src/renderer/src/audio/battle.ts`, `BARREL_SOUND`). The same arm
  serves 21, 22, 24..27 and 33, so the answer covers the whole hand-thrown family.
- **The grenade's own projectile model** is row 412, `WE_GRE2`, out of the map's
  archive — read, deliberately not wired, because it changes how every grenade in
  the game looks and nothing has asked.
