# Pigs of Worldwar

Fan-made remake engine for **Hogs of War** (1998), built with Electron, TypeScript and Three.js.

This project does **not** distribute any game assets. You need your own legally
purchased copy of the original game (e.g. from Steam) — the app reads models,
maps, textures and sounds directly from your installation folder.

## Game folder resolution

The path to the original game is resolved in this order:

1. `--game-dir=<path>` command-line argument (overrides everything)
2. `GAME_DIR` entry in the `.env` file at the project root
3. First launch: a folder-picker dialog, or a pasted path — either way the
   choice is saved to `.env`

A folder is considered valid if it contains `warhogs_.exe`.
`POW_ENV_FILE=<path>` redirects where the `.env` is read/written (used by
tests — see [docs/testing.md](docs/testing.md)).

## Saves

As in the original, **nothing is saved unless you save it**: SAVE TEAM on the
squad's screen opens eight slots, and the one you choose is written over without
a question. The files are `savearmy0.json` to `savearmy7.json` in `saves/` at the
project root, or beside the executable in a packaged build. The folder is
gitignored, so a save belongs to the checkout it was played in.
`POW_SAVE_DIR=<path>` moves it.

## Playing

Double-click `play.bat` — it installs dependencies if needed, builds, and
launches. Add `--windowed` to play in a desktop window instead of fullscreen.

It opens on the original's launcher: the display, the size the battles are drawn
at and the detail level, remembered for the next time. `Enter` starts the game,
`Esc` quits, `Tab` and the arrows work the lists.

The game itself opens on its own main menu. `↑`/`↓` move the lit bar and `Enter`
chooses it, `Backspace` goes back to the screen you came from, and `Esc` goes to
the main menu — or asks whether to quit, on the main menu itself and on the
squad. ONE PLAYER opens the screen of that name, NEW GAME on it opens SELECT
TEAM, and an army chosen there opens the training ground; LOAD GAME waits on a
screen to list saves from. `F1` opens the asset browsers, which are the
remake's own debug screens.

Controls in the battle (tank-style), which are the original's own defaults;
OPTIONS → CONTROLS rebinds them, and the battle answers what is set there:

| key | action |
| --- | ------ |
| `↑` / `↓` | walk forward / back |
| `←` / `→` | turn left / right |
| `Space` | FIRE // SELECT: use what is in hand — and, in the skill menu, take what is under the cursor; under the parachutes, cut them |
| `Right Shift` | jump |
| `Enter` | the weapons menu |
| `Backspace` | ACTION // CANCEL: get into the building or vehicle you are standing at, or come back out; away from a door, put away what is in hand; in the skill menu, close it |
| `Right Ctrl`, `Keypad /` | aim / look, while held |
| `Page Up` / `Page Down` | angle up / down |
| `Esc` | pause |

A pig standing against a BOMB SHELTER can get in with `Backspace`. Inside it is
out of sight and cannot be driven, and the only thing its menu offers is SKIP
TURN; `Backspace` again puts it back on the spot it came from. Three fit in a
shelter. A turn is ended early the same way, with SKIP TURN out of the menu.

Walk into a crate to collect it: what is inside goes into the pig's
inventory — fifteen slots, as in the original, and everything is unlimited on
the training ground — or straight into its health. `Enter` opens the menu over
what it is carrying; the same walk/turn keys move the cursor while it is up,
and the pig stands still.

`Space` in that menu takes the skill in hand: the pig reaches for it, comes
up holding its model out of `Chars/WEAPONS.MAD`, and stands in the weapon's
own aiming pose — which is a second animation channel over the walking one,
so it can carry a rifle at a run. `Page Up` and `Page Down` point it, ±90° and accelerating
while held; the brass dial top right turns with the angle and its slot shows
what is in hand. A rifle comes up level and a grenade already lobbing at 45°,
which is the weapon's own record talking.

`Space` uses it — and it is HELD now, because that is what the original's power
gauge is. A weapon whose record asks for one charges while the button is down
and throws when it comes up, or by itself if it fills first; everything else
goes off on the press. The gauge shows along the bottom of the dashboard while
it fills.

A **grenade** is what that gauge is for. It leaves the hand on a parabola —
the engine's own plain gravity, ten units a frame squared — arcs, bounces off
the ground on the same per-surface friction a pig lands with, and goes off
where it stops. No crate on the training ground carries one, so reach it from
the console: `pow.give(19)`, then `Enter` to take it in hand. Its fuse and blast
radius are the remake's guesses and want correcting by eye.

Five skills still answer the old way — the ones the original resolves by
CONTACT rather than by a projectile: the trotters, the knife, the **bayonet**,
the sword and the cattle prod. The pig winds up for ten frames, swings the
whole-body clip its record names, and the blade is live for four frames of it,
sampled along its own length off the hand bone. Ten health off a pig it
catches — five swings put a grunt down, because health is the pig's CLASS's
and a grunt has fifty, not a hundred. Once per swing, and only what is in
front of it inside 67.5°. The training ground's **dummies** are targets too,
and they carry exactly one point, so any swing at all knocks one down — hit
one and it goes off the map, and the damage floats up off whatever was hit in
the game's own letters — the original does that too, and in points. Walking
is refused for the length of it, as the original refuses it, and the camera
swings round to the pig's side and closes in — the original has a camera mode
for exactly this and uses it for nothing else. The aim angle plays no part:
the strike comes off the hand, and the original's does the same.

CAMP fields one pig, so try any of it on a map with two sides:
`pow.swapMap('LIBERATE')`.

Every one of these is a named action in
[src/renderer/src/input/controller.ts](src/renderer/src/input/controller.ts);
keys, on-screen buttons and the e2e suite all go through it.

