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
- `[exe]` The list's test skips only a pig gone from the battle and one still
  off the field, nothing else of its state, so a corpse still lying is an
  enemy like any other (0x44A803..0x44A82C). After a turn that ends the
  ordinary way none is left; the corpse a lost turn's poison leaves is, and
  the computer can pick it as the nearest (`turns/lost-turn-corpse.md`;
  [exe-fixes.md](exe-fixes.md)). `onField` in `lib/game/targetPick.ts`, the
  computer's field in `lib/game/battle/machineFacts.ts`; specs
  `unit/lostTurnCorpse.spec.ts`, `e2e/002/freeze.spec.ts`.
- `[gap]` **Two other lists of the computer's still drop that corpse**
  (senyaak/pigs-of-worldwar#1720): `foes`, which its press on a thrown grenade asks
  for an enemy in reach, and `friends`, which its gun asks for a friend in the
  line of fire (`lib/game/battle/machineFacts.ts`, `lib/game/grunt.ts`). The
  exe's friend loops skip states 8, 3 and 4 only (`ai/dying-target.md`).
- `[exe]` **Two enemies at one distance have no order of their own.** They tie
  when their squared flat distances in whole units are equal (0x44A500), and
  the sort is the C runtime's `qsort` (0x44A87B, 0x4AEBE0), which does not keep
  the pig list's order between them. With only those two the later in the pig
  list comes first; with more, it depends on every other enemy's place and
  distance, and the same battle from the same places always gives the same
  one (`ai/qsort.md` § The order of a tie, `ai/enemy-sort.py`).
  `lib/game/qsort.ts`, the sort the plan list shares
  ([computer-plan.md](computer-plan.md)); spec `unit/targetPick.spec.ts`.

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
  one to its kills and the dead pig's health as it then stands to its damage,
  before that health is zeroed (0x467D34, then 0x467D96): under nought in the
  water, which takes the excess of the blow back off; nought on land, where the
  pass has put it up first (0x467ECE..0x467EED); the whole of it for a pig
  thrown off the map (0x46D044) or crushed (0x46D85F). `kill` in
  `lib/game/health.ts`, spec `unit/deathAtTurnEnd.spec.ts`
  (`damage/kill-handler.md`, `damage/notes.md` § `Pig::TakeDamage`,
  0x467C17..0x467C38,
  0x467E11..0x467E38). `lib/game/scoreboard.ts`, fed off the bus's `hurt`
  and `killed` (`lib/game/battle/listeners.ts`). A pig with no shore in reach
  is no kill: its arm calls no kill handler (`damage/kill-handler.md` § The
  deaths that reach none of them, 0x4730D5..0x4731F5; `noShore` on its
  `killed`, [remains.md](remains.md)).

## The give-up

- `[exe]` Giving up a target takes the next entry of the same list, nearest
  first: the first give-up of a turn passes over the target it gives up and
  starts again at the head, every later one carries on down the list, and once
  it has begun the fourteenth entry is never taken (`ai/inside.md` § A failed
  plan, and the give-up, 0x449FC0; 0x44A890). `giveUp` in
  `lib/game/targetPick.ts`.
- `[exe]` A target is given up when the turn runs out of plans the second
  time, or the first for a pig in a building (`ai/walk.md` § The turn,
  0x44174F..0x4417B1; [computer-plan.md](computer-plan.md)), and the give-up
  thinks again on the next one. The executor arms that give up are
  [#438](https://github.com/senyaak/pigs-of-worldwar/issues/438)..[#440](https://github.com/senyaak/pigs-of-worldwar/issues/440).
- `[exe]` **An arm goes by the target's body as it stands on that step**, not
  by where the think found it: the plan holds the pig, and the shot's arm, the
  late drop's, the blow's and the charge's each read its body when they run
  (0x445A34..0x445ADF, 0x4455F9..0x4456A0, 0x444D16..0x444D66,
  0x4460EF..0x446165; `ai/shot-arm.md` § Where the shot is aimed,
  `ai/executor-arms.md` § The arms). `lib/game/grunt.ts`, `bodyOf`, pinned by
  `unit/grunt.spec.ts` (#830). `[gap]` The exe also makes the plan again, of
  the same kind, when the target has moved before its arm runs
  (0x444134..0x444237): [#1012](https://github.com/senyaak/pigs-of-worldwar/issues/1012).
- `[exe]` **A target that dies in the computer's turn is kept.** Nothing of
  the turn reads its target's state but the friend test on an empty list and
  the tests for a pig inside, so the pig goes on with the plan it holds
  against the dead pig's body, re-thinks on it included, and never turns to a
  new target because the old one died: after planting TNT it still steps
  back near the charge, or stands for the four seconds (`ai/dying-target.md`
  § What the player sees; 0x468232). The battle shows the brain only the
  living (`lib/game/battle/machineFacts.ts`), so the brain keeps the last body
  the field showed of each pig through the turn (`lib/game/grunt.ts`,
  `bodies`); the corpse's own place in the field is
  [#634](https://github.com/senyaak/pigs-of-worldwar/issues/634)'s.
- `[exe]` **An empty list on a dead target.** A target off the map, the exe's
  state 8, fails the friend test, so the turn gives up with SKIP TURN (or
  HIDE) rather than trading a dead friend for the nearest enemy; a friend
  whose corpse still lies, 6 or 7, passes and is traded (0x4418D5, 0x444782;
  `ai/dying-target.md` § Empty list on a dead target). The brain reads state
  8 off `AiFacts.gone` (`lib/game/ai.ts`).
- `[exe]` At a crate its arm takes a new target off the picker,
  0x448F70(pig, 0), from where the pig now stands (0x44544B;
  [computer-walk.md](computer-walk.md) § A blow's walk and a crate's).
- `[exe]` With the enemy list run out the exe first re-thinks a pig inside
  to get out, or the head for a heal or a shot that needs no walk, and only
  then skips or hides (`ai/inside.md`, steps 3 and 4;
  [computer-plan.md](computer-plan.md) § When a plan cannot be done).

- `[exe]` **A medic's FRIEND target** is healed: the list on it holds the
  heals the medic carries, priced as [computer-plan.md](computer-plan.md)
  § The price of a heal has it, and the crates. A list that comes out empty
  on a friend gives way to the head of the enemy list (0x4418CD..0x44190B;
  `lib/game/grunt.ts`).
- `[exe]` After laying its hands on the friend, the medic takes the head of
  the enemy list once it has stepped back 1536 from it (0x448F70(pig, 1) at
  0x446C44; [computer-walk.md](computer-walk.md) § A blow's walk and a
  crate's).
- `[exe]` A re-think after the pig has been carried 5120 or more keeps the
  target it had, hidden, a friend or dead alike: the picker it calls answers
  nothing there (0x444632; `ai/rethink-long-move.md`;
  [exe-fixes.md](exe-fixes.md)). The brain keeps it through the re-think
  (`lib/game/grunt.ts`; [computer-walk.md](computer-walk.md) § The walk to
  shoot).
- `[exe]` After laying a mine or a charge and getting 3072 from it with no
  wait running, the pig sets its target aside (`[ai+0x3C8]`, 0x446297) and
  takes the head of the enemy list (0x448F70(pig, 1) at 0x44629D). Every
  enemy test that reads the word skips the pig set aside — the picker
  (0x448FBE..0x448FF4), the enemy list (0x44A803..0x44A82C) — until the
  side's next fresh think has built its list with it and cleared it
  (0x4444BA, 0x444582; `lib/game/targetPick.ts`, `Aside`;
  [computer-walk.md](computer-walk.md) § A blow's walk and a crate's).

## Not built yet

- `[exe]` In its own PILLBOX, faced, a pig takes the head of the enemy list
  (0x445037; [computer-walk.md](computer-walk.md)).
