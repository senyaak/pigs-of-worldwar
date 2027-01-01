# Testing spec

Conventions for the Playwright suite, borrowed from the `homm5-editor`
project. Read this before writing a spec.

**Before an e2e or UI spec is written, fixed or reviewed, load the skill
`senyaak-skills:ui-testing`** (the Skill tool, by that full name). It is how a
spec waits on an event, a promise or a state the app shows instead of a sleep,
how a missing one is added to the app rather than worked around in the spec,
and how a game's time is stepped by hand. Where it and this file disagree, this
file holds: the skill asserts on state and never on pixels, and here a drawn
subject is read off the canvas (§ A debug read is not a paint check).

## TWO SUITES, and the folder is the split

**`unit/` needs nothing.** The engine is pure (`src/lib/game/`) — parsed data
in, numbers out — so a spec can build a battle, step it and assert what
happened with no window open and no game on disk. Flat folder, one file per
subject, and **every test also carries the tag `@nodata`**:

```ts
test('a low object is a step onto, not a wall', { tag: '@nodata' }, () => {
```

**`e2e/` needs the real thing.** It launches the app and drives it against a
real installation of the original, which is the whole point of it: the specs
assert against the game's own maps, models and text rather than against
fixtures somebody wrote to match the code. It cannot run anywhere else, and a
build server is not asked to.

Two ways of saying one thing — folder and tag — because they answer different
questions. The folder is what a RUN selects (`--project=unit`, which is all CI
can do); the tag is what one test claims about ITSELF, and it shows in the
runner's output and in `--grep`, where a reader who has never heard of the
convention will still see it.

**`npm run boundaries` stops the two from drifting**, and it is run in CI ahead
of the tests. Four rules: a `unit/` spec may not import out of `e2e/` (`app`
and `GAME_DIR` both live there, so that import is the only door to the game);
every test under `unit/` carries the tag; a spec in `e2e/` that names neither
the app fixture nor `GAME_DIR` belongs in `unit/`, because as it stands it is
coverage a build server could have had and silently does not; and nothing in
`e2e/` may claim the tag. Write an engine spec in the wrong place and the check
says so, with the line.

The terrain fixture lives at `unit/fixture.ts` — it is pure, and the two e2e
specs that build a map to order import it from there. That direction is the
only one allowed: `e2e/` may use what `unit/` has, never the reverse.

**A unit spec stands on no other's leavings.** The whole suite runs in one
worker, which keeps every module of `src/` from file to file, and a red test
ends that worker: what comes after it starts on fresh modules. So a spec that
reads a module's state sets it before each test, and passes alone as well as in
the whole run. For the audio `unit/standInAudio.ts` has the ways: `openKnobs`
before each test, and `sourcesInto` to count the sounds of one bus.

### …and one SUITE inside `unit/`: `unit/weapons/`

The split above is still two. `unit/weapons/` is a third Playwright PROJECT,
not a third kind of spec: it is `unit/` in every way the rules care about — no
window, no Electron, no installed game, every test tagged — and it is separate
only so it can be run and read on its own.

