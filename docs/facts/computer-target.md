# Whom the computer goes for

The one enemy a computer pig's turn is about, and the next one when it gives
that one up. What it does about the target — the weapon, the walk — is
[../ai.md](../ai.md) and [computer-walk.md](computer-walk.md); how its shot
strays is [computer-aim.md](computer-aim.md).

## The pig list and the enemy list

- `[exe]` The pig list is every pig in the order the map built them: one per
  spawn marker, in the map's file order, either side's, each appended at the
  tail (`objects/getting-inside.md` § The marker's bit, 0x4A5E2F, 0x4A609C;
  `ai/walk-choice.md`, 0x466EAD..0x466EDD). `Game.pigList` in
  `lib/game/game.ts`, from each marker's place (`lib/game/spawns.ts`,
  `listed`); a battle no map fielded lists its pigs in the config's order.
- `[exe]` At the turn's first think the computer lists the first fourteen
  enemies of the pig list — another side's, not hidden — and sorts them
  nearest first, measured flat from where the pig stands (`ai/walk-choice.md`
  § The enemy list, 0x44A7D0, 0x44A500). `enemyList` in
  `lib/game/targetPick.ts`.
- `[gap]` The sort is the C runtime's `qsort` (0x4AEBE0), whose order for two
  enemies at exactly the same flat distance was not read; the remake keeps the
  pig list's order between them. The read is senyaak/pigs-disasm#264.

## The pick

`pickTarget` in `lib/game/targetPick.ts`, the picker 0x448F70
(`ai/walk-choice.md` § The picker, in order). The first that applies:

- `[exe]` An enemy within 4144 of the pig, or the pig sitting in a PILLBOX:
  the list's head, the nearest (0x449007, 0x448FAD).
- `[exe]` Else the nearest enemy inside a vehicle, or a building other than a
  SHELTER (0x449135).
- `[exe]` Else, with a skill of 19..44 or 47..49 other than 33 and 34 in its
  kit (every class starts with one): the enemy with the most of its own side
  within 1536 of it, counting the computer's own pigs there against them and
  the hidden too, as long as that is more than one (0x449280; 0x447640 in
  `weapons/suicide.md`). The first in the pig list wins a tie.
- `[exe]` Else by rank (the switch at 0x44935F):
  - GRUNT, SCOUT: the head (0x449580);
  - GUNNER, BOMBARDIER, PYROTECH: the head in a game of more than one player,
    the healthiest in one (0x4495A0). The distance a tie is broken on is only
    ever lowered, never reset by a new healthiest (0x44961C..0x449657);
  - COMMANDO: the most kills, else the most damage dealt, else the nearest
    (0x449970, 0x449B40). The damage tie is broken the same way as the
    health tie (0x449BA0..0x449BC5);
  - SAPPER, ENGINEER, SABOTEUR: the nearest SURGEON, else the head (0x449740:
    its search for MEDIC and ORDERLY finds the list already run out);
  - SNIPER, SPY: the nearest enemy under 30 points, else the first enemy of
    the pig list (0x449680);
  - ORDERLY, MEDIC, SURGEON: the nearest poisoned friend on foot, else the
    nearest friend on foot at 60% of its health or less, else the nearest
    enemy at 50% or less, else the head (0x4497A0);
  - the heroes: the most damage dealt, else the nearest (0x449A00 stores an
    empty register, 0x449AD4, so 0x449B40 decides).
- `[exe]` Measured on the shipped maps: on ESTU, GUNS, BAY, FJORDS, ROAD,
  DESVAL, ZULUS, RUMBLE and TESTER every computer pig's opening target is the
  one `ai/walk-choice.py` gives (`unit/targetPick.spec.ts`).

## Kills and damage dealt

- `[exe]` Every hurt of a pig of another side is added to the ACTING pig's
  damage dealt, whatever did the hurting; a death of another side's pig adds
  one to its kills and the dead pig's health as it then stands to its damage
  (`damage/notes.md` § `Pig::TakeDamage`, 0x467C17..0x467C38,
  0x467E11..0x467E38). `lib/game/scoreboard.ts`, fed off the bus's `hurt`
  and `killed` (`lib/game/battle/listeners.ts`).

## The give-up

- `[exe]` Giving up a target takes the next entry of the same list, nearest
  first: the first give-up of a turn passes over the target it gives up and
  starts again at the head, every later one carries on down the list, and once
  it has begun the fourteenth entry is never taken (`ai/inside.md` § A failed
  plan, and the give-up, 0x449FC0; 0x44A890). `giveUp` in
  `lib/game/targetPick.ts`.
- `[deliberate]` What makes the remake's brain give up is its own: a target
  it can make no plan on, or one gone from the field, is given up
  (`lib/game/grunt.ts`). The exe's own reasons — a plan answering no path
  twice, the executor arms that give up — are its lister's and arms':
  [#441](https://github.com/senyaak/pigs-of-worldwar/issues/441),
  [#438](https://github.com/senyaak/pigs-of-worldwar/issues/438)..[#440](https://github.com/senyaak/pigs-of-worldwar/issues/440).
- `[exe]` At a crate its arm takes a new target off the picker,
  0x448F70(pig, 0), from where the pig now stands (0x44544B;
  [computer-walk.md](computer-walk.md) § A blow's walk and a crate's).
- `[gap]` With the list run out the remake's pig passes. The exe first
  re-thinks a pig inside to get out, or the head for a heal or a shot that
  needs no walk, and only then skips or hides (`ai/inside.md`, steps 3 and 4):
  [#441](https://github.com/senyaak/pigs-of-worldwar/issues/441).

## Not built yet

- `[gap]` A medic's FRIEND target: the brain prices no heal, so it lists
  nothing for one, and the head is what the exe answers then (0x4418CD..0x44190B)
  — which is also the give-up's first pull. The heals are
  [#441](https://github.com/senyaak/pigs-of-worldwar/issues/441)'s.
- `[gap]` The pig set aside by a laid charge (`[ai+0x3C8]`, 0x446297), which
  every enemy test skips: [#439](https://github.com/senyaak/pigs-of-worldwar/issues/439).
- `[gap]` The picker's other callers — facing out of a PILLBOX (0x445037,
  [#438](https://github.com/senyaak/pigs-of-worldwar/issues/438)), a charge
  left behind (0x44629D, [#439](https://github.com/senyaak/pigs-of-worldwar/issues/439)),
  a heal done (0x446C44: no heal is planned until
  [#441](https://github.com/senyaak/pigs-of-worldwar/issues/441)).
  The re-think after moving 5120 (0x444632) is read in senyaak/pigs-disasm#265.
