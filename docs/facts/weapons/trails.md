# The trails: the smoke a projectile, or a pack let go, leaves behind it, and a flame's fire

Every trail is a parented effect that follows what it hangs on and lays
puffs each frame. Five are built: 0x14, 0x15, 0x16 and 0x17 lay along the way
they came, and the flame throwers' 0x1B lays a line ahead of its flame. The
code: `lib/game/trail.ts` and `lib/game/flameTrail.ts` (what each lays),
`lib/game/trailMap.ts` (who carries which), `lib/game/trailHang.ts` (where one
stands), `lib/game/projectileEffects.ts` (when it is made, how it follows and
what ends it). Each is an entry of the battle's list of effects
([../effects.md](../effects.md)), drawn by `three/trailArt.ts`. Specs:
`unit/trail.spec.ts`, `unit/flameTrail.spec.ts`, `unit/trailMap.spec.ts`,
`unit/trailHang.spec.ts`, `unit/projectileEffects.spec.ts`,
`unit/projectileEffectsBattle.spec.ts`, `unit/jetpackDoused.spec.ts`,
`e2e/002/trail-paint.spec.ts`.

## What each effect lays

- `[exe]` **The update's arm map is indexed from id 2** (`[+0xA4] − 2`,
  0x48A9BD; `weapons/fire/rocket-trail.md`, corrected for
  senyaak/pigs-disasm#243). Each effect's Init lays ONE particle of its arm's
  own type where the effect is made (0x488CCC, 0x488D87, 0x488DB2, 0x488D6D;
  `weapons/fire/round-trails.md`).
- `[exe]` **0x14, the rocket's: two type-0x14 puffs a frame**, one halfway
  along the way the effect came this frame and one where it is now (0x48ACFE,
  0x48AD19..0x48AD93). Type 0x14 is grey 0x4210, size 2, growth 6, age step
  8, jitter 30, no gravity (0x486EEB, `effects/jetpack-exhaust.md` § The
  particle types): drawn at ages 8 to 96, twelve frames.
- `[exe]` **0x15, the grenade's: six type-0x16 puffs a frame**, evenly along
  the way it came (0x48B024; `weapons/fire/grenade-trail-and-friction.md`).
  Type 0x16 is grey at brightness 8, size 1, growth −1, age step 0x14, no
  jitter, no gravity, no velocity (0x486F8D): a dim puff that shrinks where
  it was put and is gone in five frames.
- `[exe]` **0x16, the shotguns': three type-0x19 puffs a frame**, evenly
  along the way it came (0x48B0F5, `weapons/fire/round-trails.md`). Type
  0x19 has type 0x16's setter, 0x486F8D (the type table 0x4871D0).
- `[exe]` **0x17, the airburst children's: two type-0x15 puffs a frame**,
  halfway and at now, as 0x14's (0x48AF85). Type 0x15 is grey, size 1,
  growth 2, age step 0x1E, jitter 0x14, no gravity (0x486F62): three frames.
- `[exe]` **Each has room for so many**: 0x14 and 0x15 thirty, 0x16 fifteen, 0x17
  six (the count table, 0x487D34..0x488088), each spawn refused by itself at that
  (0x48A91C..0x48A923). 0x14 never meets its thirty; 0x15 lays five of its six and
  0x16 two of its three on the fifth frame, Init's particle being one over; 0x17
  lays one on its third frame and none on its fourth.
- `[exe]` **The arm runs before the particle loop** (0x48A68F, 0x48A6AB..
  0x48A788): a puff is laid, then shaken, moved and aged the same frame.
  Puffs are setter particles drawn by the setter's law (`three/moteSprite.ts`).

## Who carries which

