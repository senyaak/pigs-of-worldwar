# A crate with nothing written in it hands over a roll

`skills/random-drop.md`, `skills/crate-makers.md`; `lib/game/crateRoll.ts` (the roll),
`isPickup` in `lib/game/obstacles.ts`. Specs `unit/emptyPickups.spec.ts`,
`e2e/000/unwritten-pickups.spec.ts`.

- `[exe]` **Every record of the crate kinds is a pickup**, a promotion point too,
  whatever its field 14 (0x4A5B40..0x4A5C0C), and the touch asks for the kind alone
  (0x4667DB..0x466829). Field 14 at 19 says that fields 15 and 16 are its contents; with
  anything else there both are −1 (0x4A5B99) and the fields are not read.
- `[measured]` **Sixteen records have nothing written**: a CRATE1 on RIDGE and one on
  CMASS, eleven CRATE4 (DEMO2 one, ICEFLOW six, SEPIA1 four), two CRATE2 on TWIN and
  BAY's PROPOINT. CMASS's field 14 is 20, a command: it is a rolled crate like the others,
  and the command runs when it is taken. The training ground has none: its records of
  field 14 at 20 to 23 are its dummies, its bridge, its house's door and twelve of its
  trees.
- `[exe]` **A weapon crate** gives 1, 2 or 3 rounds at seven, two and one in ten
  (0x46548E..0x4654B2), and then one of 31 skills, each as likely (0x4654B4..0x4655C7):
  5, 6, 8, 9, 10, 14..18, 20, 21, 22, 24, 25, 26, 28, 29, 31..38, 50 and 56..59.
- `[exe]` **A health crate** gives 10, 20 or 50 points at ten, five and one in sixteen
  (0x465931..0x465960); the 20 in the records of TWIN's two is never read. The draw is made
  for every health crate and thrown away for one with an amount.
- `[exe]` **The roll is made as it is taken**, by whichever pig: nothing shows what is in
  it before, and the crate itself keeps its −1. So one that comes back in a death match
  ([death-match.md](death-match.md)) is rolled anew: the reset writes neither its skill nor
  its amount (0x464680).
- `[measured]` **Most of them wait for a handover** ([counted-crates.md](counted-crates.md)):
  TWIN's for the 10th and the 15th, SEPIA1's for the 1st to the 4th, ICEFLOW's, DEMO2's and
  BAY's point for the 255th. RIDGE's and CMASS's lie there from the start.
