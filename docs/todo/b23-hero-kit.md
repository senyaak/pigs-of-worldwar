# B23. THE HERO'S FIVE — what is still to build

The block is read (`weapons/fire/hero-five.md`, `objects/airship.md`); 53
MEDIC, 56 SHOCKWAVE, 57 SPECIAL OPS and 58 AIR STRIKE are built
([../facts/weapons/air-strike.md](../facts/weapons/air-strike.md),
[../facts/weapons/special-ops.md](../facts/weapons/special-ops.md)), and 23
CONFUSION is the one the exe never fires. One is left, and it rides the
airship 58 built (`lib/game/airship.ts`, `lib/game/airships.ts`):

- **59 CLUSTER AIR STRIKE** (#59): 58 with one argument different — cargo 2,
  three `WE_FIRB` that burst in the air into four burning droplets each
  (`objects/airship.md`, cargo 2 at 0x49B286, row 3's destructor 0x434248).
