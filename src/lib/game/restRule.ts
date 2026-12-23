// THE WORLD'S REST RULE, 0x415460: once a world update, after the physics step
// (0x4A8950), it walks the awake list and takes off it every body that has
// lain quiet long enough — a body with bit 0x20 of `[body+0x46]` up, whose
// count `[body+0x60]` of quiet steps running passes twelve (0x4154C4..0x4154D0,
// the unlink 0x4154DA). A step is quiet when the body moved no more than 1600.0
// squared (0x4BC2D8) and turned no more than 2e-5 (0x4BC2DC); any other resets
// the count (0x41556C). `movement/flight-asleep.md`, `damage/dying-body.md`
// § The physics moves an awake body, in the disasm repo.
//
// Pure numbers: each body the remake puts to sleep this way counts its own
// quiet steps (lib/game/hullFlight.ts, lib/game/corpses.ts).

/** A step that moves the body this much squared or less is a quiet one
 * (1600.0, 0x4BC2D8)… */
export const QUIET_MOVE = 1600
/** …and that turns it this much or less, the squares of what its quaternion's four
 * parts moved by, summed (0x4BC2DC; 0x4169E0..0x416B20)… */
export const QUIET_TURN = 2e-5
/** …and more than this many running put it to sleep (0x4154C4..0x4154D0). */
export const QUIET_STEPS = 12
