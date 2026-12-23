# The rocket

- `[exe]` **The ROCKET leaves with `L_ROC` at volume 100, pitch 100.** Skill
  15's fire arm, 0x47AA14 (entry 9 of the jump table 0x47cf8c, indexed by
  `skill − 6`), plays index 0x2C (44 of `Audio/sfxday.srl`, `L_ROC`) at
  100/100 at 0x47AA49, once a press (`weapons/missiles/fire-arms.md`). The
  GUIDED MISSILE plays the same sample at pitch 110 and the HOMING MISSILE at
  90 ([guided-missile.md](guided-missile.md),
  [homing-missile.md](homing-missile.md)), so the rocket is the middle of the
  three. Built as `BARREL_SOUND` 15 (`src/renderer/src/audio/battle.ts`), off
  the `fired` of its one round (lib/game/bullets.ts `loose`).
- `[exe]` **The ROCKET goes off on whatever it touches.** Its row (46, at
  0x4C2760) starts it in state 2, the contact class; the landscape contact
  sets state 6 on the ground (0x437F31) and the object contact on a pig, a
  wall, a dummy, a vehicle or a fire-rain droplet (0x43847B), and state 6
  runs its destructor (`weapons/missiles/contacts.md` § The ROCKET, kind 46).
  Built in `lib/game/rocket.ts`, ended by `lib/game/bullets.ts`.
- `[exe]` **Its touch hurts nothing and makes no sound.** `Pig::HitByProjectile`
  refuses kind 0x2E (0x47872F..0x478756), so a pig it touches takes no
  damage, no knock and no face from the touch; the other-body arm hands
  TakeDamage only to the guns' kinds (0x4382EB..0x43831C), so a dummy or a
  vehicle takes nothing from it either; and both handlers' sound switches send
  kind 46 to an arm that plays nothing (0x43804B → 0x438168, 0x438330 →
  0x438462) (`weapons/fire/damage.md`).
- `[exe]` **All its harm is the burst** (destructor arm 0x433344,
  `weapons/missiles/destructors.md`): effect 0x4B with row 46's +0x04, +0x08
  and +0x0C — a radius of 1024, a force of 3900 and 6400, fifty points at the
  centre, less towards the rim — and `E_1` at 100/100 (0x4333B5..0x4333C6),
  credited to the pig who fired it. Its firer is in its reach like anyone.
- `[exe]` **Water puts it out with no burst** (0x437CB0, the douse's quiet
  flag tested at 0x4328C1), and it passes through another shell, a laid mine
  among them (0x438462 refuses a projectile; [shell-contacts.md](shell-contacts.md)).
- `[exe]` **The burst is three orange rings, no fireball.** Effect 0x4B reads
  parameter row 13 (`effects/rows.md` § Row 13, the bytes from 0x4D692B): a
  slowing ring on the first frame, two more on the third and the sixth, in
  orange to amber with no lift, and three small bursts of grey and amber
  specks on the first frame that neither rise nor spread. The rings show an eye
  over them nothing ([effects.md](../effects.md)), so from over the burst it is
  the specks alone. Built as `ROCKET_EFFECT` (`lib/game/effects.ts`).
- `[gap]` **On the ground it bursts on the ground's face**, not lifted by its
  box: senyaak/pigs-of-worldwar#847. **One that meets nothing** ends where the
  exe ends it, at the sky's top or the map's edge ([round-life.md](round-life.md)),
  but without its burst: senyaak/pigs-of-worldwar#899. **It meets a pig by the guns' test**, not by
  its box of 64: senyaak/pigs-of-worldwar#881.
