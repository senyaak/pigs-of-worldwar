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
  `e2e/001/multiplayer.spec.ts`). On LIBERATE, the map DONE opens, the one-
  and two-player records are the same. `[exe]`; `[measured]` for LIBERATE.

- **The POG stores true world coordinates**, paired to geometry in the map's own
  `.MAD` by NAME, with y an ELEVATION of the model's CENTRE — so props hover
  their own half-height by design. The turn is `phi = yaw − π/2`, pinned to the
  QUARTER (not the sign) by CAMP's iron gate. Every name that fails to resolve
  ends in `_ME`: those are the pig spawn markers, class in `type`.
  `objects/notes.md`. `[exe]`

- **A map's spawn side bit is a SLOT, not a nation.** DEVI carries slots 2 and
  4 and OASIS 1 and 5, with no slot 0 on either, and both are campaign maps.
  Which side is the PLAYER'S is record `+0x58` bit 0, which `Map::Load` tests
  before it looks at the side bits (0x4A5D2A); exactly one side per shipped map
  carries it. `lib/game/spawns.ts`. `[exe]` for the branch, `[measured]` for the
  survey.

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
