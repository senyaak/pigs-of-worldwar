# B16. READ AND NOT BUILT — THE BIG_GUN'S SHELL 42 — 2026-08-31

All of it is READ (`weapons/artillery.md` in the disasm repo, read whole);
none of it is guessed. The mechanism is built: the BIG_GUN's magazine, the
menu that lists it first, the shot paid out of the gun, the barrel's aim and
the muzzle at its tip, with 39 LONG RANGE SHELL, 40 MINE SHELL, 41 GAS SHELL,
43 1000 LBS SHELL and 44 SHOCK SHELL built on it
([docs/facts/buildings.md](../facts/buildings.md) § A big gun's shells,
`unit/bigGun.spec.ts`, `unit/mineShell.spec.ts`, `unit/gasShell.spec.ts`,
`unit/heavyShells.spec.ts`). What is left is the last shell, on that
mechanism.

**The shell is three things.** Its cell in `BUILDING_MAGAZINE`
(lib/game/buildings.ts) at its place in the exe's order — 42 between the 41
and the 43, one — its skill in `EMPLACED` (lib/game/barrel.ts: every arm
opens on `[pig+0x170]`), and its lob row with its destructor
(lib/game/grenade.ts). The row, the effect and the sound are in the note's
§ The six shells.

- **42 FIRE RAIN SHELL** — its destructor sows eight fire-rain droplets,
  which are built (`DROPLET` in lib/game/grenade.ts,
  [docs/facts/weapons/fire-rain-droplet.md](../facts/weapons/fire-rain-droplet.md));
  their flame is `effects/fire-rain-flame.md`'s (#503).

**Also open: no shell is drawn in flight.** Ids 392..397 are `WE_REMO` in the
name table (`objects/name-table.md`), and `WE_REMO` is in all 61 shipped map
archives (measured, `grep -l` over `Maps/*.MAD`, 2026-12-05); neither
`PROJECTILE_MODEL` nor `SPAWNED_MODELS` (lib/game/ammo.ts) carries it yet, so
a fired 39, 40, 43 or 44 is seen as its rocket trail only, and a fired 41,
which lays no trail, only as its clouds. The tank's 47..49 fly undrawn the
same way ([#654](https://github.com/senyaak/pigs-of-worldwar/issues/654)).
