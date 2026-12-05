# B16. READ AND NOT BUILT — THE BIG_GUN'S SHELLS 40, 42, 43 AND 44 — 2026-08-31

All of it is READ (`weapons/artillery.md` in the disasm repo, read whole);
none of it is guessed. The mechanism is built: the BIG_GUN's magazine, the
menu that lists it first, the shot paid out of the gun, the barrel's aim and
the muzzle at its tip, with 39 LONG RANGE SHELL and 41 GAS SHELL built on it
([docs/facts/buildings.md](../facts/buildings.md) § A big gun's shells,
`unit/bigGun.spec.ts`, `unit/gasShell.spec.ts`). What is left is the other
four shells, each its own issue on that mechanism.

**Each shell is three things.** Its cell in `BUILDING_MAGAZINE`
(lib/game/buildings.ts) at its place in the exe's order — 40 between the 39
and the 41, then 42, 43, 44, one each — its skill in `EMPLACED` (lib/game/barrel.ts: every
arm opens on `[pig+0x170]`), and its lob row with its destructor
(lib/game/grenade.ts). The rows, the effects and the sounds are in the note's
§ The six shells.

- **40 MINE SHELL** (asset `cluster`) — a 25-point blast plus five mines laid
  from the air: its five children are the MINE-LAYING projectile (id 426, kind
  38, the one skills 35/36 use), so this is `mines.ts` work, not another row in
  `lobs.ts` (`weapons/cluster.md`). A minefield the enemy did not place is
  exactly what the original drops, so that is what this drops: "Очевидно что
  как в оригинале — как можно по другому?" `[play]`
- **42 FIRE RAIN SHELL** — eight droplets of id 409, kind 21, sown by the
  destructor; the flame is `effects/fire-rain-flame.md`'s.
- **43 1000 LBS SHELL** — a hundred points over a 2048 field, force 5200.
- **44 SHOCK SHELL** — fifteen points over a 2048 field, force 6500, and two
  sounds.

**Also open: no shell is drawn in flight.** Ids 392..397 are `WE_REMO` in the
name table (`objects/name-table.md`), and `WE_REMO` is in all 61 shipped map
archives (measured, `grep -l` over `Maps/*.MAD`, 2026-12-05); neither
`PROJECTILE_MODEL` nor `SPAWNED_MODELS` (lib/game/ammo.ts) carries it yet, so
a fired 39 is seen as its rocket trail only, and a fired 41, which lays no
trail, only as its clouds. The tank's 47..49 fly undrawn the same way
([#654](https://github.com/senyaak/pigs-of-worldwar/issues/654)).
