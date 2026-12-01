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

## A building breaks

`lib/game/wreck.ts`, the buildings' half of `burst` (`lib/game/blast.ts`); spec
`unit/wreck.spec.ts`, and on the canvas `e2e/002/wreck.spec.ts`. The reading is
`objects/buildings.md` § It takes blast damage, and it breaks.

- `[exe]` **A blast reaches a building and nothing else does.** Its contact
  handler (0x4406B0) answers an effect of id 0x41..0x63 and not 0x5C..0x61, so
  gas and the medicine ball pass it by. Each blow prints its number over it
  (0x43F6D1), and a BIG_GUN or a PILLBOX clangs `I_METAL` on half of them
  (0x44070A..0x4407BA).
- `[exe]` **Its health is its row, or its record's own field 12**: the PILLBOX
  and BIG_GUN of the `GEN*` templates carry 25 there, so the proving ground's
  pillbox goes to one TNT charge (0x43F1CE; 0x4A6179..0x4A61AA). At under a point
  it is dead (0x43F7A8).
- `[exe]` **A pig inside is out of every blast** — a building's or a vehicle's,
  the one that breaks it included: getting in takes its body out of the sweep
  (0x46A3F4, 0x46A0ED; 0x406A3F).
- `[exe]` **It goes with the grenade's bang a tenth lower** (`E_1` at pitch 90,
  0x43FEE5), off the map with its barrel, and its record's command runs
  (0x43F68A). Everybody inside is put out first, alive: 64..127 from its middle
  toward the middle of the map give or take 45°, raised 64..127, facing
  that way, no clip (0x46A5B0). **Then its own blast goes off and catches them**:
  twenty points at the core and thrown, a big gun's reaching 2048 with force
  4000, a pillbox's 1536 with 2000, the shelter's 1024 with 1000, a tent's 512
  with 800 (the MEDIC and MASH tents) or 400 (`TENT_S`) — the table at 0x440094.
  It is nobody's weapon and credits nobody.
- Not built: the second, non-combat effect the wreck raises (id 2, 0x44000D)
  and the camera mode 0x0A it hands the camera when the building was its
  subject (0x440068) — neither is read (senyaak/pigs-disasm#214). The camera
  holds on the spot like any break.
