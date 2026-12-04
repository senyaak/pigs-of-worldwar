# Which plan the computer makes

What a computer pig decides to do with its turn: the deeds it lists, the price
of each, and the order they are tried in. Whom it goes for is
[computer-target.md](computer-target.md); how it walks and aims is
[computer-walk.md](computer-walk.md) and [computer-aim.md](computer-aim.md).

## The list

- `[exe]` **A think lists every deed the pig could do**, kind by kind in the
  lister's order: the target once more, into each other building, out of its
  own, into each other vehicle, out of its own, each crate, a blow, the late
  drop's shot or heal, a shot, a heal, each enemy, the special kit
  (`ai/skill-choice.md` § The lister 0x441A00, kind by kind). The think's mask
  is 0x27D3 (`ai/walk.md` § The think, 0x441895). `lib/game/lister.ts`.
- `[exe]` On foot a blow is a slot of 1..5, a shot a slot of 6..32, the
  special kit 34..38, 50, 51 and 57..59, each with an amount, at an enemy; a
  heal is 17, 33 or 52 for a hurt pig of its side, listed by classes 11..13
  only, and for itself only 33. Inside a building or a vehicle a shot is a
  cell of the mount's magazine, never the pig's own slots, and the special kit
  only 57..59 (`ai/inside.md` § What the lister offers a pig inside).
- `[exe]` **No arm lists 53, 54, 55 or 56**, so the computer never uses
  SHOCKWAVE or its MEDIC kit (0x441D8C, 0x441F88, 0x442118, 0x44230E).
- `[exe]` **Each deed is priced, and one priced above 0 is kept**, sixteen at
  most: the first sixteen in the lister's order (`ai/scorer.md` § The list and
  its order, 0x443F7F, 0x4423CE..0x4423D5). `lib/game/planList.ts`.
- `[exe]` **The list is sorted highest price first** by the C runtime's
  quicksort 0x4AEBE0 with the comparator `b − a` (0x441960). That sort keeps
  no order among equal prices: with every price equal the head is the second
  deed listed for 2..8 deeds, and the listed place 4, 5, 5, 6, 6, 7, 7, 8 for
  9..16 (`ai/scorer-sort.py`). `crtSort` in `lib/game/planList.ts`.
- `[exe]` **The head is the plan**; a head whose price word, its low 16 bits,
  is 0 is none (0x4419E2..0x4419E6).
- `[exe]` An empty list with a pig of its own side as the target turns to the
  nearest enemy and thinks again; with an enemy, or no target, the turn ends
  in SKIP TURN (`ai/walk.md` § The think, 0x4418B5..0x441929;
  `ai/late-drop.md` § An empty list). `lib/game/grunt.ts`.
