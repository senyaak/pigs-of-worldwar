# What a map places — the POG

- **A map does not place the same things in every game.** The low byte of a
  record's flags is which player count it exists in, and the loader drops it
  otherwise (0x4a58cb). **The count to ask with is the number of PLAYERS, and
  the campaign is ONE** — not the number of sides fielded, which is two.
  Confusing them cost ROAD its whole squad: its five scripted markers carry
  low byte 0x71, the first player bit only, so at two players the player's
  side vanished and the enemy's four-player pair was promoted to ours.
  `PLAYERS` in `lib/game/muster.ts`, pinned in `e2e/002/spawns.spec.ts`. A
  MULTI-PLAYER battle asks with its own count, two: the battle opens through
  `fieldMap` in `lib/game/muster.ts`, which hands the one count to the record
  filter and to the squads (`unit/twoPlayerBattle.spec.ts`,
  `e2e/001/multiplayer.spec.ts`, on BOOM, FRIENDLY FIRE). `[exe]`

- **The POG stores true world coordinates**, paired to geometry in the map's own
  `.MAD` by NAME, with y an ELEVATION of the model's CENTRE — so props hover
  their own half-height by design. A prop's or a building's turn is
  `phi = yaw − π/2`, pinned to the QUARTER (not the sign) by CAMP's iron gate; a
  pickup's is the yaw itself and a vehicle's `−yaw − π/2`
  ([walls-and-slopes.md](walls-and-slopes.md)). Every name that fails to resolve
  ends in `_ME`: those are the pig spawn markers, class in `type`.
  `objects/notes.md`. `[exe]`

- **A map's spawn side bit is a SLOT, not a nation.** DEVI carries slots 2 and
  4 and OASIS 1 and 5, with no slot 0 on either, and both are campaign maps.
  Which side is the PLAYER'S is record `+0x58` bit 0, which `Map::Load` tests
  before it looks at the side bits (0x4A5D2A); exactly one side per shipped map
  carries it. `lib/game/spawns.ts`. `[exe]` for the branch, `[measured]` for the
  survey.

- **In a game of one, the player's pigs stand on the markers of their
  careers.** The loader builds the squad one pig per player marker, the
  roster's slots in the file's order, and then moves them (`turns/notes.md`
  § Who acts FIRST, 0x4A64E5..0x4A6802, on one player at 0x4A633A). `[exe]`
  - Each marker's class is made a key: GR_ME's 0 stays 0, a heavy's 1..3 is
    3, an engineer's 5..7 is 7, a spy's 8..10 is 10, a medic's 11..13 is 13,
    and COMMANDO's 4 and the heroes' 14..16 are 16 (0x4A6506).
  - The keys are taken in the order 13, 10, 3, 7, 16, 0 (the table 0x4D9648),
    and each marker of a key, in file order, takes the first pig down the
    roster not yet placed whose rank it asks for. A grunt's marker asks
    lowest rank first and a top marker highest first, over the classes by
    rank `0 11 5 8 1 12 9 6 2 13 7 10 3 4 14 15 16` (0x4D9600). A career's
    marker asks for its key and the two ranks above it, a defect
    ([exe-fixes.md](exe-fixes.md)): an HV_ME never asks for a GUNNER or a
    BOMBARDIER (0x4A65DD), who reaches it only as a pig left over.
  - Pigs left over take the markers left over, in order (0x4A66B1).
  - A moved pig takes its marker's position, inside bit and parachute bit
    (0x4A6704..0x4A6802). Its facing, its record and its fallback spot stay
    those of the marker it was built on, and the turn order stays the
    roster's.

  A game of two or more players does not move anyone (0x4A633A). On the
  campaign's maps of grunts' markers only, a squad lands as it is listed.
  `careerMarkers`, `lib/game/careerMarkers.ts`, through `mapSquads` in
  `lib/game/muster.ts`; `unit/careerMarkers.spec.ts`,
  `e2e/002/career-markers.spec.ts`.

- **Every kind-0 record is a body, whatever its size, but for the flowers, the
  grass and the animals.** Field 11 picks the collision shape, kinds 0 and 1
  are both boxes (`objects/pog-format.md` § Field 11; the bridge, ramp, step
  and roof pieces are kind 1, [bridges-and-ramps.md](bridges-and-ramps.md)),
  and the sweep walks every box with no test of its size (0x406BB0,
  `movement/sweep.md`). Two kinds of record are taken out of the physics at
  birth, by bit 0 of `[body+0x44]`: `FLOWERS`, `FLOWERS2`, `FLOWERS3`, `GRASS`,
  `GRASS1` and `GRASS2` (0x48D46B, `objects/breakable-box.md`), and the animals,
  of which the maps place only `FISH` (0x4387A2, `objects/animals.md`). A pig, a
  vehicle and a round pass through them and no blast hurts them (0x406A3F,
  `movement/pairing.md`). `lib/game/bodiless.ts`. `[exe]`

  `[measured]` over the 61 shipped maps, the records one unit square (64 × 64
  of the world's units, `unit/bodiless.spec.ts`, `e2e/002/objects.spec.ts`):

  | body | record | maps |
  | - | - | - |
  | yes | `S1W01PPP` 10 | BOOM 10 |
  | yes | `WIND2V` 10 | DESVAL, DEVI, GUNS, ONEWAY, TESTER, TRENCH, TWIN, ZULUS 1 each, SNIPER 2 |
  | yes | `BRW01PPP` 2 | RUMBLE 2 |
  | yes | `CHIM` 2 | EYRIE, ROAD |
  | yes | `LAMP` 2 | RUMBLE, ZULUS |
  | yes | `PIST` 2 | FINAL 2 |
  | no | the grass 569 | BRIDGE 112, DESVAL 88, DEVI 11, EYRIE 12, ROAD 56, RUMBLE 27, SEPIA1 12, TESTER 184, TRENCH 43, ZULUS 24 |
  | no | the flowers 178 | BRIDGE 19, DEVI 4, EYRIE 44, MASHED 54, ROAD 26, RUMBLE 9, SEPIA1 3, TRENCH 19 |
  | no | `FISH` 292 | the 13 maps of `objects/animals.md` |

  A crate is a pickup exactly when it carries something.
