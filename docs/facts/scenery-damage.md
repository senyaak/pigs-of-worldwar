# A hit on a breakable piece of scenery

Every piece of scenery the map loader makes breakable — the training ground's
dummies, the trees, the bridges, the building sets' walls, floors and roofs —
is hurt through the breakable's own damage handler, TakeDamage 0x48D990, by
the blade, the round and the blast alike. The build is
`lib/game/pieceDamage.ts` (`takeDamage`); the pieces are `lib/game/targets.ts`
and their health `lib/game/breakable.ts`.

- `[exe]` **A piece the map marks fixed takes no damage.** Bit 6 of a record's
  field 13 low byte, on anything that is not a pig, is the fixed bit
  (0x4A6162..0x4A616A; `objects/fixed-bit.md`); TakeDamage returns at once on
  it (0x48D999): no points off, no floating number, no break. CAMP's and
  DEMO's floors carry it, and on the shipped maps 307 breakables do, most of
  them bridges (`objects/fixed-bit.py`). `isFixed` in `lib/formats/pog.ts`;
  spec `unit/pieceDamage.spec.ts`, R1 and R3.
- `[measured]` **On CAMP every piece of the house but the door is fixed**:
  the eleven walls and five floors carry the bit, the `STW04_D2` door (50
  points of its own) does not, so a charge by the house hurts and breaks the
  door alone. Spec `e2e/002/objects.spec.ts`, over CAMP.POG.
- `[exe]` **A hit of nothing does nothing** (0x48D9A9).
- `[exe]` **A hit that leaves a piece under a point breaks it** — 0x7F or
  less in 128ths (0x48DB20..0x48DBAB), before anything below. Spec
  `unit/pieceDamage.spec.ts`, UNCHANGED.
- `[exe]` **A hit's number floats over the targets, their stands and the dummy
  only**, the kinds 0x43..0x4B, and for a hit of a point or more (0x48D9B6,
  0x48D9C2..0x48D9D4), whatever dealt it: a round, a fire-rain droplet, a blast,
  an air strike, a blade. A wall, a floor, a roof, a stair, a tree or a bridge loses its points
  with none; a HIDE decoy's is its own
  ([weapons/hide-and-pickpocket.md](weapons/hide-and-pickpocket.md)).
  `printsHit` in `lib/game/breakable.ts`. Spec `unit/sceneryHits.spec.ts`
  (#1341).
- `[exe]` **A blade strikes scenery on the training ground only, and only a
  dummy, for ten points.** After the pigs, the melee strike makes a second
  pass over the breakables (0x4762E0) that returns at once unless the
  training flag `[0x5207A8]` is set (0x4762E0..0x4762E7), and only the
  battle on map id 10, CAMP, sets it (0x41A63D; `script/notes.md`). It
  answers only the kinds 0x43, 0x44, 0x45 and 0x4B — TARGET, TARGET2,
  TARGET3 and DUMMY (0x4762FB..0x476313) — walks the whole list, so one
  swing breaks every placed dummy in front and in reach, and hands each
  `TakeDamage` 0x500, ten points, whatever the blade: the weapon's own 15 or
  25 is not read (0x47671A..0x476723). The number floats, 10. The weapon's
  impact sound plays (0x476713) and **no rings are thrown**: those are the pig
  loop's (0x476187), so a dummy shows only its own fireball (#1469,
  `unit/sceneryHits.spec.ts`). So on ARTGUN, the one other map with dummies, a
  blade does not touch them, and no blade anywhere hurts a tree, a wall or
  a dead pig's boots; shots and blasts still break dummies on both maps,
  their paths having no training test (0x43831E..0x43832D,
  0x48EB00..0x48EB36). `damage/dummy.md` § What reaches it. The training
  ground is `isTrainingGround` (`lib/game/tutorial.ts`), the kinds
  `bladeStrikes` (`lib/game/breakable.ts`), the pass `lib/game/strikes.ts`.
  Spec `unit/bladeDummies.spec.ts` (#753).
- `[exe]` **A hard hit gives a quarter of the piece's health back, once.**
  The first time a hit leaves a piece standing under two thirds of its table
  health — `trunc(2·table/3)` in 128ths, strictly under, so 40 of a floor's
  60 gets nothing — it gets a quarter of its full health back: the record's
  own health when field 12 carries one, else the table's
  (0x48DBAE..0x48DBF8; `objects/breakable-wake.md` § The heal-back). A floor
  of 60 hit for 25 is left at 35 + 15 = 50; CAMP's door `STW04_D2`, 50 points
  of its own, gets 12.5 back under the table's line of 40. The same hit takes
  the piece out of its rest (`[obj+0x89]`), which is what makes a floor or
  roof a ring on the computer's grid ([computer-walk.md](computer-walk.md)),
  and which a second heal-back needs, so there is none. Spec
  `unit/pieceDamage.spec.ts`, R2; `unit/pathField.spec.ts`, R3.
- `[exe]` **The bushes, the trees, the flowers, the outhouse and eleven
  machine parts never get it back**: the 44 kinds the constructor gives
  `[obj+0xB2]` = 0 (0x48D260..0x48D2B9; `objects/breakable-wake.md` § The
  heal-back), listed by name in `lib/game/breakable.ts` (`healsBack`). Spec
  `unit/pieceDamage.spec.ts`, R2.
- `[exe]` **The wake refuses a fixed piece** (0x4A97AE; `objects/fixed-bit.md`
  § Its readers): `wake` in `lib/game/wokenPieces.ts`
  ([loose-scenery.md](loose-scenery.md)). Spec `unit/wokenPiece.spec.ts`,
  "what wakes".
- `[exe]` **The two other readers of the bit there**: with ten bodies awake the
  wake breaks a piece before it asks the bit (0x4A9786), so a fixed one can go by
  that alone; and a fixed piece that goes brings down nothing standing on it
  (0x4A9826). [loose-scenery.md](loose-scenery.md); spec `unit/nudge.spec.ts`, R3.
- `[gap]` **A HIDE decoy keeps its own damage path** (`lib/game/hide.ts`,
  `absorb`), without the heal-back a crate disguise gets
  (`weapons/hidden-pig-hit.md` § `TakeDamage` 0x48D990).
