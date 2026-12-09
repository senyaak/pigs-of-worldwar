# B16. READ AND NOT BUILT — THE SHELLS DRAWN IN FLIGHT — 2026-08-31

The BIG_GUN's six shells, 39..44, are all built: the magazine, the menu that
lists it first, the shot paid out of the gun, the barrel's aim and the muzzle
at its tip, and each shell's row and destructor
([docs/facts/buildings.md](../facts/buildings.md) § A big gun's shells,
`unit/bigGun.spec.ts`, `unit/mineShell.spec.ts`, `unit/gasShell.spec.ts`,
`unit/fireRainShell.spec.ts`, `unit/heavyShells.spec.ts`). What is left is how
a shell looks in the air.

**No shell is drawn in flight.** Ids 392..397 are `WE_REMO` in the name table
(`objects/name-table.md`), and `WE_REMO` is in all 61 shipped map archives
(measured, `grep -l` over `Maps/*.MAD`, 2026-12-05); neither
`PROJECTILE_MODEL` nor `SPAWNED_MODELS` (lib/game/ammo.ts) carries it yet, so
a fired 39, 40, 42, 43 or 44 is seen as its rocket trail only, and a fired
41, which lays no trail, only as its clouds. The tank's 47..49 fly undrawn the
same way ([#654](https://github.com/senyaak/pigs-of-worldwar/issues/654)).