- `[exe]` **The update's once-only map** takes the kind straight through the
  55 bytes at 0x436D68 into the seventeen arms at 0x436D24
  (`weapons/fire/constructor-other-switch.md`, whose script
  `update-effect-map.py` asserts the table):
  - 0x14 at the projectile: kinds 0 and 1 (31 AIRBURST, 32 SUPER AIRBURST),
    5..10 (the BIG_GUN's shells and 29 BAZOOKA), 42 (28 MORTAR), 48, 49 and
    51 (the tanks');
  - 0x14 hung 200 behind: kinds 34, 35 and 46 (16 GUIDED MISSILE, 34 HOMING
    MISSILE, 15 ROCKET) — below;
  - 0x17: kinds 11 (the airburst's children) and 50 (the tank shells'
    sub-shells, not built as projectiles yet);
  - 0x15: kinds 12..17 (the guns), 36 and 54 (the darts), 44 (45 HEAVY
    M-GUN);
  - 0x16: kinds 18 and 19 (12 SHOTGUN, 13 SUPER SHOTGUN);
  - 0x1B: kinds 23 and 45 (the flame throwers);
  - none: every other kind, among them 2, 3, 4 (41 GAS SHELL) and the laid
    charges' 52 and 53.
- `[exe]` **The grenade family lays 0x15 from its constructor**, kinds
  24..33 and 37 (0x43247B; `weapons/fire/grenade-trail-and-friction.md`),
  which the update's map sends to the exit.
- `[exe]` **The MINE SHELL hangs 0x14 on its five children**, kind 38, from
  its destructor (0x434A99, 0x434BBD; `weapons/cluster.md` § 40 ARTILLERY
  CLUSTER). A MINE out of a hand is kind 38 too and lays none: the map sends
  the kind to the exit (0x436D68) and the lay arm hangs nothing
  (0x47B2C8..0x47B3AC). `lobTrail` in `src/lib/game/trailMap.ts`.
- `[exe]` **A pack let go carries 0x14** at offset zero, hung by the let-go
  (0x435E1B), and it rides a doused pack down ([jetpack.md](jetpack.md)).

## The flame throwers' 0x1B

Read in `weapons/fire/flame-trail.md` (senyaak/pigs-disasm#865): Init
0x488E77, the update's arm 0x48B19D.

- `[exe]` **A line of five ahead of the flame, every frame.** Init and every
  update lay five type-0x1A puffs from where the flame is now forward, the
  k-th `trunc(k·D / 5)` past it, k = 0..4 (0x488E97, 0x48B1AC..0x48B23C). `D`
  is the flame's pitch and yaw at birth as a vector of length 128, each word
  truncated (0x487780..0x48789A): the way it was sent (0x4A9100), kept
  (`[+0xB8..+0xBC]`), never the way it came. For a level flame the puffs
  stand 0, 25, 51, 76 and 102 ahead; they do not move. The remake takes the
  direction from the velocity the round is made with.
- `[exe]` **Type 0x1A** (0x486FA2): grey 0x4210 at brightness 0x16, size 0,
  growth 3, age step 9, jitter 10, no gravity — a point that swells to about
  360 across and fades over eleven frames.
- `[exe]` **Sixty at most** (the count table, 0x487DE3). The update skips its
  five when sixty are up as it starts (0x48B19D), and each spawn is refused
  by itself at sixty (0x48A91C..0x48A923). About ten frames in the trail is
  full, the line comes short or not at all for two or three frames, then the
  oldest ten die together and five a frame come again.
- `[exe]` **Two drops, one update in three.** `rand() % 3` zero (0x48B24B)
  lays two type-0x1B at the position of slot `rand() % count` of the
  effect's particle array (0x48B25B, 0x48B2DD): a live puff, or a dead one
  where it died, since a spawn takes the first dead slot (0x48A890). They
  move at the flame's velocity / 512, truncated (0x48B29D): nothing, at a
  flame's 149 a frame. Type 0x1B (0x486FB5): grey at brightness 0x20, size 1,
  growth −1, age step 10, jitter 10, gravity 5 — a brighter drop that
  shrinks and falls about 225 over nine frames.
- `[exe]` **It lays while the flame flies** — from its second frame (row
  +0x14 is 0 for kinds 23 and 45) to its last, after its 20 or on touching
  something — and what is up fades out within eleven frames after
  (0x48A607, 0x48A9A4).
- `[exe]` **It is fire, added to the picture.** Both types draw `ptp0`, entry 0 of
  `expltims.mad` (0x486FFD, 0x486FC9, 0x489D36..0x489D58), dark red through orange to
  near white (`effects/particle-sprite.md` § The puff textures), with flags 0x5A
  (0x489D9D): the light is the texel times the particle's fading grey, 125 of 255 on a
  puff's first frame and 180 on a drop's, so it brightens what is behind it and darkens
  nothing. `three/trailArt.ts`, `three/puffPool.ts`; the paint check is
  `e2e/002/trail-paint.spec.ts`.
- `[gap]` The smoke of the other four wears a soft blob, where the exe's wears a puff of
  `expltims.mad` ([#1568](https://github.com/senyaak/pigs-of-worldwar/issues/1568)).
- Not kept: the setter's `[+0x1F]` byte of a type-0x1A puff, which the draw
  does not read (`effects/fire-rain-flame.md`); its roll is taken
  (0x487005..0x487011).

## When a trail is made

- `[exe]` **The update's trail is made on the projectile's second counted
  frame**: the dispatch is taken on the update the age `[proj+0xA4]` reaches 2
  (0x43674D), and the age counts only in states 2, 4 and 5
  (0x43672D..0x436738), ahead of the state machine. A row with an arming delay
  (`+0x14`) starts in state 0, which counts none (`weapons/fire/past-its-life.md`)
  and is left on the frame its timer is PAST the row's count (0x436961): the
  airburst's children, armed in one, are out of it on their second frame and get
  their trail on their fourth; the homing missile, armed in twelve, on its
  fifteenth, its second frame of seeking. Every gun's round, the rocket and the
  guided missile arm in none (`weapons/fire/round-trails.md`).
- `[exe]` **The constructor's, a destructor's and the let-go's are made with
  their carrier**, and lay along on its first frame.
- `[exe]` **The update's has its own first update in the frame that makes it when
  anything stands behind the projectile in the world's list**, and a frame later
  when nothing does (0x4A896B, `effects/child-first-update.md`). So a burst's
  rounds lay at once, and so does any shot whose muzzle effect is still up behind it on its
  second frame, 15 ROCKET's among them ([../effects.md](../effects.md)); the homing
  missile's trail, made on its fifteenth frame, finds its own muzzle's long over. `unit/muzzleFlash.spec.ts`.
- `[gap]` **A trail stands one move further on than the exe's**
  ([#1702](https://github.com/senyaak/pigs-of-worldwar/issues/1702)). The exe's step runs
  the physics and then the walk of updates (0x4A8945, 0x4A895A), and a projectile is
  built inside a pig's update, in that walk, which goes on to it at once (0x4A896B): its
  k-th update has k − 1 moves behind it. So a thrown grenade's trail is first updated
  where the grenade was born, and a round of 300 is 299 out when its trail is made. The
  engine moves a projectile in the frame that fires it, so its k-th frame has k moves:
  one move on for the grenade, 598 for the round. The projectile itself is at that place
  on that frame, trail or none.
- `[exe]` **What ends one.** Its projectile gone, it lays nothing more and fades
  (0x48A607). Water takes it at once, puffs and all, off any projectile it
  douses (0x437E0B..0x437E29) but a pack let go, whose exhaust stands first and is
  taken for it ([jetpack.md](jetpack.md)); and so does the first touch of a mine
  shell's child (kinds 38..41), of the ground (0x437F82..0x437FA0) or of a body
  (0x43850A..0x438530). `unit/projectileEffectsBattle.spec.ts`.

## The missiles' 0x14, 200 behind

- `[exe]` **It stands 200 behind the missile along its last frame's
  movement**: 0x4367AD passes the offset (0, −200, 0) with the rotate
  argument 1, and 0x48A3D0 turns it by the missile's matrix, whose +y is the
  frame's movement over its length (0x48A428..0x48A488, 0x436163..0x436297;
  `weapons/fire/rocket-trail.md` § Where 0x4367AD hangs its 0x14,
  senyaak/pigs-disasm#352). It swings round behind the missile as its path
  turns; a frame the missile does not move keeps the last frame's matrix.
- `[exe]` **The first position stands on a stale rotate byte, a defect of
  the exe**: 0x487620 takes it (0x487756) before it writes the byte
  (0x4878DB), so the offset is turned by whatever the effect slot last held.
  A slot no effect has used holds 0: the first puff stands 200 straight below
  the missile, and the next frame's halfway puff is measured from there. The
  remake's slots do not hand the byte on yet, so every missile trail is
  born in a fresh one ([../exe-fixes.md](../exe-fixes.md)). The reused slot's case —
  the first puff turned behind the missile when the slot's last effect left
  a byte of 1 — is left to what else a slot hands on,
  [#763](https://github.com/senyaak/pigs-of-worldwar/issues/763).
