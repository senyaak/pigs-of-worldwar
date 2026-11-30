# The power gauge, and the charge a weapon leaves with

- `[exe]` **NOTHING LEAVES AT LESS THAN A QUARTER.** The fire routine
  0x493e40 opens with a floor: a charge under 0x400 is raised to 0x400
  (0x493e58..0x493e6b, unsigned), before any of its arms hands the charge to
  `Pig::Fire` (`weapons/fire/gauge.md` § 2). So a gauge weapon let go the
  moment its gauge starts is thrown at a quarter of its top speed — a grenade
  (row speed 300) at `300 * 0x400 >> 12` = 75 a frame, not onto the
  thrower's trotters — and a gauge let go above a quarter leaves with its
  charge unchanged. `GAUGE_FLOOR` and `leavesWith` in
  `src/lib/game/gauge.ts`, applied at the release in
  `src/lib/game/attack.ts`; `unit/gaugeFloor.spec.ts`.
- `[exe]` **THE GUNS, THE PILLBOX'S TWO, BOTH MORTARS AND THE JETPACK LEAVE
  AT FULL.** Their arms of the fire routine replace the charge with an
  immediate 0xFFF (0x493eec for 6..18, 45 and 46; 0x493f25 for 28, 49 and
  50), so for them the floor never shows. 60..62 and 65 are handed 0
  (`weapons/fire/gauge.md` § 2).
- `[exe]` **A NO-GAUGE WEAPON THAT HANDS ITS CHARGE ON LEAVES AT A
  QUARTER.** The press writes 1 (0x493a98) and the floor raises it to 0x400;
  the arms for the mines (35, 36), TNT and SUPER TNT (37, 38) pass it on, so
  the constructor starts TNT at `50 * 0x400 >> 12` = 12 a frame and a mine at
  128 (`weapons/mines.md`). `[gap]` The remake hands the planted charges the
  quarter (`src/lib/game/attack.ts`) but still puts them down at rest
  (`plant` in `src/lib/game/lobs.ts`): what that speed then does to a charge
  on the ground is not read — senyaak/pigs-disasm#66, then the build, #272.
- `[exe]` **The speed is the constructor's `row.speed * charge >> 12`**
  (0x432159). `[gap]` The remake divides by 0xFFF instead of shifting
  by 12 (`lob` in `src/lib/game/grenade.ts`), so a lob leaves a fraction of a
  unit faster than the exe's, and at full charge at the row's speed where the
  exe's rounding leaves it one short. A gun's shot is the same: the remake
  gives it the row's speed whole (`fireShot` in `src/lib/game/projectile.ts`),
  where the exe's `300 * 0xFFF >> 12` flies a 300 row at 299 — #359.
