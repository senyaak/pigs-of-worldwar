# B19. THE WEAPONS SUITE — built 2026-09-01, and the holes it found

Play, straight after the level-2 work: "значит можно писать тесты на оружия? у
нас вообще есть такие? я б как отдельный сьют хотел — и каждый класс отдельный
подсьют — и отдельно то чего в классах нет вообще". Built as asked:
`unit/weapons/`, its own Playwright project (`npm run test:weapons`), one
`test.describe` per class in a file per CAREER, and `unclaimed.spec.ts` for the
thirty-one skills no kit carries. 81 tests. `docs/testing.md` has the shape and
`unit/weapons/kit.ts` the argument for driving the REAL `createAttack`.

`unit/kits.spec.ts` is gone into it — three of its four tests are now made per
class, and the fourth (a battle arming every pig from its own class) moved
whole.

**What the suite is FOR** is one assertion made seventeen times: every skill in
this class's kit answers the fire key. The failure is silent — no round, no
turn, no sound — and the map of it now reads:

| classes | inert skills in the kit |
| --- | --- |
| 0 GRUNT … 2 BOMBARDIER, 5–13 | none |
| 3 PYROTECH | 31 |
| 4 COMMANDO | 31, 50 |
| 14 HERO | 31, 50, 53, 57, 58 |
| 15, 16 ACE | 31, 50, 53, 56, 57, 58, 59 |

So **every class a campaign can reach below the COMMANDO is finished**, and
everything unbuilt lives from the PYROTECH up.

**And the suite found one thing nobody had asked**: a CRATE reaches further
than any kit. Which skills the shipped maps really hand over is now measured
([../facts/weapons/reachable.md](../facts/weapons/reachable.md)). Of the
inert skills, 16, 31, 32 and 34 come in crates on campaign maps. The artillery
39–44, the pillbox's 45–46 and the tank's 47–48 are fired from a mount a
campaign map places. 49 is skirmish only.

A smaller one, written down and not built:

- **38 SUPER TNT's two tables disagree.** `weaponLayer` puts it in the
  `charge` family through `isPlanted`, so it would get the plant control set —
  but `attack.ts` opens that branch on `isLobbed || isMine` and 38 is neither.
  It is not latent: crates on TWIN, GUNS and DESVAL and the objective drops on
  MASHED and MEDIX hand it over in the campaign.

**What the coverage survey turned up beside it** (a read of every spec in
`unit/` and `e2e/` against the 36 carried skills), worth picking off in that
order:

- **weapon SOUND is asserted for exactly one skill**, 29 (`e2e/002/bazooka`).
  `BARREL_SOUND[6]` and the new `[28]` are unpinned.
- **the AI prices only 3, 7, 11, 19 and 37.** Nothing prices a gas, a mine, a
  heal, a steal or a mortar — and the mortar's is the pitch bisection this
  session added, which is the newest of them.
