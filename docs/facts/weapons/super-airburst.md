# The super airburst (32)

- `[exe]` **A SUPER AIRBURST is the airburst's row with less reach and more
  bite.** Record 0x4D7D00 has +0x10 = 0x185, id 389, kind 1, and +0x14 low
  byte 1, the gauge (`weapons/cluster.md`; 32 is in the gauge list at 0x493796,
  `weapons/fire/gauge.md`). Row 1 (0x4C2058) is row 0 to the dword bar two: a
  blast field of 1024 against the airburst's 1536, and fifty points against
  forty. The same contact class (0x43200C), the same unread fuse of 125.
  `lib/game/grenade.ts`, the row of skill 32. No kit carries it; a crate can
  (`unit/weapons/unclaimed.spec.ts`).
- `[exe]` **It bursts for fifty, then lets go TWO WHOLE AIRBURSTS.** Its
  destructor (0x433763) draws effect 0x5A, then loops twice (0x433986): each
  child is id 0x184 = 388, the airburst's own shell, at aim 0x3E8 and charge
  0x9C4, its yaw the shell's own less 0x800 a child (0x4338A6..0x4338B8) — so
  the two go half a turn apart — and its height 40 above the one before
  (0x4338D1..0x4338E0). The camera re-seats on the second (0x433907..0x43394C).
  Each child is then an airburst, forty points and five twenty-point
  sub-shells ([airburst.md](airburst.md)): one blast and twelve after it,
  50 + 2 × (40 + 5 × 20) = 330 on one body at the worst. `Lob.scatter` with
  the airburst as its child, thrown at `lobs.ts`'s detonation seam.
  `unit/superAirburst.spec.ts` fires one through the real attack.
- `[exe]` **Its two children draw effect 0x53, parameter row 1, not 0x5A.** The
  super sets the global `[0x51BAB8]` to 2 after its own blast (0x4337FF), and an
  airburst that bursts while it is set decrements it and draws 0x53
  (0x433431..0x43343D) where it would draw 0x5A. The global's address appears
  four times in the exe (0x4333DD, 0x433433, 0x43343F, 0x433801), none of them a
  reset, and a doused shell's destructor quits before its arm (0x4328C9): a
  child that drowns leaves the mark for the next airburst. `lobs.ts` keeps the
  count (`Lob.marks`, `Lob.marked`) for as long as the battle's lobs live.
- `[exe]` **A second FIRE press bursts it where it flies**, as it does the
  airburst: row 1's +0x1D is 1 (`weapons/missiles.md`, 0x435B90). Its fifty
  go off in the air and its two airbursts leave from there.
  `unit/handDetonate.spec.ts`.
- `[exe]` **A press after it has burst bursts both its airbursts where they
  fly.** Its arm chains the two behind itself and hands the pig's pointer on
  (0x433995..0x4339A1, 0x4358CA..0x4358D9): the press goes to the first and
  passes on to the second (0x435E6F), and both carry the flag
  (`weapons/missiles.md` § Which shots one press reaches). Once the first has
  burst on its own the pointer is nobody's ([airburst.md](airburst.md)) until
  its five sub-shells are gone too, and then it is the second's.
  `lib/game/shotChain.ts`; `unit/handDetonate.spec.ts`.
- `[exe]` **Its report is the airburst's.** Its fire arm is 31's, 0x47AF2A:
  `L_MORT` at volume 100 and pitch 95 (`weapons/cluster.md`), once a throw —
  its two airburst children are made by its destructor (0x433763, whose one
  play is sound 12), not by the fire arm, and make no report.
  `BARREL_SOUND` 32 in `src/renderer/src/audio/battle.ts`;
  `unit/barrelSounds.spec.ts`, `unit/superAirburst.spec.ts`.
- `[exe]` **Its own burst is the airburst's, row 3: grey puffs, and no
  fireball.** The destructor's 0x5A (0x433763) reads parameter row 3
  (`effects/rows.md`, § Row 3; [effects.md](../effects.md)). `AIRBURST_EFFECT`
  in `lib/game/effects.ts`; `unit/mortarBurst.spec.ts`.
- `[exe]` **It flies as `WE_SUPAB`, like the airburst.** Its id 389 is
  `WE_SUPAB` in the name table (`objects/name-table.md`) as 388 is, and the
  hand holds the same `airbrst`; its two children are row 388 and fly as the
  airburst does ([airburst.md](airburst.md)). `PROJECTILE_MODEL` in
  `lib/game/ammo.ts`; `unit/projectileModels.spec.ts`.
