# A thrown lob meets a pig: it bounces off, and the pig takes nothing

Read in `weapons/fire/lob-pig-touch.md`. The lobs on a fuse: the GRENADE, the
CLUSTER and its bomblet, the HE GRENADE, the ROLLER, the three gas canisters,
the SUPER GRENADE, the launcher's grenade and the MEDICINE BALL, in the air or
rolling; and 59's FIRE BOMB, by its box. `settle` and `pigsStruck` in `src/lib/game/lobs.ts`;
`unit/lobPig.spec.ts`.

- `[exe]` **It touches a pig with its sphere of 64** against the pig's box,
  160 × 320 × 160 from its feet up (0x404200, 0x4322AE, 0x466F19): when its
  middle is 144 from the pig's on a side, 177 at a corner, and 384 over the
  ground on the head. Level with the top face the corner is a square
  (`movement/box-sphere.md`).
- `[exe]` **It bounces off the face it touched, and does not burst.** A pig on
  its feet is asleep in the physics and is a wall of the lob's OWN material
  (0x4139B0 → 0x414010), so the pair is the lob's twice over: a restitution of
  0.64, and a friction of 0.09 for the GRENADE, the CLUSTER and the SUPER
  GRENADE, 0.16 for the bomblet, 0.25 for the HE GRENADE, the canisters, the
  launcher's and the ball. The ROLLER's own is a thousandth, so it stops
  against the pig and does not come back.
- `[exe]` **The pig takes nothing**: no damage, no push, no change of its turn.
  The projectile's handler goes past the damage and the click for a pig's body
  (0x4382D6) to a burst that is a contact round's alone (0x438462), and the
  pig's turns every one of these kinds away (0x478710). So the bounce is silent
  and the fuse runs on.
- `[exe]` **A pig in the air takes its half of the push.** Jumping, falling or
  thrown it is awake: the two share the impulse over 30 each, by their relative
  speed and the two pairs multiplied (0x413A44..0x413FEB, 0x4122E0). Then its
  own airborne arm runs, a thrown pig's spin halved and its pair stepped
  (0x4776D2..0x47777A), but never the fall damage, which is passed over for a
  projectile (0x4776EF). `src/lib/game/lobPig.ts`,
  `src/lib/game/battle/lobbedPig.ts`.
- `[exe]` **One under a canopy loses it** (0x4776B4, 0x47788A..0x477893), falls
  on as a thrown pig and is shoved the same; no other arm runs on that touch.
- `[exe]` **The thrower is passed for the first ten frames.** The fire arm puts
  the count at 10 and takes the thrower's body out of the world (0x47B1CD,
  0x47B1DB); its update counts it down after the step (0x46D17F..0x46D19A), so
  the eleventh step is the first to meet it. The lob's own first touch of
  anything, the ground included, brings the body back from the next step
  (0x43828C..0x4382A0, 0x437869..0x43787D). What a burst lets go and what an
  airship drops hold nobody. `src/lib/game/launchHold.ts`.
- `[gap]` **The thrower is out for its own shot alone here**; in the exe it is
  out for every other round and blast too: senyaak/pigs-of-worldwar#739.
- `[exe]` **The other lobs.** An armed contact round bursts on a pig
  ([blast.md](blast.md)); a laid charge or a mine coming down on one is stilled
  there ([laid-charge.md](laid-charge.md)); a fire-rain droplet ends on it
  ([fire-rain-droplet.md](fire-rain-droplet.md)).
- `[gap]` **A contact round that is not armed yet still passes through a pig**:
  senyaak/pigs-of-worldwar#777.
