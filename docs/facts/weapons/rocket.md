# The rocket

- `[exe]` **The ROCKET leaves with `L_ROC` at volume 100, pitch 100.** Skill
  15's fire arm, 0x47AA14 (entry 9 of the jump table 0x47cf8c, indexed by
  `skill − 6`), plays index 0x2C (44 of `Audio/sfxday.srl`, `L_ROC`) at
  100/100 at 0x47AA49, once a press (`weapons/missiles/fire-arms.md`). The
  GUIDED MISSILE plays the same sample at pitch 110 and the HOMING MISSILE at
  90 ([guided-missile.md](guided-missile.md),
  [homing-missile.md](homing-missile.md)), so the rocket is the middle of the
  three. Built as `BARREL_SOUND` 15 (`src/renderer/src/audio/battle.ts`), off
  the `fired` of its one round (lib/game/bullets.ts `loose`).
