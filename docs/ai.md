# The enemy AI — the slice

Everything decided for the enemy AI, written down before any of it is built,
so that none of it has to be re-argued. Nothing in here is implemented beyond
the seat (`lib/game/ai.ts`, todo item 5): today's brain waits out the GET
READY card, stands thinking and passes. The rest is the plan and the reasons.

## The decision: our own brain, the original's rules

This section was written when the original's AI was thought undecodable. It
has since been read (`ai/` in the disasm repo), and until rc1 the enemy AI is
built from that reading ([fleet/project.md](fleet/project.md) § Sources):
the target is the exe's (§ Whom it goes for), the plan too (§ Which plan:
the exe's), and the walk to shoot (§ The walk to shoot). The rules the AI
plays by bind either way:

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
   `setIntent`, `setAim`, `setFiring`, `jump`, `action` — under the
   same walk speed, the same aim rate, the same gauge-by-held-time, the same
   sights tremor, the same turn clock.

So the machine physically cannot out-drive a player, and what the brain
DECIDES and what the engine RESOLVES are two different things — the brain
decides off its own (deliberately imperfect) estimates, the world answers
with what actually happened, and an honest miss is born in that gap.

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
- **An answer is taken before the next ask goes out.** A far answer lands
  between steps; the seat takes it first and asks again only when the order
  it carried has ended, so every ask carries how the order before it ended,
  as a local brain's does. Asking first sent a question one order old, and
  its answer was taken after the next order: a fire that swam for the shore
  ended told the brain nothing, and the pig stood on the bank watching
  (`lib/game/battle/machine.ts`; `unit/shoreWalk.spec.ts`, the brain down a
  pipe).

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
stream it is standing on. The dry runs left are the exe's own: the aim
solver's test flights (`lib/game/aimFlight.ts`), which draw nothing from any
stream.

## Which plan: the exe's

**The plan is the exe's** ([facts/computer-plan.md](facts/computer-plan.md)).
A think lists every deed the pig could do as the exe's lister does
(`lib/game/lister.ts`), prices each as its scorer does — a shot's price is
`lib/game/shotPrice.ts`, a blow's, a heal's and a crate's
`lib/game/blowPrice.ts`, `lib/game/healPrice.ts` and `lib/game/cratePrice.ts`
— keeps the priced ones and sorts them highest first with the C runtime's own
quicksort (`lib/game/planList.ts`, `lib/game/qsort.ts`). The head is the plan;
a plan its arm gives up is followed by the next in the list (`lib/game/plan.ts`,
`lib/game/grunt.ts`). Getting into a building or a vehicle is priced and carried
out (`lib/game/buildingPrice.ts`, `lib/game/vehiclePrice.ts`,
`lib/game/boardArm.ts`), and so is getting out (`lib/game/leavePrice.ts`,
`lib/game/leaveArm.ts`, `lib/game/leaveWalk.ts`). The special
kit is priced (`lib/game/specialPrice.ts`) and waits for its arms
([computer-plan.md](facts/computer-plan.md) § The price of the special kit).

The brain's own price list — one currency, the HP differential, the firing
mark searched for round the target, the crate as an errand, the march — is
gone with it, and waits until after rc1 like the rest of "our own brain"
([fleet/project.md](fleet/project.md) § Sources).

## Difficulty: the exe has none

The exe offers no level and its controller is built without one; the
computer's one skill is its aim error, by the shooter's rank tier
([facts/computer-aim.md](facts/computer-aim.md)). The campaign ramp's dial
(`lib/game/wits.ts`) chooses nothing now. Two things of the brain's own still
read it: the detonation window — the dumbest presses as a grenade grazes a
foe's rim, the sharpest not until its core (`lib/game/grunt.ts`). A throw's
aim is the exe's search ([facts/computer-aim.md](facts/computer-aim.md)).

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
most of its own side, else by rank — and the list is made on that pig alone.
A target the turn runs out of plans on is given up for the next entry of the
list, the exe's give-up.

## The walk to shoot: the exe's

**A shot walks the exe's way** ([facts/computer-walk.md](facts/computer-walk.md)).
The walk a SHOT takes goes to the first of
the exe's choosers to answer — the line of its side's last shot
(`lib/game/shotLine.ts`), the map script's fallback spot
(`lib/game/fallbackSpot.ts`), within 4096 a lobbed weapon's spot beyond the
target (`lib/game/lobSpot.ts`) or no walk at all, farther a third of the way
along the exe's own path search to the target or the class's own chooser
(`lib/game/highGround.ts`) — and it fires from wherever that walk ended
(`lib/game/shotWalk.ts`), and the walk itself is the exe's
0x444920 (`lib/game/computerWalk.ts`, the hands' `walkPath` order). The
search under it is the exe's path object (`lib/game/searchGrid.ts`,
`lib/game/pathSearch.ts`), whose bounds test refuses every goal, as the exe's
does: in the shipped game no computer pig walks, and each fires from where it
stands. It walks only with the walk's patch on, the `[exe-fix]` of
[facts/exe-fixes.md](facts/exe-fixes.md), off by default
(`lib/game/patches.ts`, `lib/game/walkPatch.ts`). The turn opens with
the exe's 1.5 s, and at 5 s left (8 inside) the plan is given up.

A blow and a crate walk the exe's way too: a blade walks to a target 300 or
more off and strikes from where the walk ends, nearer it only turns; a crate
is walked to, and once there the pig picks its target again and plans with no
crate (`lib/game/blowWalk.ts`, `lib/game/crateWalk.ts`;
[facts/computer-walk.md](facts/computer-walk.md) § A blow's walk and a
crate's). A medic's hands walk as a blade does, and after the heal it backs
away 1536 from the friend and turns to the nearest enemy
(`lib/game/healArm.ts`, `lib/game/stepBack.ts`). A mine or a charge is walked
to and laid, and the pig backs away from it as the medic does
(`lib/game/chargeArm.ts`). Nothing walks by the pathfinder below any more:
the flee from a planted charge was its last caller.

## The pathfinder: ours, coarse, verified by the walk

**Built** (`lib/game/pathgrid.ts` for the grid model, `lib/game/pathfind.ts`
for the search). A coarse A* on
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

## The specs

`unit/grunt.spec.ts` pins the brain headlessly (feed a world, assert
orders); `unit/lister.spec.ts`, `unit/shotPrice.spec.ts` and
`unit/planList.spec.ts` the exe's list; and
`e2e/002/machine-mission.spec.ts` plays a whole mission machine against
machine in plain Node — the one that says whether any of it works; and
`e2e/002/machine-soak.spec.ts` soaks DEVI, TWIN, SNIPER and OASIS on several
seeds, failing on any turn that is never handed over, printing what it was
waiting for, and on any battle nobody wins but one where the pigs that hide have
no shot to take, the exe's own standoff
([facts/computer-standoff.md](facts/computer-standoff.md)).