It is arranged by CLASS, one `test.describe` per class, grouped into a file per
CAREER (`ranks.ts`'s own six), plus `unclaimed.spec.ts` for every skill no
class carries. Each class says what it costs and buys, what its kit holds, and
**which door every skill in that kit goes through when the fire key is
pressed** — through the real `createAttack`, with only its leaves stubbed
(`unit/weapons/kit.ts` says why at length). The failure it exists for is
silent: a skill with no row in any of the four classification tables falls
through the ladder to the melee default and does nothing at all, which is how
28 MORTAR sat in two shipped kits for weeks.

The inert ones are asserted BY NAME rather than merely counted, so building a
weapon turns the suite red and whoever built it deletes a line. That is
deliberate: a test that only counted failures would go quietly green and
nobody would learn the class was finished.

```bash
npm run test:weapons   # the class suite alone
```

`npm run test:unit` names both projects, so a build server still runs the lot.
**Note for anything that parses specs**: this is the first place in the repo to
use `test.describe`, and `scripts/boundaries.mjs` had to learn that a describe
is a GROUP rather than a test before it would stop reporting seven of them as
untagged.

## A window only for the picture

**A new spec opens the app only when its subject is what is DRAWN.** All the
rest is checked with no window:

- **Rules of the game** (damage, turns, physics, the computer's play, the
  camera's numbers): `unit/`, or `e2e/bench.ts` when the real map or models are
  needed. That bench lies in `e2e/` and opens nothing.
- **Keys and pad**: the press is stood in for. `unit/battleKeys.spec.ts` asks
  the bindings what a key means, `unit/controls.spec.ts` what the action does,
  `unit/battlePad.spec.ts` hands the controller a pad. No window is opened to
  press a key.
- **The picture**: a paint check in the shared app (§ A debug read is not a
  paint check), one short test for each thing the change draws. What the same
  scene comes to in numbers is asserted with no window.

An older spec that opens the app for numbers or keys alone is moved when a
change touches it anyway. Moving the rest waits until rc1 is out.

**The specs that launch an app of their own** (`grep -rl "launchApp(" e2e
--include=*.spec.ts`: the cold start, the launcher, quitting, `--game-dir` and
the like) do not run with other work. Such a file runs only when the change is
to its own subject: how the app starts or quits, or the one thing the file is
named for. No new spec launches its own app unless starting or quitting is its
subject.

## Phased specs — inside `e2e/`

Tests live in `e2e/` at the repo root. Each **phase is a folder** named by
its number — `e2e/000/`, `e2e/001/`, … — holding every suite that belongs to
that number. The suite is serial, one worker. **No spec needs another to have
run**: any file runs alone, on a game that is already located (§ Isolation).
`000/foundation.spec.ts` runs when the start of the app, the welcome screen or
the archive list changed, not before other specs.

- `000/` is the foundation, all of it: every structural thing the engine
  needs before anything real happens — cold start with no saved state,
  pointing the app at the game, seeing its files, opening archives, and the
  debug model viewer that proves the format pipeline. The app's features
  don't care about any of this, which is exactly why it is phase zero.
- Folders from `001/` up are engine milestones — things a player could point
  at; parsers rendering a debug pig do not count. `001/` is the game's frame:
  the main menu, which IS the original screen — its art, its letters, its
  four labels (ONE PLAYER → the battle, QUIT APPLICATION → REALLY QUIT APP?,
  whose YES quits; the phase-000 browsers hang off the remake's own F1, since the original has no
  such screen). `002/` is the first
  battle slice: the Game domain model (players, squads, turn rotation — the
  half of it that needs a real map to read) and the
  battle scene ONE PLAYER opens: squads spawned on standable CAMP ground, the
  original's turn clock (auto end-of-turn on expiry), tank controls, a
  ballistic jump, swimming and slope-sliding per
  the tile data, and a chase camera behind the acting pig's back.
- Specs at the `e2e/` root without a number (`cli-game-dir.spec.ts`) are
  standalone utilities: they build their own sandbox and must not depend on
  any phase.

## The bench — a skill against the exe's numbers

`e2e/bench.ts` opens the proving ground with no window (the real map, the real
engine, a fixed seed), puts a skill in the player's pig's hand and presses fire
through `battle.setFiring`, so the ladder, the fuse and the muzzle are the game's
own. `fireAtDummy` reports what one press of a gun came to: its rounds, its reach,
each round's damage and each throw's speed in exe units a frame.

`e2e/000/proving-bench-guns.spec.ts` is one case per gun, every number `// exe:`
cited. A case marked KNOWN SHORT or DIFFERS pins what the remake does today, with
what the exe does and the owning issue beside it, so the build goes red and flips
it. `e2e/000/proving-bench-blades.spec.ts` is one case per blade, swung through the
same door at a dummy stood in front of the pig: its clip, its damage, its throw and its reach.
`e2e/000/proving-bench-lobs.spec.ts` is one case per thrown skill: how fast it leaves
and when it goes off, then a dummy stood where it goes off and two at the rim.
`e2e/000/proving-bench-mines.spec.ts` is one case per way a charge goes off: a mine
refused at the turn's end with its layer beside it, a mine that planted and is
trodden on, and TNT, each with its click and fuse off the bus, a dummy at the core
and two at the rim (`standOff`). A bench's report lives in its own spec; what two
benches share is in `e2e/bench.ts`.

## A spec LOADS its starting state — it never walks to it

A spec checks that one state goes correctly to the next. The state it starts
from is put in place directly: the code is ours, so `openBattle(page, map)`
(`e2e/load.ts`) opens a battle on the map the spec wants from wherever the app
stands — squads already on their markers, the first turn running — through
`pow.open`, the app's own entry for it. No campaign is behind that battle, so
leaving it lands on the main menu. A level GENERATE makes has no map to name:
`openGenerated(page, code)` opens the one its code makes, the same way.

The walk from the menu — ONE PLAYER → NEW GAME → army → name → squad →
briefing — and the parachute drop are each the SUBJECT of their own specs and
are walked only there (`startGame` and `toBattle` in `e2e/menu.ts`): the
campaign landing in `002/battle.spec.ts`, the abort's way back to the squad in
`002/pause.spec.ts`, the drop in `002/parachute.spec.ts`. Every other battle
spec walking them first spent most of a 22-minute run re-testing the menus.

`pow.open` is an ACTION (`src/renderer/src/actions/actions.ts`): it ends once,
done or refused or failed, with how long it took, and going over its budget is
an error the spec fails on. The load runs as a `test.step` titled `load …`, and
`e2e/timing.ts` prints after every e2e run how long each spec spent in the
fixture, in its load and in the test itself — slowest load first.

A spec that builds the ENGINE headless loads its start the same way, and the
first turn is running only once the battle has stepped the frame the opening
drop lands on (`openingDrop`, `lib/game/battle/handover.ts`). With no canopies
`engine.dropIn.running()` is false before any step, so `while (running) update`
steps nothing; until that frame, anybody in the air still holds the drop
(`dropHolds`, `lib/game/battle/waits.ts`), and a pig the spec throws flies as
part of it, with the frame's every-pig updates — the line, the bound — never
run. Step at least one frame: `do engine.update(STEP_SECONDS) while
(engine.dropIn.running())` (`e2e/002/walk-home.spec.ts`, #1269).

## Fail fast — no waiting out timeouts

The rule: **a test fails the moment something goes wrong, not when a timeout
expires.**

- No `page.waitForTimeout()`, no sleeps, no raised default timeouts on clicks
  and assertions. Web-first assertions (`expect(locator).…`) auto-wait with the
  short default from `playwright.config.ts` — that is the only waiting a
  normal interaction is allowed. Time the game itself has to run is stepped, on
  [the held clock](#the-held-clock).
- **A spec that calls `app.evaluate` waits for the menu's words first**: right
  after the window opens it can fail with "Resulting promise was garbage
  collected" (measured for #1521: 2 of 12 launches, and none of 12 once the
  words were up).
- Every launch goes through `e2e/launch.ts`, which attaches listeners
  **before the page runs**: uncaught renderer errors (`pageerror`),
  `console.error` output, and the main process's stdout/stderr. A dead
  renderer keeps its static markup, so assertions on markup can pass happily —
  the reports are what tell the difference.
- **The first report nobody named ends the test at once**, with the report as
  the reason (`e2e/reports.ts`): a renderer `console.error` or uncaught error,
  or a line the main process's reporter writes to stderr as `[failure] …`
  (`src/main/failures.ts`). It is thrown from outside the test's flow, so
  Playwright fails the running test with it and stops whatever it was waiting
  on; the worker is replaced, and the specs after it get a fresh app.
  `e2e/harness.spec.ts` proves it on planted reports, run in a Playwright run of
  their own (`e2e/planted/`).
- **`npm run waits` fails on a new timed wait** (`scripts/waits.mjs`, which says
  what counts as one). The files that still hold one are in `scripts/waits.txt`,
  and a file that no longer does comes off it in the same change.
- **A limit fails the test, with its own words.** A wait inside the page that
  gives up rejects, saying what never came ("the camera never left the dying
  pig"). It never resolves with what it has seen so far: the test would go on,
  and an assertion further down would fail about something else, or pass.
- **A helper that presses until something moves has a bound of its own**, the
  assertion timeout: `nudge` (`e2e/menu.ts`) fails there naming the bar it
  stayed on and the one it expected. The planted run proves that too, on a
  screen whose bar never moves.
- **A spec that provokes a report names it at launch**, as narrowly as the text
  it expects: `launchApp({ …, expected: [/^\[failure\] reading the save BROKEN: /] })`.
  The shared app names none, so a spec that provokes one launches its own
  (`e2e/failures.spec.ts`). `errors` still holds every renderer report, the
  named ones too, so a spec can wait for the one it provoked.
- The `expect(app.errors()).toEqual([])` many specs end with predates this; it
  is never reached with a report in it now, and a new spec needs none.
- **The app is launched once for the whole run.** `e2e/app.ts` is a
  worker-scoped fixture: a spec that takes `{ app }` gets a page already back
  on the main menu, and an `errors()` scoped to that spec rather than the
  whole session. A spec must leave the app on a screen the fixture's `toMenu`
  can exit from — that is the price of not restarting.

  Only specs whose subject IS starting or stopping the app call `launchApp`
  themselves: the cold start, the warm start, the fullscreen launch, Exit,
  closing the window, and the `--game-dir` CLI. Everything else was flashing
  a window up and killing it just to reach a menu.
- **Every launch skips the game's own cold start** — InfoLogo, Sheff,
  `bruno1` and FMV 01, more than two minutes before the menu
  ([facts/films.md](facts/films.md)). `launchApp` sets `POW_COLD_START=0`
  the way it sets `POW_MUTE=1`, so a launch lands where it did before the
  chain was built, and a fabricated install, which has no films, reports
  nothing about them. The one spec about the chain,
  `e2e/001/coldStart.spec.ts`, launches with `coldStart: true` and leaves it
  the player's way, through the controller: a bound control, and ESC as the
  two things it is, `skipRest` and a bound control.
- **Every launch walks past the start-up launcher**
  ([facts/launcher.md](facts/launcher.md)) and runs at what a first start has,
  640x480 and High Detail: `launchApp` sets `POW_LAUNCHER=0` and points
  `POW_LAUNCH_FILE` at a file that is not there. A spec of another mode or level
  leaves a file of its own (`writeLaunch`) and passes it as `launchFile`. The one
  about the box itself, `e2e/001/launcher.spec.ts`, launches with
  `launcher: true`, and the `page` it gets is the box's. A spec of the shared app
  that needs other settings sets them for its whole file,
  `test.use({ launch })`, and gets an app of its own: one that reads the canvas
  finer than 640x480 shows, or a tree High swaps (`target-marker`, `madness-puffs`,
  `model-filter-paint`).

  Playwright groups the specs sharing a worker fixture, so they do not run
  strictly in phase order, and nothing depends on it.
- A genuinely long operation (unpacking, converting) may wait longer — but
  only through a helper that polls for reported errors and throws the moment
  one appears, instead of waiting out the timeout and reporting a bare
  "timed out" (see `hudSays` in homm5-editor for the shape).

## A debug read is not a paint check

This has cost three play sessions. `pow.*` says what a view THINKS; it says
nothing about whether a pixel was laid down. The pig map's flags were computed
and never drawn, the pause menu answered its keys and made its noises with
nothing on the screen, and a blast-thrown pig flew 1700 units in the ENGINE
while its mesh stood still — `three/battle.ts` placed only corpses from the
snapshot, and every fling spec read the tumbles instead of the node. All three
passed a suite that only read state; the third's paint check is
`e2e/002/flungmesh.spec.ts`, on `pow.debug.nodeAt` — the DRAWN node, which is
the renderer's own word.

Anything drawn on a canvas needs an assertion that reads the CANVAS: count the
distinct colours (`painted` in `e2e/001/mapchain.spec.ts`), count a signature
colour's pixels (`greenPixels` in `e2e/002/pause.spec.ts`), or count the blits
(`pow.pigMap.flags()`). And the trap that produced the second one is worth
naming: a bare `return` in the middle of a long `draw` takes everything after
it with it. Put the refusable part in a function of its own.

**A PR shows the paint check, never the picture.** A screenshot of a drawn
subject is the original's art, and the repo is public: nothing from the
original is redistributed ([../CLAUDE.md](../CLAUDE.md)). The PR body gives
the paint check's assertions in words — what the spec counts on the canvas
and the floor it holds it to — and the local path of the picture the run
wrote (Playwright's `test-results/`, which is ignored), for the reviewer to
open on this machine. An issue that asks for a screenshot in the PR is read
as asking for that.

**A screenshot is a helper, not a spec.** While developing or reviewing, take
a picture of the running build (`page.screenshot` into `test-results/`) and
open it to see what `## Play` describes. A committed spec never reads a
picture: none loads, compares or judges an image file. What a spec proves
about the screen, it proves with a paint check above.

**A freeze is not free.** The frozen with-and-without read (`pow.battle.pause`
around `pow.debug.paint*`) is the real pause: it holds the spoken line where it
stands and lets go of every held key (`ui/battle/pause.ts`). Freezing every frame
from before a shot is away holds the pig's firing line where it stands — it
never plays on, so the line never ends — and the shot waits out that line
(`lib/game/shot.ts`, `advanceFiring`), so it never leaves. Start the frozen
reads once the thing to be read is up, as `e2e/002/bazooka-jets.spec.ts` does
(#453).

## The held clock

"Let the battle run a second" is a second of the GAME's. A spec holds the app's
time and steps it by hand (`e2e/heldClock.ts`), and the second is the same on a
busy machine and an idle one:

```ts
await holdClock(page)               // stopped, on a drawn frame
await press(page, 'walkForward')    // …the controller's helpers work as ever
await advance(page, 1000)           // one second; resolves with its last frame drawn
await advanceUntil(page, 'the barrel cam', async () => (await viewOf(page)) === 'barrel')
await letClockGo(page)              // …and it runs on from there
```

- **Hold it once the state to start from is up** (`openBattle`, `swapMap`, a
  menu walk), and only for as long as time is the matter. The shared app's
  fixture lets it go after every spec, a failed one too.
- **A frame is one step of the engine**, a sixtieth of a second, so
  `advanceUntil` reads on every step and a key let go after it is let go on the
  very step the state came. Its fourth argument is the most game time it may
  take. A frontend screen ticks once every 40 ms of it, as it always does.
- **Nothing moves between two calls**, so a reading over `page.evaluate` is as
  good as one inside the page, and `expect.poll` waits for nothing: it has no
  time to poll over. Use `advanceUntil`.
- **A canvas is read after a view's first picture**: `drawnIn(page, 'scope')`
  (`e2e/view.ts`) steps until the view has the camera and on to a frame drawn
  wholly in it, and `drawnOutOf` the same once it is left. A fade or a flight is
  stepped by the exe's own length, in `EXE_FRAME_MS`
  (`e2e/002/target-sky.spec.ts`).
- **`press`, `release` and `tap` step the two frames they wait for** on a held
  clock, and `chooseSkill`, `skipTurn`, `landed` and the rest step as far as
  they need.
- **`hold`'s duration is always the game's**: it holds a running clock itself
  and lets it go again, so a spec calls it on either. A helper of its own does
  the same with `onHeldClock`, as `doubleClick` (`e2e/menu.ts`) and `readQuiet`
  (`e2e/slotScreen.ts`) do.
- **A charge is let go at a value of the gauge, never after a time**:
  `chargeAndFire(page, 18 * GAUGE_STEP)` (`e2e/gauge.ts`) holds the clock for
  the charge alone, so the shot leaves at the same speed every run. A weapon
  with a gauge reads 0 before any press, so `charging()` not being null is no
  sign that one began.
- **A sampler inside the page steps the clock itself**: `window.heldClock.watch(ms,
  look, every?)` runs `ms` of it and calls `look` after each frame drawn, as many
  times on every run; `window.heldClock.until(what, reached, within, every?)` runs
  it until `reached` says so, and fails with `what` past `within`. `every` is one
  frame unless said, and one shorter than a step of the engine draws the frames of
  a faster screen (`e2e/002/camera-smooth.spec.ts`). Neither the page's clock nor
  `Date` passes between two of them, so a deadline of the spec's own never comes.
- **A sampler on `requestAnimationFrame`** (below) needs somebody to step under
  it: `Promise.all([sampler, advance(page, ms)])`, the sampler first
  (`e2e/002/camera.spec.ts`), or the walk of the spec
  (`e2e/001/teamMachinery.spec.ts`).
- **A pig in the air and a turn's card are states too**: `pow.debug.legs()` says
  whether the acting pig is airborne, crouched for a jump or getting up, and
  whether its jump has recharged; `hud().startingSettled` says that a press
  on the card will be taken (`e2e/002/battle.spec.ts`).

**It holds the page's time only**: `performance.now`, `Date`,
`requestAnimationFrame` and the timers. What runs on, and what a spec waits on
instead, before the hold or with the clock let go:

| not held | wait on |
| - | - |
| the sound: a line ends on the audio context's own time, and what waits for a line (a shot, the turn's end) waits for the machine's | `instructorDone`, `pow.saying()`, a pig's own line `pow.debug.speakers()`, the sergeant's line begun `pow.sarge.started()`, `pow.audio()` |
| the brain's process: it answers in the machine's time, while the battle's patience with it (`BRAIN_PATIENCE`, `lib/game/brainPort.ts`) is counted in the held one | `pow.debug.brain()`'s `answered` |
| the main process: files, saves, the network | the action's end (`pow.open`), the promise asked, the state it brings; the battle's sound bank, before which nothing is heard, `bankArrived` (`e2e/sound.ts`) |
| the shaders of a battle that opens: the driver compiles them in the machine's time (`three/shaders.ts`) | the action's end (`pow.open`), or `shadersAwaited` (`e2e/shaderHold.ts`) to look at the page meanwhile |
| a timer set before the page's first hold: a timeout still rings once, an interval still repeats | the state it brings |

Playwright's own `page.clock` is not used: put into a page that is already
running, it starts `performance.now` again from nought, and every clock the
battle keeps then waits for the time it had already seen (measured for #1482:
not one engine step in three seconds, resumed or stepped), and it cannot be
taken off the shared app again.

A shot leaves once its pig's line is over, which is the sound's time: a spec that
fires on a held clock waits for `linesOver(page)` (`e2e/sound.ts`), and steps on
to the shot from there.

`e2e/002/held-clock.spec.ts` and `e2e/002/held-clock-watch.spec.ts` hold the clock
to all of this.

## Numbers the game can move are floors

Specs run against the real installation, read-only, with counts asserted as
floors where savegame churn could move them and exactly where it cannot.

**Never size a walk by wall-clock time when the spec depends on where it
ends.** A drive that must reach a place, cross a gap or stop at a wall goes
stale silently the next time a speed moves; size it by the DISTANCE it has to
cover. A walk whose only job is to move at all — `hold(page, 'walkForward',
400)` and then "the pig moved" — may hold for a duration, since no speed
change can make it wrong.

## A moment is caught inside the page, not over a round trip

A reading that the next battle step can change — a fuse burning, a charge
about to go down on a clip's key-frame — is not taken over `page.evaluate`
after something else was awaited: the step runs while the reading is in
flight, and a busy machine lands it late. Two specs flaked that way for months
(#125). So the reading is taken on [the held clock](#the-held-clock), where no
step runs while it is in flight: from the spec with `advanceUntil`, which reads
on every step, as the grenade's fuse is read on the step the lob is born in
(`e2e/002/grenade.spec.ts`); or, for a sequence, inside the page with `watch` and
`until`, as TNT's charge is read against the clip's own phase
(`e2e/002/mines.spec.ts`). A frame of the running page is not a step: on a slow
machine one frame runs several.

**A sampler never runs for so long of real time, nor for so many frames of it**:
a busy machine draws fewer in the one and takes longer over the other, and a
window not in front is throttled, so the spec sees something else on every run.
It ends on the thing it watches for, or it watches a named stretch of the held
clock. One that has to run on the machine's time is armed before the action and
ends on the event, with a limit that fails the test.

## Drive the game through its controller, not through keys

Player input goes through one place — `src/renderer/src/input/controller.ts`,
which maps physical keys to named actions (`walkForward`, `turnLeft`, `jump`,
`endTurn`, …). Specs drive **that**, via `e2e/controller.ts`:

```ts
await hold(page, 'walkForward', 700)   // press, wait, release
await tap(page, 'endTurn')             // one-shot
const { x, z, heading } = await debugState(page)
```

The menu is the same story. It draws on a canvas, so there is no button to
click: `e2e/menu.ts` moves the lit bar with `menuUp`/`menuDown`/`menuSelect`
and reads the screen back through `window.pow.menu`.

Synthesising key events instead would test a parallel path: a broken
keybinding, a controller regression, or a view that forgot to subscribe would
all still "pass". Going through the controller means a test fails when the
real control path breaks. The keyboard is just one more thing that calls
`press`/`release`, exactly like the on-screen End Turn button.

`window.pow.debug` (present only while a battle scene is up) exposes where the
acting pig actually is, so movement specs assert on the world rather than on
the HUD's description of it.

**`pow.give()` hands a skill over; it does not take it in hand.** The
console's `give(skill, amount = 5)` (`src/renderer/src/ui/battle/console.ts`)
puts the skill in the acting pig's kit, writes it straight into the pig's
`holding`, and re-seats the battle on the pig (`updateHud` →
`battle.focus`: the camera and the marker). `pow.debug.holding()` reads the
skill at once, but nothing a player's take does has happened: what opens
on taking a skill — the homing missile's targeting view, for one — stays
shut. A spec that needs the skill IN HAND (its view, its presses) gives it,
empties the hand (`tap(page, 'action')`, the put-away), then takes it the
player's way with `chooseSkill` from `e2e/controller.ts`
(`e2e/002/homing-view.spec.ts`).

**A pig says nothing over CAMP's instructor.** A line asked for while he talks
is refused and the next one is the line after it (`speech/line-handle.md`,
0x43AF85), and his opening is sixteen seconds long. A spec that listens for a
pig's line opens another map, or waits with `instructorDone` from
`e2e/controller.ts` (`pow.saying()`, the clip he is on, or 0).

## Native dialogs are undrivable

Playwright cannot operate OS file pickers. Every flow that opens one must have
a test-reachable alternative:

- The welcome screen has a text input where a path can be pasted — that is
  what tests use to set the game folder.
- The game folder can also come from `--game-dir=<path>` (CLI) or `GAME_DIR`
  in the `.env` file; both are test-reachable.

New features with dialogs follow the same rule: add the input/env path in the
same commit as the dialog.

## Isolation

- `POW_ENV_FILE=<path>` redirects where the app reads/writes its `.env`.
  The suite points it at a file under `_tmp/`, so tests never read or clobber
  the developer's real `.env`: `PHASE_ENV`, which `e2e/setup.ts` writes with
  the game's folder before every run, or a spec's own.
- `POW_SAVE_DIR=<path>` redirects where the app keeps its campaign saves.
  `e2e/launch.ts` points every launch at `_tmp/saves` (`SAVE_DIR`), because
  the app's own default is `saves/` at the root of the checkout — a developer's
  real campaign, which a spec that saves an army would write over: SAVE ARMY
  asks nothing.
- The real game installation is resolved by `e2e/launch.ts` as
  `POW_GAME_DIR`, falling back to the repo's parent folder (this repo lives
  inside the game directory). Specs treat it as **read-only**.
- Fabricated game folders (for negative/CLI tests) and all other scratch state
  go under `_tmp/` or `os.tmpdir()`, and are wiped by the spec that made them.
- **A run clears what a LAUNCH wrote, at both ends** — `e2e/scratch.ts`,
  called by `globalSetup` (`e2e/setup.ts`) and as `globalTeardown`, removes
  `_tmp/saves` and `_tmp/profile`. Before as well as after, because a killed
  run and a hand-driven single spec both leave state with no teardown to
  collect it. It does NOT touch `_tmp/` itself: that is the project's scratch
  space and most of what is in it was put there on purpose.

## Running

```bash
npm run test:unit     # unit/ and unit/weapons/ — no game, no window, seconds
npm run test:weapons  # just the per-class weapons suite
npm run test:e2e      # boundaries + build + e2e/, against your own installation
npm run test:all      # everything, unit first
```

**`npx playwright test` on its own does NOT build**, and `e2e/launch.ts`
starts `out/main/index.js` — the bundle, not your sources. So a run after an
edit tests the app as it was at the last build, silently. It cost a whole
wrong conclusion once: a fix was backed out to check the spec would fail, the
spec passed, and the reason was that the binary under it still had the fix in.
Run `npm run build` first, or use `npm run test:e2e`, which does.

**`_tmp/saves` USED to outlive a run**, and it is worth knowing what that cost
because the shape recurs. The campaign specs write real saves into it, so
running one spec on its own left state the next full phase read: `load.spec.ts`
sorts first in `e2e/001` and asserts a campaign at `0/26`, while a mapchain
spec run alone earlier had walked that same team to position 1 — so a run
failed on a spec nobody had touched, pointing at LOAD GAME rather than at the
leftover. `e2e/scratch.ts` clears it now (Isolation, above). **State that
outlives a run is a spec's own junk**: whatever a new spec writes outside its
own process belongs in the same place, not in a comment telling the next
person to delete it by hand.
