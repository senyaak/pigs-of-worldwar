# The mortar, and every lob with no gauge

- `[exe]` **A LOB WITH NO GAUGE FIRES AT FULL CHARGE — unless it is
  PLANTED.** The MORTAR (28) is the one: record +0x14 is 0 and skill 28 is
  absent from the gauge list at 0x493796, so the press fires it at once and
  the COME-UP is the whole aim (it cannot be pointed under 45°). The press
  writes a charge of ONE, and the fire routine's arm for 28, 49 and 50
  replaces it with a full 0xFFF (0x493f25, `weapons/fire/gauge.md` § 2); the
  planted charges are made with a charge of 0 instead, whatever the routine
  floored theirs to ([gauge.md](gauge.md)). `attack.ts`,
  `unit/gaugeFloor.spec.ts`. **The computer aims it by the pitch**: the aim
  solver's lobbed branch searches the MORTAR's pitch from 0x300 at full charge
  (`ai/aim-solver.md` § The lobbed branch, 0x415ADC..0x415B12;
  `lib/game/lobSolver.ts`).
