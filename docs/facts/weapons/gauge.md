# The power gauge, and the charge a weapon leaves with

- `[exe]` **THE GAUGE CLIMBS 0x50 WHOLE, ONCE A FRAME.** A fresh press adds
  0x50 on its own frame and every held frame 0x50 more; the frame the button
  comes up adds nothing and fires the gauge as it stands; the 52nd frame
  passes 0xFFF, is clamped to it and fires (0x493812..0x493822,
  0x493ad8..0x493ae1, 0x4937a5..0x4937b7 → 0x493b46, 0x493b39..0x493b40;
  `weapons/fire/gauge.md` § 1; `ai/fire.md` § 6). So a gauge is always a
  multiple of 80 below the top, and it stands still between frames: the
  engine's 60 steps a second hold an exe frame every 2.4 of them
  ([../time.md](../time.md)). `chargeGauge` in `src/lib/game/gauge.ts`, from
  the update in `src/lib/game/attack.ts`; `unit/gaugeFloor.spec.ts`,
  `unit/computerFire.spec.ts`.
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
- `[exe]` **A LAID CHARGE IS MADE WITH A CHARGE OF 0, AND IS BORN WITH NO
  SPEED.** The press writes 1 (0x493a98) and the floor raises it to 0x400 for
  `Pig::Fire`, but the shot routine's arms for the mines (35, 36, 0x47B2C8)
  and TNT and 38 (37, 38, 0x47B3B1) hand the projectile constructor a literal
  charge of 0 (0x47B336, 0x47B3EC) and a pitch of 0 (0x47B33D, 0x47B3F3), not
  the parked charge. So `row.speed * 0 >> 12` = 0 (0x432159..0x432173), and
  the launch 0x4A9100 sets no velocity (0x4A910B): all four drop where they
  are made and stop dead where they first touch, never sliding or rolling
  (`weapons/laid-charge-rest.md`). `LAID_CHARGE` in `src/lib/game/gauge.ts`,
  handed by `src/lib/game/attack.ts` to `plant` in `src/lib/game/lobs.ts`,
  which drops it from where it is born ([laid-charge.md](laid-charge.md));
  `unit/gaugeFloor.spec.ts`.
- `[exe]` **THE SPEED IS THE CONSTRUCTOR'S `row.speed * charge >> 12`,
  ROUNDED TOWARD ZERO** (`weapons/fire/gauge.md` § 3, 0x432159..0x432173): a
  shift by 12, a divide by 4096, not by the gauge's full 0xFFF. So a full
  charge leaves one short of the row — a grenade (row speed 300) thrown at
  0xFFF flies at 299 a frame — and a quarter, 0x400, at exactly 75. A gun's
  round goes through the same line at the 0xFFF its arm hands on (0x493eec),
  so a 300 row fires at 299 a frame and a 150 row at 149; so does the SUPER
  GRENADE's fan of pistol rounds (0x432F59). `launchSpeed` in
  `src/lib/game/gauge.ts`, used by `lob` in `src/lib/game/grenade.ts` and by
  `shotSpeed` in `src/lib/game/projectile.ts`; `unit/launchSpeed.spec.ts`.
