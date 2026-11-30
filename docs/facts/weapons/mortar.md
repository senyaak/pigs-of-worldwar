# The mortar, and every lob with no gauge

- `[exe]` **A LOB WITH NO GAUGE FIRES AT FULL CHARGE — unless it is
  PLANTED.** The MORTAR (28) is the one: record +0x14 is 0 and skill 28 is
  absent from the gauge list at 0x493796, so the press fires it at once and
  the COME-UP is the whole aim (it cannot be pointed under 45°). The press
  writes a charge of ONE, and the fire routine's arm for 28, 49 and 50
  replaces it with a full 0xFFF (0x493f25, `weapons/fire/gauge.md` § 2); the
  planted charges are made with a charge of 0 instead, whatever the routine
  floored theirs to ([gauge.md](gauge.md)). `attack.ts`,
  `unit/gaugeFloor.spec.ts`. **The AI follows it**: `evaluate.ts` bisects the PITCH rather than
  the gauge for such a weapon — not gated on wits, because with no gauge there
  is nothing else to aim with — and `grunt.ts` moves the hands' shake onto the
  pitch with it, or an AI mortar never misses.
