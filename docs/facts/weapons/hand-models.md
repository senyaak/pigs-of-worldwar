# What a pig holds in its hand

- `[exe]` **The hand model is the skill record's +0x0C, an index into a table
  of 29 models.** The table at 0x51BC04 is filled at load by count, one slot
  per model triple of `Chars/WEAPONS.MAD` in file order, 29 of them
  (`weapons/hand-models.md`, 0x4863C1..0x4864AD), and the draw takes whatever
  slot the record names with no bound (0x440D5F). Index 0 is empty hands.
  `WEAPON_MODEL` and `weaponModelName` in `src/lib/game/weapons.ts`;
  `unit/handModels.spec.ts`.
- `[measured]` **The archive holds 29 models, and the last two are the
  launchers.** Slot 28 is `grenlau`, held by 30 GRENADE LAUNCHER; slot 29 is
  `rocklau`, held by 15 ROCKET, 16 GUIDED MISSILE and 34 HOMING MISSILE — one
  launcher for all three (`weapons/hand-models.py`). Slots 1..27 are what they
  were. `e2e/002/launcher-hand.spec.ts` reads the archive.
- `[exe]` **Every held model hangs on bone 5, the hand**, turned half a circle
  at load, the launchers like the rifle (`weapons/hand-models.md`,
  `weapons/notes.md` § "Where a held model hangs"). `src/renderer/src/three/heldWeapon.ts`;
  `e2e/002/launcher-hand.spec.ts` finds `rocklau` and `grenlau` on the hand
  bone and on the canvas.
