# The rocket's trail: effect 0x14, two grey puffs a frame

- `[exe]` **Effect 0x14 lays two particles of type 0x14 a frame**: one halfway
  along the way it came this frame (`(last + now) / 2`, 0x48AD19..0x48AD72) and
  one where it is now (0x48AD93). Its update arm is 0x48ACFE, the update's id
  map being indexed from id 2 (`[+0xA4] − 2`, 0x48A9BD); the six-a-frame arm
  0x48B024 is id 0x15's (`weapons/fire/rocket-trail.md`, corrected for
  senyaak/pigs-disasm#243). `lib/game/rocketTrail.ts`;
  `unit/jetpackDoused.spec.ts`.
- `[exe]` **Type 0x14 is grey and swells**: colour 0x4210, size 2, growth 6,
  age step 8, jitter 30 on each axis a frame, no gravity and no velocity
  (0x486EEB..0x486F07, `effects/jetpack-exhaust.md` § The particle types).
  The arm runs before the particle loop (0x48A68F, 0x48A6AB..0x48A788), so a
  puff is drawn at ages 8 to 96: twelve frames. It is drawn by the setter's
  law, as the jetpack's exhaust is ([jetpack.md](jetpack.md)),
  `three/moteSprite.ts`, from `three/rocketTrail.ts`.
- `[exe]` **Who carries it**: the projectile update's once-only dispatch hangs
  it at offset zero on kinds 5..10 — the bazooka's 10 — and 42, 48, 49 and
  51 (0x436766 → 0x43676D, the map at 0x436D68), and the jetpack's let-go
  hangs it on the pack (0x435E1B), where it rides a doused pack down
  ([jetpack.md](jetpack.md)). The remake lays it behind every contact round
  but kind 4, the BIG_GUN's 41 GAS SHELL, which the map sends to the exit, slot
  16 (`TRAILLESS_KINDS`, `lib/game/rocketTrail.ts`; `three/grenades.ts`), and
  behind a pack let go (`three/jetpackArt.ts`).
- `[exe]` **The MINE SHELL hangs it on its five children**, kind 38, which the
  map gives none: its destructor makes a 0x14 parented on each, the ring's at
  0x434A99 and the upright's at 0x434BBD (`weapons/cluster.md` § 40 ARTILLERY
  CLUSTER). The remake lays it behind every kind-38 lob (`HUNG_TRAIL_KINDS`,
  `lib/game/rocketTrail.ts`; `three/grenades.ts`).
- `[gap]` **Kinds 34, 35 and 46** — the guided and homing missiles and the 15
  ROCKET's round — carry 0x14 too, hung 0xC8 off the projectile (0x4367AD,
  `weapons/missiles.md`); the remake still lays a gun round's trail behind
  them (`three/shots.ts`). **Kind 11** (0x17) and **kind 2** (none), both
  contact rounds, the airbursts' **kinds 0 and 1** (slot 0), and kind 48
  (0x14, not a contact round) are not matched
  either. 0x14's own Init particle (0x488CCC) is not built. Both are
  [#615](https://github.com/senyaak/pigs-of-worldwar/issues/615).
