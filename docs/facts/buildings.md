# Buildings

- `[exe]` **TWO of the six buildings are HOSPITALS, and the tent a player
  meets first is not one of them.** A pig that spends its turn INSIDE one is
  paid at the top of its next: `M_TENT1` fifty points, `M_TENT2` the whole
  deficit, everything else nothing — `Pig::PerTurn` (0x4703A0) into 0x470340,
  which asks the building through 0x43F930, a six-way jump on kind − 1. The
  manual says the same in words. **`TENT_S` and `SHELTER` pay NOTHING**, which
  is why TRENCH's two tents look broken and are not: they take the shelter's
  arm. The heal comes BEFORE the poison's ten in that routine and the remake
  keeps that order. `lib/game/buildings.ts` (`buildingHeal`),
  `indoors.turnStarted`; the first reachable one in the campaign is a MASH tent
  on SNIPER, position 8.

## A pillbox's magazine

`lib/game/buildings.ts` (`buildingMagazine`), `lib/game/magazine.ts`; spec
`unit/pillboxMagazine.spec.ts`.

- `[exe]` **A PILLBOX is built with three rounds of 45 HEAVY M-GUN and three
  of 46 FLAME THROWER**, in that order (`weapons/emplaced.md` § Where the two
  skills come from; `weapons/artillery.md` § The gun owns the shells, 0x43F439).
  No building gets an unlimited cell.
- `[exe]` **The rounds are the building's, not the pig's.** Sat in a pillbox,
  a pig's menu is the pillbox's two cells, then its own 57..59, then SKIP TURN
  (`skills/menu.md` § The builder, 0x468CA0). Each press fired from the seat
  takes one round off the pillbox's cell (`Pig::Attack`'s spend, the
  building's arm 0x469857), so what one pig fires is gone for every pig that
  climbs in after; another pillbox still has its own.
- `[exe]` **A spent cell stays on the menu with nothing in it**, and SELECT
  refuses it (0x469894; `skills/menu.md`, 0x468C74, 0x493333) — the same as a
  tank's ([vehicles.md](vehicles.md) § A tank's magazine).