The dashboard's layout can be nudged live from the devtools console
(`Ctrl+Shift+I`) — every number is in the 640×480 units the art was drawn
in, so what you print is what the source says:

```js
pow.hud.layout.dial.slot.bottom -= 1      // move a piece, watch, repeat
pow.hud.layout.heal.colour = [240, 60, 150] // repaints on the next frame
pow.hud.print()                           // paste that into ui/hud.ts
```

The battle's sounds work the same way. Each moment carries a sound, a volume
and a pitch — the original's own three numbers, 100 being nominal on the last
two. Several are read straight out of the game; the rest are guesses off the
bank's file names, and those are meant to be picked by ear:

```js
pow.sfx.list('P_')                             // the bank, with indices
pow.sfx.play('P_SLIP')                         // hear one, by name or index
pow.sfx.now()                                  // every moment's current cue
pow.sfx.set('splash', 'I_SPLASH', {pitch: 120}) // rebind live, and hear it
pow.sfx.print()                                // paste into audio/battle.ts
```

The training ground is a chain nine dummies long, and whatever is being worked
on is usually at the far end of it. Name a step from the console:

```js
pow.step()   // where it stands, and what the ten steps are
pow.step(9)  // straight to the BAZOOKA
```

The steps are the map's own: 0 the level opening, 1 the bayonet, 2 the rifle,
3 the sniper rifle, 4 and 5 the two grenades, 6 the gap in the bridge, 7 the
TNT, 8 the shelter, 9 the bazooka. Going FORWARD breaks exactly what a player
would have broken — in the chain's own order, so every crate is placed by the
thing that places it — lands the canopies and stands the pig on that step's
crate, which the engine then collects the ordinary way. Going BACK is the level
starting over and running up to the step behind, because a broken dummy does
not stand up again.

The battle opens on CAMP. To play another map, open the devtools console
(`Ctrl+Shift+I`) and type `pow.swapMap('ARTGUN')` — the battle restarts
there with fresh spawns. `pow.swapMap()` with no argument lists every map
the installation ships.

## Development

**Node 24 or newer** (`package.json` says so, and `.nvmrc` picks it up) — the
same version CI and the release build run on.

```bash
npm install
npm run dev        # start with HMR
npm run typecheck    # TypeScript check
npm run verify       # the quick checks at once: types, module boundaries, catches, listings, links, timed waits
npm run test:unit    # unit/ — the engine, no game installation needed
npm run test:e2e     # build + e2e/, against your own installation
npm run test:all     # both suites
npm run dist         # package a Windows installer and zip into dist/
```

`npm install` also switches on the repo's git hook ([.githooks/pre-push](.githooks/pre-push)):
`git push` first runs `verify` over the last commit it would publish, and the
check for exe listings over every one, and pushes nothing when one fails.

The game launches borderless fullscreen. `--windowed` keeps a desktop
window; `npm run dev` is windowed by default (`--fullscreen` overrides),
and the e2e suite runs windowed so tests don't take over the screen. It also
launches with `POW_NO_FOCUS=1`: the window comes up **inactive and parked
off the desktop**, so a run neither steals the keyboard nor pops up over
whatever is fullscreen. Background throttling goes off with it, since the
window still has to draw where nobody can see it. The one exception is the
spec that checks the real fullscreen launch — a fullscreen window cannot be
moved off the display it fills, and that spec is about exactly that.

`POW_LAUNCHER=0` walks past the start-up launcher on what it was last left on,
and `POW_COLD_START=0` past the films.

## Builds and releases

`npm run dist` packages the app with electron-builder
([electron-builder.yml](electron-builder.yml)) into `dist/`: a per-user NSIS
installer and the same build as a portable zip. **Neither carries any game
data** — the engine reads your own installation at runtime, which is the whole
point of the folder resolution above. A packaged build remembers that folder
in `userData` rather than beside the binary, since an installed app cannot
write into itself.

Two workflows, both Windows, both in [.github/workflows](.github/workflows):

- **CI** on every push and pull request — the domain boundaries, TypeScript,
  the build, and the `unit/` suite.
- **Release** on a `v*` tag — the same checks, then the installer and the zip,
  attached to a GitHub Release. The notes are lifted out of
  [CHANGELOG.md](CHANGELOG.md), which is where what-changed is written down;
  the workflow refuses before packaging if the tag, `package.json` and the
  changelog do not agree. Run it by hand from the Actions tab and it builds the
  artifacts without publishing anything.

```bash
# rename the Unreleased heading in CHANGELOG.md to the version first
npm version 0.1.0 --no-git-tag-version
git tag v0.1.0 && git push origin v0.1.0
```

**`e2e/` cannot run on a build server** and is not asked to: it launches the
app against the real game's own files (docs/testing.md). **`unit/` is the other
suite** — the engine stepped directly, no window and no installation, 126 tests
that also carry a `@nodata` tag apiece. That is what CI runs, and
`npm run boundaries` checks the two cannot drift: a unit spec may not import
out of `e2e/`, and a spec in `e2e/` that needs neither the app nor the game's
files belongs upstairs where CI would actually run it.

## Status

A battle you can walk around: the map's own terrain, props and squads, the
turn clock, the parachute drop the level opens with, the training ground's
crates and the instructor talking you through them, the skill menu over what
a pig is carrying, the weapon it takes out of it — held, posed and aimed —
and the first attack: a bayonet you can swing at another pig for real damage,
with the original's own health behind it. A pig has its class's points, a
fallen one stays down and is stepped over by the turn order, and nothing can
die on the training ground because the original will not let it.

Guns fire, and grenades arc: the power gauge is the original's own, the throw
speed comes off it the way the exe scales it, and the parabola is the engine's
plain gravity. What a grenade's fuse and blast really are is not read yet, and
those two numbers are the remake's.
