# The Detail Level

The launcher's third list ([launcher.md](launcher.md)). It picks the pigs' models
by distance and the map's trees, and nothing else: not the ground, the sky, the
fog, the other props or the effects (`frontend/detail-level.md` § What the player
sees).

## The pigs

- `[exe]` **A pig is drawn in one of its class's three models**, by how far in
  front of the camera its own place lies:

  | level | finest | middle | coarsest |
  | - | - | - | - |
  | High | nearer than 1500 | 1500 to 4500 | from 4500 |
  | Medium | never | nearer than 1500 | from 1500 |
  | Low | never | never | always |

  1500 is about three tiles. The two distances are dll 0x1000FD2D..0x1000FD73,
  the pick dll 0x10011F8A..0x10011FCA, both tests strict. The three of a class are
  a triple of `british.mad` in its order: `pcgru_hi`, `pcgru_me`, `gr_hi`. Code:
  `lib/game/detailLevel.ts`, `three/soldiers.ts`, `three/pigBodies.ts`,
  `three/battle/bodies.ts`; specs `unit/detailLevel.spec.ts`,
  `unit/pigBodies.spec.ts`, `e2e/002/detail-level.spec.ts`.
- `[exe]` **A hat and whatever the pig holds do not change** (dll 0x1000DC03,
  0x1000DC37, 0x1000DC6B). Nor does anything the rules measure: a body's size is
  taken off the middle model at every level.
- `[exe]` **The menus' pigs follow the level from the end of the first battle
  on; before it they are drawn at High's distances** whatever the launcher said,
  which are the ones the library starts with (dll 0x1002ECA0, 0x1002ECA4, the call
  0x47E5F8). They all stand nearer than 1500 — the load screen's grunt from 112 to
  1000, SELECT TEAM's pig at 1000 — so after a battle they are the middle model at
  Medium and the coarsest at Low. Code: `createDetailInForce`,
  `three/overlayPig.ts`, `ui/teamScreen.ts`.

## The trees

- `[exe]` **At High each bush becomes its "H" version and each tree one of its
  two or three "H" versions at random**, each moved up or down a little, its
  collision box with it. At Medium and at Low it is the other way: the few "H"
  pieces a map places itself become the plain ones. 0x4A7240;
  `frontend/detail-level.md` § The tree swap has both tables. Code:
  `lib/game/treeSwap.ts`, called by `ui/battle/open.ts`; specs
  `unit/treeSwap.spec.ts`, `e2e/002/detail-level.spec.ts`.
- `[exe]` **The random picks come out of the load's stream, one a tree**
  (0x4AE3E0), and nothing for a bush or a stump. The battle's own rolls come out
  of a stream of its own, seeded apart (`lib/game/engine.ts`), so the level moves
  none of them; every load picks afresh, RETRY's too. A battle the debug console
  opens (`pow.open`) picks the same trees each time.
- `[exe]` **At High nobody hides as a bush or a tree.** HIDE's list has the plain
  names only (0x47D450: no kind over 87, 0x47D457, and the "H" ones are 88..103),
  and the map's plants all have the others: the pig passes for a cactus near
  enough, or for the crate. `lib/game/hide.ts`; spec `unit/treeSwap.spec.ts`.
- `[exe]` **On SNAKE, DEMO, DEMO2 and EASY the trees are not drawn at High**,
  their boxes standing all the same: [exe-fixes.md](exe-fixes.md).

## A network game

- `[exe]` **Low pigs and plain trees on every machine**, whatever each player's
  own setting is (0x486155..0x48615E, 0x4A725E). The rule is built
  (`battleLevel`, `swapTrees`). The NETWORK screens start a network game
  ([network-screens.md](network-screens.md)), but the battle does not know it
  is one yet: `NETWORK_GAME` in `ui/battle/open.ts` is false until
  senyaak/pigs-of-worldwar#718.