- `[gap]` **Only a shot and the late drop's list are priced.** A blow, a heal
  and a crate ([#565](https://github.com/senyaak/pigs-of-worldwar/issues/565)),
  getting into and out of a building or a vehicle
  ([#566](https://github.com/senyaak/pigs-of-worldwar/issues/566)), the
  special kit ([#567](https://github.com/senyaak/pigs-of-worldwar/issues/567))
  and the target once more are priced 0, so none of them is kept: a computer
  pig neither strikes, heals, fetches a crate, gets in or out, nor uses its
  charges, jetpack or air calls. The map's buildings and
  vehicles are not in the brain's facts yet, which changes nothing while their
  price is 0.

## When a plan cannot be done

- `[exe]` **An arm that gives its plan up moves the list on one**: the next
  entry is the plan (`ai/walk.md` § The turn, 0x4416E4..0x441729). The kind-1
  arm gives a gun shot up when the aim's test flights fail
  ([computer-aim.md](computer-aim.md)).
- `[exe]` With the list run out, the second time in a turn the pig records
  its target as the one it last dealt with and gives it up for the next entry
  of its enemy list, thinking again on that one with kinds 1, 2, 0x40 and
  0x2000 (0x44174F..0x4417B1, 0x449FC0); the first time a pig in a building
  does the same at once, and any other thinks again on its target with kind
  0x10000 alone (0x44178F, 0x441798). That kind is priced 0 here, so the first
  time ends in SKIP TURN ([#594](https://github.com/senyaak/pigs-of-worldwar/issues/594)). `lib/game/grunt.ts`, `dropPlan`.
- `[exe]` The shot's walk is walked once a turn, whatever plan comes after:
  `[ai+0x47C]` is cleared only by the turn's first think (0x444546).
- `[exe]` When the give-up finds no next target, a pig inside with a slot of
  19..34 that has an amount re-thinks to get out (priced 0 here,
  [#566](https://github.com/senyaak/pigs-of-worldwar/issues/566)); any other
  makes the head of its enemy list the target and re-thinks with the late
  drop's kind 0x20000 — unless the plan it last dropped was of that kind —
  and only then skips (`ai/inside.md` § A failed plan, and the give-up, step
  3, 0x44A042..0x44A0B5). `giveUpTarget` in `lib/game/grunt.ts`.

## The price of the late drop's list

`lib/game/standPrice.ts`, the scorer's kind 0x20000 read whole
(`ai/late-drop.md` § What it lists, and the price, 0x443E32..0x443F5D).

- `[exe]` **A quarter of the damage of the skill's row**, a half for 31 and
  32, the same rows as a shot's; 52 HEALING HANDS carries the GRENADE's row
  412, 17 MEDIC DART a row of damage 0.
- `[exe]` **+1000 for a lob** (19..34, 39..44, 47..49), and +1500 for 39 in a
  BIG_GUN at any range.
- `[exe]` **+ (50 − d / 512) × 100**, `d` the distance to the target held to
  16 bits: nothing at 25600, less beyond it, and a target far enough off
  prices every deed out, so the list is empty.
- `[exe]` 31 and 32 are not offered in the campaign before round 15 unless
  just picked up (0x443EAD..0x443ED8).

## The price of a shot

`lib/game/shotPrice.ts`, the scorer's kind 1 read whole (`ai/scorer.md`
§ Kind 1, 0x4428BA..0x442D0A).

- `[exe]` **A quarter of the damage of the skill's row**, a half for the
  airbursts 31 and 32: one bullet's row for a gun of many bullets
  (0x442C73..0x442C8B). 60 for each step of the target's rank tier
  (0x442C5C).
- `[exe]` **A kill** — the target's health at most that damage — is +1500,
  and +1000 more for a gun of 6..18 (0x442C3A..0x442C4F).
- `[exe]` **A straight gun close up**: 6..18 but 15 gets +6000 (8, 9, 10, 13,
  14) or +5000 (the rest) within 1536, and +1000 within 4096, which 1536 also
  is (0x442CA9..0x442D06).
- `[exe]` **A lob is never offered at 2560 or nearer** (0x442952). Lobbed are
  19..34, 39..44 and 47..49.
- `[exe]` **Round the target**, within 1536 and the target itself left out, a
  lob gains 1000 for every pig not on the computer's side and loses 1000 for
  every one on it, the acting pig included; a gun under 19 gets +1000 when
  its own side there outnumbers the others (`ai/scorer.md` § Kind 1, 0x447640).
- `[exe]` A straight shot on foot at a target 22.5° to 90° below is not
  offered while the pig's feet are up (0x443FDB..0x444051).
- `[exe]` **The gases**: none at a pig inside a building or a vehicle; 24
  FREEZE +450 when a stack word an earlier straight shot of the same listing
  left is exactly 1 and the target is not frozen; 25 MADNESS +350 when the
  probe finds and the target is not mad; 26 POISON +2 × (125 − the turn
  counter) before round 24 on a pig not poisoned (0x442AB3..0x442BEE).
- `[exe]` **18 TRANQUILLISER DART** +250 when exactly one enemy is in sight —
  not hidden, not dead, on the field (0x442A05..0x442A6B).
- `[exe]` **The airbursts** 31 and 32 are not offered in the campaign before
  round 15, unless just picked up (0x44296C..0x442994); a skill just picked
  up is +500 (0x442C1A). 11 SNIPER RIFLE from a pig of class 8..10 is +250.
- `[exe]` **Inside**: +400 for a pig in a building or a vehicle; in a BIG_GUN
  39 beyond 7680 and another shell nearer than 7680 +1500, in another
  building 46 nearer than 3584 +1000 (`ai/inside.md` § Kind 1).
- `[exe]` **The probe's +2100**: the lobs of 20..22, 27..44 and 47..49 at a
  target on its feet, not a COMMANDO or a hero, gain 2100 when the probe finds
  (0x447940). The probe reads the map's centre tile whatever it is asked — a
  defect of the exe, built as it has it ([exe-fixes.md](exe-fixes.md)) — so
  on 20 of the 61 maps, and on any map while a mine lies on that tile, those
  lobs and MADNESS are worth more wherever the target stands. `centre` in
  `lib/game/ai.ts`, worked out in `lib/game/battle/machineFacts.ts`.
- `[exe]` On ESTU the GRUNT 3642 from its target prices the RIFLE at 1640
  and the GRENADE at 960, and takes the rifle; the two farther off lob
  (`ai/scorer-shot.py`). On BOOM, two players, 21 HIGH EXPLOSIVE at a GRUNT
  is 5520 and at a hero 2220 (`unit/shotPrice.spec.ts`).
- `[gap]` What the stack word 24 FREEZE reads holds before the listing's first
  straight shot is another routine's leftover, not read; it is taken as none.
- `[gap]` The pig a laid charge sets aside (`[ai+0x3C8]`), which 18's count
  skips, is not built ([#439](https://github.com/senyaak/pigs-of-worldwar/issues/439)).

## The throw

- `[gap]` **How hard and how steep a throw goes is still the brain's
  own**, solved from where the pig stands when it fires by a dry run through
  the engine's ballistics (`lib/game/lobAim.ts`): the exe's aim solver's
  lobbed branch is not built (`ai/aim-solver.md` § The lobbed branch;
  [#593](https://github.com/senyaak/pigs-of-worldwar/issues/593)). A throw out of reach goes at a full gauge.
