# The launch hold: a shot leaves its shooter, then hits it like anyone

`weapons/projectile-contacts.md` § Meeting its own shooter. One count and one bit,
`src/lib/game/launchHold.ts`, asked by everything that flies and every blast;
`unit/launchHold.spec.ts`.

- `[exe]` **A shot that comes back hits its shooter for all it has**, damage and
  shove: nothing on the way from the touch to the damage asks whose the shot is
  (0x4381F0, 0x477390, 0x478710). A rifle round fired straight up comes down on the
  pig for its twenty points.
- `[exe]` **While it leaves, the shooter's body is out of the world**, for ten frames:
  every fire arm that builds a projectile, except those of 35..38 and 50, writes the
  count `[pig+0x1A2]` and raises bit 0 of the body's `[+0x44]` (0x47A241..0x47B796). The
  first ten frames pass the pig and the eleventh meets it: the pig's update counts
  after the physics step (0x46D17F..0x46D19A).
- `[exe]` **Out for everyone's shots and blasts, not only for its own**: the step's
  pairing and a blast's sweep leave such a body out (0x416867, 0x4171A8, 0x406A3F).
  Another side's round, a mine, a rocket beside it: none of them touches it. A blade
  does, whose strike asks nothing of the body (0x475A00), and so does the scope's
  line (0x4082C0).
- `[exe]` **It ends early at the shot's first touch** of anything: an object
  (0x43828C..0x4382A0), the ground or water, a skim too (0x437869..0x43787D). The body
  is back from the next step, and already back for the blast that touch sets off, so a
  rocket at its shooter's feet does hurt it. FIRE setting a shot off in the air ends it
  at once (0x435E57..0x435E6A). A blast that reaches the shot ends it a frame later.
- `[exe]` **A burst's every round starts the count again** (`weapons/fire/burst.md`),
  so the pig is out from its first round to ten frames after its last. A round of it that
  touches something brings the pig back only until the next one leaves, and each round's
  own first frame always passes its shooter: the sweep comes before that step's touches
  are handed over (0x4A8945, 0x4A8955).
- `[exe]` **A shotgun has one count for its ten pellets**, and only the tenth, the one
  the camera rides, ends it early: the other nine are made with no owner (0x47A87B),
  and nobody's shot ends nothing (0x437869, 0x43828C).
- `[exe]` **A mount's own gun takes the MOUNT out**, not the pig in it: the BIG_GUN,
  the PILLBOX, the TANK and the AM_TANK (39..49: 0x47B46D, 0x47B538, 0x47B603,
  0x47B6CE, 0x47B788). Rounds pass through it, blasts leave it alone, and it hides
  nothing behind it from them. The pig inside is out for as long as it sits there
  (0x46A3F4, 0x46A0ED).
- `[exe]` **SHOCKWAVE's count is two** (0x47CCC8), enough for its own burst to pass
  its ace ([shockwave.md](shockwave.md)). What is laid (35..38), what a burst lets
  go and what an airship drops hold nobody.
- `[exe]` **The JETPACK (50) takes its rider out with no count**: bit 0 alone, for the
  whole ride (0x47C877; [jetpack.md](jetpack.md)).
- `[gap]` **A shot that touches another shell in the air**, a round, a rocket or a lob,
  ends its shooter's hold in the exe, the handler asking for the owner before it asks
  what it touched (0x43828C). Here shells whose touch does nothing are not paired at
  all: senyaak/pigs-of-worldwar#1763.
- `[gap]` **A hidden pig that fires** is back in the physics once its count is over,
  still a bush (0x476D22, `weapons/hidden-pig-fires.md`), which only a battle of several
  sides can show. Here it stays out: senyaak/pigs-of-worldwar#870.
