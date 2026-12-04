# The enemy AI — the slice

Everything decided for the enemy AI, written down before any of it is built,
so that none of it has to be re-argued. Nothing in here is implemented beyond
the seat (`lib/game/ai.ts`, todo item 5): today's brain waits out the GET
READY card, stands thinking and passes. The rest is the plan and the reasons.

## The decision: our own brain, the original's rules

This section was written when the original's AI was thought undecodable. It
has since been read (`ai/` in the disasm repo), and until rc1 the enemy AI is
built from that reading ([fleet/project.md](fleet/project.md) § Sources):
the target is the exe's already (§ Whom it goes for), the walk to shoot too
(§ The walk to shoot), the plans next
([#441](https://github.com/senyaak/pigs-of-worldwar/issues/441)). The rules
the AI plays by bind either way:

- **The machine moves like a player.** The computer's walk writes the same
  request word the input handler unpacks and hands to the same `Pig::Walk`
  and `Pig::Turn`, at most the keys' 64 and 32 — slower, never faster, as it
  nears a waypoint (`ai/walk.md` § The request, 0x492D70..0x492DA1). No speed
  cheats existed and none will.
- **A hidden pig cannot be TARGETED.** `Team::BuildTargetList` (0x44A7D0)
  drops any pig with the HIDE flag up. This is what keeps the skill alive,
  and it is a hard rule at every brain level. Memory is another matter —
  below.
- **The AI avoided known mines** through a passability map of its own
  (0x461f60, unread). Same idea here, ours by design.
- **A bullet flies STRAIGHT for its lifetime, then falls** — range is
  `speed × life`, never stored (`weapons/fire.md`, 0x4aa0d0). There is no
  wind anywhere in the game. The brain's ballistics are exactly the engine's.

Beyond those, behaviour is ours to invent — the target is what the player
FELT: simple, honest, and meaner as the campaign goes on.

## The frame: a brain that holds the same gamepad

The no-cheating guarantee is structural, not disciplinary. The stack:

1. **The brain** (`lib/game/ai.ts` and satellites) sees the world only
   through a READ-ONLY facade — `TerrainQuery`, `Obstruction`, the pig list,
   `sightline.canSee` — and speaks only ORDERS: the `Order` union widened
   from today's `wait/begin/think/pass` into `{walk to}`, `{aim at}`,
   `{hold skill}`, `{fire charge}`.
2. **The actuator** (the machine block in `battle.ts`, 976..997) carries an
   order out through the SAME five verbs the player's input calls —
   `setIntent`, `setAim`, `setFiring`, `jump`, `enterBuilding` — under the
   same walk speed, the same aim rate, the same gauge-by-held-time, the same
   sights tremor, the same turn clock.

So the machine physically cannot out-drive a player, and what the brain
DECIDES and what the engine RESOLVES are two different things — the brain
decides off its own (deliberately imperfect) estimates, the world answers
with what actually happened, and an honest miss is born in that gap.

**The estimates are measured in the acting pig's own walk.** A pig walks at
its record's grant ([class-records.md](facts/class-records.md)), so the facts carry the
acting pig's `walkSpeed`, and the turns a walk takes (`evaluate.ts`), the
errand's clock and the flood's budget (`plan.ts`) and the arc a walking turn
rides (`actuator.ts`, `turnRadius`) are all reckoned in it: a commando's 15
covers more of a turn than a grunt's 13. The route's water price is a
swimmer's walk, because only the swimmers ever wade a route and every one of
them walks at 15 (`pathgrid.ts`, `SWIM_COST`).

**Not the renderer's `Controller`.** It is the same five verbs wearing key
names — giving it to the AI adds nothing and drags the brain into the
presentation layer, which breaks the thing the seat was built for: headless
runs (`unit/`, `engine-headless`).

**AND THE BRAIN IS NOT IN THE TICK — 2026-09-07.** It was, and the line here
used to say so. What moved it out is one number: a turn's plan floods the
whole map, about 25 000 cells and a few hundred milliseconds, and it did that
inside one 1/60 step, which is inside the renderer's frame callback, which is
the same JS task as `renderer.render`. Play watched the picture stop dead
every time a pig started thinking — "провисание рендера на 1 секунду… это
отдельный нод процесс должен быть: получил данные — вернул план".

So the seat is now ASK and ANSWER (`lib/game/brainPort.ts`), and the app's
brain lives in a Node process of its own (`src/brain/`, forked by
`src/main/brainHost.ts`). The shape:

- **What the brain is TOLD is data** — `AiFacts`, and it crosses a pipe:
  positions, health, kit, crates, the clock. Small, and at most once a second.
- **What the brain ASKS is a model** — `AiOracles`: four terrain and collision
  lookups the searches make tens of thousands of times per plan, plus a random
  stream. Those can never be messages, so each side keeps its own copy of the
  map and builds its oracles from ONE function (`lib/game/aiGround.ts`), which
  is what stops the two drifting apart. The far side reads the same `.PMG` and
  `.PTG` off disk; the OBJECTS are sent, because the engine's list is the
  authority.
- **The pig standing still while it thinks is the MULL**, which the seat
  already had. A thought longer than the beat makes the beat longer, and
  nothing else waits: the clock runs, the world moves, the frame draws.
- **A local brain is still the default** and answers on the step it is asked.
  `unit/` and `e2e/` have no Electron to put a process in, and a spec that had
  to pump frames waiting for a pipe would be testing the pipe.

**Determinism, restated:** the brain is a pure function of the world it is
shown, the wall clock once excepted: the computer's path search, as the exe
has it, stops after 71 to 80 ms of real time (`ai/path-search.md` § The
budget; [facts/computer-walk.md](facts/computer-walk.md)). So the route a
search finds depends on the speed and the load of the machine the brain
thinks on, and the same battle from the same seed is not bound to walk the
same on two machines or two runs; peers in lockstep still agree, because
they replay the thinking machine's ORDERS. A headless battle runs every
search to its end. What CHANGED with the process is where its
chance comes from — a brain answering whenever it is done cannot draw from a
shared stream in a fixed order, so it has one of its own, seeded off the
battle's seed (`brainSeedFor`). **Lockstep is kept a rung up instead: the
brain's ORDERS are inputs, exactly like a player's keys**, so peers agree by
replaying the same orders rather than by re-thinking the same thoughts. That
is the "brain is a PLAYER" design this file and `docs/todo.md` had already
written down for the `net` worktree's day, and it arrived early because the
frame needed it. And one trap with a name survives untouched: when the brain
DRY-RUNS a candidate shot (`advanceShot`, `advanceLob` are pure — integrate
and look), it hands the prediction a THROWAWAY rng, or the lookahead eats the
stream it is standing on.

## The evaluation: one currency, the HP differential

There is no "medic behaviour", no "grenadier behaviour". One brain, one
score: enumerate pairs of **(kit item × target or point)** and take the best

    expected enemy damage − ally damage + ally healing + kill bonus − own risk

- **The kill bonus** is why killing one pig outright beats wounding two for
  the same total: a dead pig loses every future turn. 30 damage to two pigs
  at 30 hp each is worth more than 40 to one at 120.
- **The environment is damage.** Knockback (`flingSpeed` = 6 × points) into
  water, onto a mine, or off a height can be worth more than the weapon's
  own number, and pricing that fling is a smartness lever — the veteran
  shoves where the grunt shoots.
- **Water KILLS a pig that cannot swim** `[play]` — only the commando family
  swims (`SWIMMERS` in lib/game/drowning.ts: classes 4, 14–16). In the
  pathfinder that is the `swims` flag: a wall for most, a road for those.
- **For a swimmer the water is TRANSIT, never a destination** `[play]` —
  "если умеет плавать — можно плыть, но в воде делать нечего. максимум
  сократить путь," and the second half of the ruling prices it: "через
  воду намного медленнее." The route's currency is TIME: a wet step costs
  `SWIM_COST` (5 — a swimmer's walk over `SWIM_SPEED`, the engine's own two
  speeds; every class that swims walks at 15) of a dry one, so the water is crossed exactly when crossing
  saves time, never merely distance (lib/game/pathfind.ts). What the brain
  adds is the other half: no order but a walk is ever given mid-swim (the
  engine empties swimming hands), and every standing goal — the shy mark a
  shot is taken from — is pressed on to DRY ground first
  (lib/game/grunt.ts, `dryApproach`).
- **Healing is just a kit item** whose "damage" lands on the ally side with
  a plus sign. A medic heals because his kit prices healing highest, not
  because he is a medic. Class flavour, if any is ever wanted, is a weight
  nudge by `pigClass` — never a separate behaviour tree.
- **Prerequisite gap, half closed:** 52 HEALING HANDS works now
  (lib/game/healing.ts, 2026-08-26) — the brain does not press it yet. 17
  MEDIC DART and 33 MEDICINE BALL still have no effect in the engine —
  the dart flies and lands zero, the ball cannot be thrown at all. Those
  mechanics land first, then the brain prices all three.
- **The MINE works and is not priced** (lib/game/mines.ts, 2026-08-26):
  `plantOption` still starts from `lobOf` and finds nothing for 35/36 — and
  a mine's worth is DEFERRED anyway (it pays when somebody treads, turns
  later), which the immediate-blast pricing cannot say. An enemy sapper
  today lays nothing; wants its own option shape when the brain grows one.

## THE TURN IS ONE DECISION, and the mark is SEARCHED FOR

Play's model, and the shape the brain took on 2026-08-24: **"оценить весь
ход ДО того, как идти."** A turn-based world stands still on your own turn —
"мир не меняется! свин меняет мир своими действиями" — so re-electing a
winner between strides can only ever change the answer by accident, and it
did: a tie-break flipping as the walk shifted the distances reads as a pig
changing its mind every few seconds.

So a turn is ONE plan (`lib/game/plan.ts`): the target, the weapon, the
MARK to strike from, the route to it, and the crate worth collecting on the
way. It is dropped, never edited, and only when the world moved under it —
the target died, the kit changed (a pickup is the pig changing the world),
the legs were refused. Everything a mull re-derives after that is
EXECUTION: the next corner, the charge for the distance actually reached.

**The mark is a search result, not a point on the way there.** Play's
correction of the shortcut the price list used to rest on: "точка стрельбы
лежит по дороге к цели — это неверно; препятствия и вода могут исказить
это. Надо идти от обратного: найти цель, выбрать оружие, найти позицию
откуда можно стрелять; если нет — пару орудий попробовать; потом другая
цель." `standFor` (lib/game/evaluate.ts) puts rings of marks round the
target at the weapon's own reach and keeps the ones that are dry, that the
legs actually reach, and that the shot from them is clear; cheapest walk
wins, and null is the honest "this weapon cannot be brought to bear on this
pig".

That is what pays for the second search. Asked of `route`, a ring of marks
round each of three foes is thirty A* runs a turn; asked of `flood` — one
Dijkstra out of the pig, to a budget — it is thirty lookups, and the corners
of the winning walk come back off the same parents.

**WALKING COSTS A FRACTION OF A TURN**, continuously (`trueScore`). It used
to count whole turns, which on a 99-second first-map turn made every walk on
the island free. The clock itself is deliberately not read: what is left of
a turn changes when a blow lands, not what it is worth. Whether the clock
affords an ERRAND before the blow is a different question, asked in the plan.

**A CRATE IS NOT AN ALTERNATIVE TO A BLOW.** A pickup spends no turn — the
weapon does — so a crate is a PREFIX to the attack (`crateErrand`, collected
on the way) or the whole job when there is no attack to be had
(`crateFallback`). It never enters the election.

## Difficulty: how well it thinks, never what it gets

No stat bonuses, no damage scaling, no extra hp — one brain with knobs.

**And the SHAPE of it is play's, 2026-08-24**: "надо просто симуляцию всех
вариантов и выбирать наилучший — чем умнее, тем правильнее выбирает; также
чем умнее, тем лучше целится и стреляет." So there are exactly three places
a level can live, and a fourth is a mistake:

1. **The simulation** (`lib/game/evaluate.ts`) answers what the WORLD would
   do — the damage, the blast over everyone, the terrain in the way, the
   turns the walk costs. **No wits in it anywhere.** One truth.
2. **Seeing it** — `judge` and the DUMB EYE (`MISJUDGE`, `NEAR_POINTS`,
   lib/game/grunt.ts): a stupid pig misreads that number and is drawn to
   whatever is nearest. That is where "чем умнее — тем правильнее выбирает"
   lives.
3. **Doing it** — the exe's own AIM ERROR, and no wits in it
   ([facts/computer-aim.md](facts/computer-aim.md), `lib/game/aimError.ts`).
   The exe has no level to choose: an aimed shot's charge, pitch and bearing
   are pushed off the solved aim by a divisor of the shooter's rank tier, the
   number of sides, the range and the map id — a GRUNT aims worst, a hero
   best, and in any game of more than one side every pig aims as a tier-2
   one. A miss still looks ALIVE: the pig genuinely aimed off, it did not
   roll a die and shoot at nothing.

The mistake to keep out is a fourth: a rule that scores the world
DIFFERENTLY for a dumb pig. One was built and removed the same day (a
per-tile "impatience" toll that faded with the wits) — it double-counted
what the turn cost already says and made the price list argue with itself.

The knobs, then:

| knob | grunt end | veteran end |
| ---- | --------- | ----------- |
| candidates weighed per think | 2–3 obvious | dozens of position × weapon × target |
| estimate error (range, charge, arc) | large | shrinks toward the tremor floor |
| what DISTANCE means | — | **not a knob at all**: the price list costs a walk in TURNS for everybody (`trueScore`), and the dumb pig's near-sightedness is the eye below |
| horizon | shoot now | where do I STAND after, who reaches me |
| ally-splash accounting (`blastWorth`, weighed 2026-08-26) | unread — the splash over friends and himself costs nothing he can see | read whole, which is also what lets him TRADE an ally's singeing for a win — full accounting, not a taboo |
| clumping penalty | near zero | high — spread out, deny the grenade |
| memory of hidden pigs | forgets | remembers the spot |
| actuator noise | **not a knob: the exe's aim error** ([facts/computer-aim.md](facts/computer-aim.md)) — by the shooter's rank tier and the map id, tier 2 in a skirmish | — |
| WHICH weapon answers (`WHIM_POINTS`, built 2026-08-26) | a toss between whatever can be brought to bear — "тупой должен рандомно решать какое использовать оружие" | reads the two damages apart and takes the better |
| standing inside its own blast (`standFor`'s `least = blast · wits`, built and corrected 2026-08-26) | throws from where it stands and takes the burn — "самому попасть в свой взрыв можно если тупой" | walks out one whole blast radius before the throw. Either way a foe at the trotters no longer kills the option (the gunner that only ever knifed) |
| lob pitch (`TUNE_PITCH_WITS`, built 2026-08-24) | always the 45° start | tunes the come-up: a steeper arc over a hill, solved for the exact landing |
| self-preservation (`SHELTER_WITS`, built 2026-08-24) | fires from wherever the weapon reaches, and dies where it stood | ends its turn SHOULDER TO SHOULDER with an enemy, so a blast answering it costs them one of their own — guns only, and bounded to four tiles of walk |

**The ramp is per ISLAND: it CREEPS across one and JUMPS at the next**
`[play]`, 2026-08-24 — "важно чтобы тупые умнели постепенно; я б брал:
каждый остров растёт медленно, а новый остров — буст". Every map is still
a little smarter than the one before (`[play]`'s earlier "чуть чуть
поумнее"); the islands are what shape the little, and they are the same
islands the turn TIMER steps on. One knob, `ISLAND_STEP` — a new island is
worth four ordinary maps. The scale is 26ths (`lib/game/wits.ts`): the
first fight thinks at 1/26 — a little, never zero `[play]` — and the
campaign's own final, Team Lard, at 25/26, because **the full 1 is
RESERVED**:
`[play]`, after the campaign is beaten it is played AGAIN against the
secret PURPLE faction, and those are the smartest enemies in the game.
That second pass is not built yet; the reservation is. Arenas play at
`ARENA_WITS` (0.5) for the choosing; the exe offers no level at all, and the
AIM is the exe's error, not the dial ([facts/computer-aim.md](facts/computer-aim.md)).

## HIDE versus memory: armour, not invisibility

The hard rule stands at every level: no hidden pig in the target list. But a
human watches a pig turn into a crate in an open field and shells the crate
— splash needs no target. So the brain keeps a MEMORY of where enemies
vanished, and what it retains is priced by how much the disguise STANDS OUT
`[play]`: a crate where no crate stood is glaring; a bush among bushes is
nearly free. Noticing and retaining both sharpen with the level — HIDE works,
and works worse against a veteran, exactly like against a human.

## Whom it goes for: the exe's

**The target is the exe's pick** ([facts/computer-target.md](facts/computer-target.md),
`lib/game/targetPick.ts`). At the turn's first think the brain builds the
exe's enemy list and its picker chooses one enemy — the nearest within 4144 or
from a pillbox, else the nearest inside something, else the one among the
most of its own side, else by rank — and the price list prices blows at that
pig alone (`elect`'s `targets`, `makePlan`'s `target`); the blast over
everyone else stays in the price. A target the brain can make no plan on is
given up for the next entry of the list, the exe's give-up. What the price
list still chooses is the weapon, the mark and the crate; the exe's lister and
scorer that replace it are [#441](https://github.com/senyaak/pigs-of-worldwar/issues/441).

## The walk to shoot: the exe's

**A shot walks the exe's way** ([facts/computer-walk.md](facts/computer-walk.md)).
The price list still chooses the weapon, but the walk a SHOT
takes is no longer to the mark the price list found: it goes to the first of
the exe's choosers to answer — the line of its side's last shot
(`lib/game/shotLine.ts`), the map script's fallback spot
(`lib/game/fallbackSpot.ts`), within 4096 a lobbed weapon's spot beyond the
target (`lib/game/lobSpot.ts`) or no walk at all, farther a third of the way
along the exe's own path search to the target or the class's own chooser
(`lib/game/highGround.ts`) — and it fires from wherever that walk ended
(`lib/game/shotWalk.ts`), and the walk itself is the exe's
0x444920 (`lib/game/computerWalk.ts`, the hands' `walkPath` order). The
search under it is the exe's path object with its bounds test turned the
right way round, the `[exe-fix]` of [facts/exe-fixes.md](facts/exe-fixes.md)
(`lib/game/searchGrid.ts`, `lib/game/pathSearch.ts`). The turn opens with
the exe's 1.5 s, and at 5 s left (8 inside) the plan is given up.

A blow and a crate walk the exe's way too: a blade walks to a target 300 or
more off and strikes from where the walk ends, nearer it only turns; a crate
is walked to, and once there the pig picks its target again and plans with no
crate (`lib/game/blowWalk.ts`, `lib/game/crateWalk.ts`;
[facts/computer-walk.md](facts/computer-walk.md) § A blow's walk and a
crate's). What that leaves of the pathfinder below: it PRICES (the flood the
price list costs a walk with) and it still walks the flee from a planted
charge and the swim to the shore.

## The pathfinder: ours, coarse, verified by the walk

**Built** (`lib/game/pathgrid.ts` for the grid model, `lib/game/pathfind.ts`
for the two searches). A coarse A* on
`walkable`/`standOn` — and the cost model is the engine's own: TIME, with
one speed on land. A step costs its distance on any slope (the walk is
flat; only a wounded pig slows, and that is the pig's property, not the
ground's), and the ONE exception is the engine's too: a swimmer's wet step
costs `SWIM_COST` (5) of a dry one, because the stroke is that much
slower than the stride. The world is otherwise BINARY — walkable, forbidden
(wall, void, known mine), lethal (water for a non-swimmer) — with one real
subtlety: the graph is DIRECTED. A drop of any
height is walked off; the way back up is capped by the climb envelope
(`WALL_CLIMB`, 128), so an edge down is not an edge up. Soft preferences
(keep out of a firing lane, don't bunch up) are the BRAIN's weights on the
destination, never fake costs in the ground. No navmesh; the maps are 64×64
tiles and the turn clock bounds the search.

## The passes

1. **Infrastructure, then a grunt.** Widen `Order`, build the actuator over
   the five verbs, the read-only facade, the pathfinder — then the baseline
   brain: nearest visible target, close to range, pick from the kit by the
   differential, do not shoot through a friend. Good enough to finish any
   map.
2. **Watch it, then tune it.** Play the campaign against it and turn the
   knobs per position: the ramp, the memory, the splash pricing, the
   spread-out penalty. The evaluation stays one function; passes only
   re-weight it.

`unit/grunt.spec.ts` pins the brain headlessly (feed a world, assert
orders), `unit/evaluate.spec.ts` the price list, and
`e2e/002/machine-mission.spec.ts` plays a whole mission machine against
machine in plain Node — the one that says whether any of it works.
