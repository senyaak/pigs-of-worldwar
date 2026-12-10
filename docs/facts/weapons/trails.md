# The trails: the smoke a projectile, or a pack let go, leaves behind it

Every trail is a parented effect that follows what it hangs on and lays grey
puffs along the way it came each frame. Four are built: 0x14, 0x15, 0x16 and
0x17. The code: `lib/game/trail.ts` (what each lays), `lib/game/trailMap.ts`
(who carries which), `lib/game/trailHang.ts` (when it is made and where it
stands), drawn by `three/trailArt.ts` from `three/grenades.ts`,
`three/shots.ts`, `three/missileTrails.ts` and `three/jetpackArt.ts`. Specs:
`unit/trail.spec.ts`, `unit/trailMap.spec.ts`, `unit/trailHang.spec.ts`,
`unit/jetpackDoused.spec.ts`.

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
  CLUSTER).
- `[exe]` **A pack let go carries 0x14** at offset zero, hung by the let-go
  (0x435E1B), and it rides a doused pack down ([jetpack.md](jetpack.md)).
- `[gap]` **0x1B, the flame throwers', is not built**: its arm 0x48B19D is not
  read (senyaak/pigs-disasm#865). A flame thrower's round lays nothing until
  it is.

## When a trail is made

- `[exe]` **The update's trail is made on the projectile's second counted
  frame**: the dispatch is taken on the update the age `[proj+0xA4]` reaches 2
  (0x43674D), and the age counts only in states 2, 4 and 5
  (0x43672D..0x436738). A row with an arming delay (`+0x14`) starts in state
  0, which counts none (`weapons/fire/past-its-life.md`): the airburst's
  children after one frame, the homing missile after its twelve — its trail
  is made on its second frame of seeking. Every gun's round, the rocket and
  the guided missile arm in none (`weapons/fire/round-trails.md`).
- `[exe]` **The constructor's, a destructor's and the let-go's are made with
  their carrier.**
- The remake lays nothing the frame a trail is made but Init's particle, and
  lays along from the next frame.

## The missiles' 0x14, 200 behind

- `[exe]` **It stands 200 behind the missile along its last frame's
  movement**: 0x4367AD passes the offset (0, −200, 0) with the rotate
  argument 1, and 0x48A3D0 turns it by the missile's matrix, whose +y is the
  frame's movement over its length (0x48A428..0x48A488, 0x436163..0x436297;
  `weapons/fire/rocket-trail.md` § Where 0x4367AD hangs its 0x14,
  senyaak/pigs-disasm#352). It swings round behind the missile as its path
  turns; a frame the missile does not move keeps the last frame's matrix. The
  200 is in the exe's own axes, where heights are doubled (`fromExeY`).
- `[exe]` **The first position stands on a stale rotate byte, a defect of
  the exe**: 0x487620 takes it (0x487756) before it writes the byte
  (0x4878DB), so the offset is turned by whatever the effect slot last held.
  A slot no effect has used holds 0: the first puff stands 200 straight below
  the missile, and the next frame's halfway puff is measured from there. The
  remake keeps no pool of effect slots, so every missile trail is born in a
  fresh one ([../exe-fixes.md](../exe-fixes.md)). The reused slot's case —
  the first puff turned behind the missile when the slot's last effect left
  a byte of 1 — waits on the effect pool,
  [#807](https://github.com/senyaak/pigs-of-worldwar/issues/807).
