# A vehicle breaks

`lib/game/hullDamage.ts`, `lib/game/hullWreck.ts` and the hulls' half of
`burst` (`lib/game/blast.ts`); spec `unit/hullWreck.spec.ts`, and on the canvas
`e2e/002/hull-wreck.spec.ts`. The reading is `objects/vehicle-wreck.md`.

- `[exe]` **A ground vehicle has 150 points**, or its record's own field 12:
  the stat table's 19200 (0x49991D), overwritten by `field12 << 7` when that is
  not 0xFF (0x4A6179..0x4A61AA). GENMUD's TANK and AM_TANK carry 25
  (`objects/vehicle-health.py`), and so does the proving ground's AM_TANK, which
  is GENMUD's record. Every hurt goes through one TakeDamage (0x49A1F0): a point
  or more shows its number over the hull (0x49A20E), and under one point left it
  is a wreck (0x49A2D8..0x49A2E4), whatever hurt it.
- `[exe]` **A blast reaches it** through its own contact handler (0x49C650):
  any effect of id 0x41..0x63 but 0x5C..0x61, so gas and the medicine ball pass
  it by; the usual falloff, cut to whole points (0x49C69E); and an `I_METAL`
  clang at volume 80 on every blast that reaches it, a wreck's too (0x49C744).
- `[exe]` **A round stopped in its box takes its row's damage whole** — 20 for
  a pistol, a rifle or a tranquilliser dart, 40 for the sniper rifle, 15, 8, 4,
  3 or 6 for the rapid guns and the shotguns, nothing for the medic dart — with
  its number and no clang (0x43831E..0x43832D, `objects/vehicle-wreck.md` § A
  bullet). A fire-rain droplet takes its 25 the same way
  ([../weapons/fire-rain-droplet.md](../weapons/fire-rain-droplet.md)). A grenade, a
  shell, a rocket or a missile hurts it only by its blast.
- `[exe]` **Nothing else hurts it**: no blade, no fall, no ram, no bump from
  another vehicle (0x49C663), and nothing heals it (`objects/vehicle-wreck.md`
  § What does not hurt a hull).
- `[exe]` **It goes on its next update** (0x49ABB9), in one frame: the bang,
  `E_1` at volume 100 and pitch 90, the building's own (0x49AC56); its record's
  command (0x49A1BA → 0x4AA170); every pig inside put out where it sits, toward
  the middle of the map, as from a broken building (0x49A1CE → 0x46A5B0), a dead
  one still listed among them ([buildings.md](../buildings.md) § A building breaks); the
  hull off the map with its barrel, nothing left to board or to bump (0x499F40);
  and then its blast, id 0x43, **forty points at the core, radius 2048, force
  1500** (0x49ACC3), which catches everyone who was inside — forty each, the
  driver's turn ending with it — and anyone near it, down to a quarter at the
  rim. It is nobody's weapon and credits nobody.
- `[exe]` **Water wears a TANK or a CARRY down**, a point a frame, quietly, and
  wrecks it in the same update its last point goes ([water.md](water.md) § A hull on water).
- `[exe]` **With its blast it throws the building's one grey streamer** from
  its own position (0x49ACFD, the same call as a building's 0x440039;
  `objects/vehicle-wreck.md` § The wreck, `effects/streamers.md` § A broken
  building and a wrecked hull), its three draws after the blast is made and
  before the pigs are put out ([../buildings.md](../buildings.md)). The
  ambient airship's wreck arm, this streamer included, is #672.
- `[exe]` **The camera does not follow it**: the mode-0x0A arm after it
  (0x49AD28..0x49AD38) never runs, since no hull that can be wrecked is ever
  the camera's subject (`objects/vehicle-wreck.md` § The camera on a hull);
  the camera holds on the spot like any break. Specs `unit/hullWreck.spec.ts`,
  `unit/wreckStreamer.spec.ts`.
- `[gap]` **A hull carried out of the map is not put back and wrecked**
  (0x49E190): what could carry one there — who wakes a hull's body — is not
  read (senyaak/pigs-disasm#291).
- `[exe]` **Every hurt to a hull adds to the current pig's `[+0x1D4]`**
  (0x49A2CD), a tally nothing shows: of damage to buildings, hulls,
  breakables and decoys, copied to the roster's `+0x1C` at the battle's end
  (0x4979ED) and read by nothing the player sees
  (`debrief/object-damage-tally.md`, senyaak/pigs-disasm#100). The remake
  keeps no such tally.
