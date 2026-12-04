# HOMING MISSILE

Skill 34. No class kit holds it; placed crates hand it over (crate byte 31,
`weapons/reachable.md`). `lib/game/targeting.ts` is the target and the
presses, `lib/game/targetView.ts` the view, `lib/game/homingAim.ts` the two
held for the battle, and `lib/game/homing.ts` the flight; the fire ladder
answers it (`lib/game/attack.ts`). Specs: `unit/homingAim.spec.ts`,
`unit/homing.spec.ts`, `unit/homingScreen.spec.ts`, `unit/snapObjects.spec.ts`,
`unit/targetView.spec.ts`, `e2e/002/homing-view.spec.ts`,
`e2e/002/rocket-model.spec.ts`.

- `[exe]` **Taking it in hand opens a targeting view** — the camera goes up
  over the field (mode 9) and stays up until a target is placed or the
  missile is put away (`weapons/targeting.md`, 0x493C71 and 0x493CFC).
- `[exe]` **The view opens from mode 4 on the row last stamped**, at rest
  behind the pig along its facing — the row the battle keeps for a ridden
  guided missile (`lib/game/handRow.ts`). Every turn opens in mode 4 on the
  blade row, 1500 / 800 (0x48FB2E, 0x48FB51), and nothing in a turn leaves
  the chase standing when the pig can move (`weapons/fire/empty-hand-camera.md`:
  the four calls that take mode 0, for a crate dropped or set down, 0x4661D8,
  0x49766C, 0x49738F and 0x464BBD, all hand back to mode 4 on the acting pig
  before it can move). A player chooses 34 from the skill menu, and opening the menu
  puts the drawn skill away first, which stamps the blade row for every
  drawn skill but 62 (0x492A6E, 0x493D2A, 0x493D0F;
  `weapons/fire/weapon-in-hand-stamp.md`): a player's view opens from the
  blade row whatever weapon was drawn. A computer pig puts nothing away
  (0x49064F), so a thrown weapon it took earlier leaves the thrown row
  standing, 3500 / 692. `weapons/fire/targeting-camera.py` replays the
  thrown row's start (and the chase's): it arrives on frame 15, and the
  renderer stands its camera exactly where the engine's mode 9 has it,
  stepped once an exe frame (`FRAME_SECONDS`, a camera frame).
- `[exe]` **While it is up the walk keys are its pad and nothing else**: the
  battle runs 0x495690 instead of the ordinary input handler (0x4916DA), so
  forward and back move the cursor along the view's yaw, the turn keys
  across it, and the pig neither walks nor turns. The remake gives it the
  guided missile's control set (`steering`, `lib/game/controls.ts`).
- `[exe]` **The first FIRE press places the target, the second fires.** The
  first press, with the view up, puts the target down where the view looks,
  turns the pig to face it and closes the view (0x4938C0..0x493A47); the next
  press is an ordinary gauge press and its release fires (0x493A8E, 0x493EA3).
- `[exe]` **The target snaps onto a pig** standing strictly within 1024 of
  the point, measured flat — the nearest, a dead one included, a gone one not
  — and becomes that pig's position; with no pig in reach, onto the nearest
  vehicle, building, breakable prop or pickup the same way, each by its own
  position (0x497B40; the second pass 0x497D45..0x497D84). The breakable
  props are every record of the breakable class still standing — a tree, a
  bush, a piece of a house, a training dummy (`lib/game/snapObjects.ts`): a
  broken one is off the exe's object list (`anim/moment-sounds.md` § A thing
  breaking, 0x48DBA0, 0x4A8985..0x4A899F), and one the map's script still
  holds back is on it (`tutorial/ending.md` § What ENDS a training mission),
  since the pass tests the body type alone. A pig it
  snaps onto squeals (`P_SQUEA1`, volume 90, pitch 120, 0x497F06). The
  acting pig is a pig like any other here: a press with the cursor not
  moved snaps onto the shooter itself. The camera goes back SNAPPING to the
  mode it came from (`Camera::SetMode([game+0x51C], 1)`, 0x493987); put
  away, it glides back (`SetMode(4, 0)`, 0x493D38).
- `[gap]` **A tie in the second pass goes by kind, not by creation order**
  (senyaak/pigs-of-worldwar#610): the exe walks its object list from the
  head, in the order things were made (0x4A7DB0 appends,
  `effects/child-first-update.md` § The list), and its strict test keeps the
  first of two at the same flat distance (0x497E23).
  `lib/game/snapObjects.ts` puts the buildings and vehicles first, then the
  breakable props, then the pickups, so of two at exactly the same
  whole-unit distance the remake can take the other one.
- `[exe]` **It leaves from the ROCKET's muzzle**, row 1 of 0x4D0EE0 off the
  hand: index 28 of the shot routine's byte map is 0x0D, whose arm is
  0x47A076 (`weapons/missiles.md` § In flight).
- `[exe]` **The flight:** it leaves along the aim — which, unlike the guided
  missile's, has no 45° floor (`weapons/missiles.md`, 0x46A86D) — and the
  heading at 400 × the charge out of 4096, an ordinary falling shot for
  twelve frames; then gravity comes off and it
  steers onto the target, at most 0x40 of a turn (5.6°) a frame on each axis,
  flying straight at its launch speed (`weapons/missiles.md`, 0x436A2D,
  0x436ADD). The turn is lopsided: from one side it always takes the whole
  0x40 and overshoots, from the other it eases in by 0x40 and 0x20, so it
  weaves onto its line (0x436B90).
- `[exe]` **It bursts** within 512 of the target on every axis, after 250 to
  257 frames of steering, or on touching anything — forty points over 2048,
  force 3900, effect 0x49 (0x436C80, 0x436C66, 0x433182). It chases the
  POINT, never a pig that has moved.
- `[exe]` **It bursts on whatever it touches**, in the twelve falling frames
  and in the seek alike: the ground, a pig, a building, a vehicle, a prop or
  a crate. Both contact handlers ask only the row's a2 of 4 — the
  landscape's at 0x437F37, the object's at 0x438481 — with no test of the
  state (`weapons/missiles.md` § Meeting the ground, a body or a blast). Into
  water it goes out without a burst (0x437CC2). The engine tests the map's
  boxes and the crates as points and a pig at the two bodies' semi-axes end
  to end, along the frame's move in `LOB_STEP` pieces
  (`lib/game/bodyTouch.ts`, `bodyMet`).
- `[exe]` **The touch itself does nothing to what it meets**: a pig turns
  kind 35 away (0x478735..0x478756), and a vehicle, a building, a prop at
  rest and a crate on the ground answer a projectile with nothing; it takes
  only the blast. A crate still under its canopy loses it at the touch and
  drops (0x4665B1..0x46664E). A gun's barrel is out of the physics
  (`objects/barrels.md`, 0x43E5F9) and is met as its carrier's box.
- `[exe]` **Its firer is no body to it for the ten-frame launch hold** — the
  fire arm takes the pig's body out of the world (0x47AFED,
  0x47AFF6..0x47AFFC) — and a pig like any other after it.
- `[exe]` **Its burst is row 16**, the guided missile's: effect 0x49 reads the
  same row as 0x48 (`effects/rows.md`, § Row 16), so seven rust smoke jets,
  six puffs and six dark particles, and no fireball
  ([../effects.md](../effects.md)). `HOMING_EFFECT` in `lib/game/effects.ts`.
- `[exe]` **The view itself** — where the camera comes to rest, the cursor
  the pad moves and the point the placing press takes — is the targeting
  view of [../camera.md](../camera.md), built as `lib/game/targetView.ts`.
- `[exe]` **It flies as `WE_ROCKT`, nose first**: object 423, whose row of
  the name table is the mesh the 15 ROCKET's and the 16 GUIDED MISSILE's
  rows name (`weapons/missiles.md`, the rows table), and kind 35's row +0x26
  is 1 (0x4C25CE), so its body is turned to each frame's movement
  (`weapons/fire/projectile-pose.md`; [projectile-models.md](projectile-models.md)).
  `PROJECTILE_MODEL` in `lib/game/ammo.ts`, drawn by `three/rocketArt.ts`.
- `[exe]` **Its launch is `L_ROC` at volume 100, pitch 90** — the ROCKET's
  sample a tenth under the ROCKET's own pitch, the GUIDED MISSILE's a tenth
  over (0x47AFE6). **Its burst is `E_1` at 100/100**, the destructors'
  shared tail (0x43338A). `homing` and `blast` in
  `renderer/src/audio/battle.ts`.
- `[exe]` **The camera rides it in mode 0x0A** from the fire (0x49EC20 at
  0x47AFE6): 5000 from a point 1024 ahead of the missile, 45° above it, and
  45° round from straight behind, all turned by the missile's own yaw
  (`weapons/missiles.md` § Camera mode 0x0A, 0x4A444F, 0x4D9564) — the
  jetpack's view, on the missile instead of a pig, looking at the missile
  itself with nothing added above it. The snapshot hands the scene that yaw
  as the missile's heading (`lib/game/homingShot.ts`); `lib/game/jetCamera.ts`,
  `rideJet` in `three/chase.ts`.
- `[gap]` **Its trail is not drawn.** Kinds 34, 35 and 46 hang effect 0x14
  off the missile at the offset (0, −0xC8, 0) (0x4367AD), and the call's
  ninth argument is 1, so 0x48A3D0 turns that offset by the missile's body
  matrix (0x48A428..0x48A488; 0x4182A0 is `M·v`): with the body turned to
  the movement, that is 200 BEHIND the missile along its flight, not 200
  above it as `weapons/fire/constructor-other-switch.md` has it. The note
  is corrected and the trail built for the three missiles together
  (senyaak/pigs-of-worldwar#452).
- `[gap]` **Not built yet** (senyaak/pigs-of-worldwar#52): the marker the
  placement leaves (effect 5 at the target, 0x493A4F — what it looks like is
  not read, `weapons/targeting.md` § Still open).
- `[gap]` **Whether the skill menu opens while the view is up** is not read:
  the menu's key is not followed to the handler that answers it, so it is
  not known whether 0x495690 standing in for 0x492820 (0x4916DA) takes it
  away. The remake's targeting set, the guided missile's, does not open it
  (senyaak/pigs-of-worldwar#52).
- `[exe]` **A blast or another projectile sets it off**, in the twelve
  falling frames and in the seek alike. It goes off on touching any other
  projectile, flying or lying, which takes nothing from the touch
  (0x4382DE → 0x438401 → 0x438481, `weapons/projectile-contacts.md` §
  Meeting another projectile); the engine meets the bullets, the lobs, the
  jetpack's pack and the guided missile, none the water has put out, at the
  two rounds' semi-axes end to end (`lib/game/bodyTouch.ts`,
  `shellTouching`; each kind's own collider is
  [#483](https://github.com/senyaak/pigs-of-worldwar/issues/483)).
  A blast sets it off at any age. A blast's effect sweeps once, at its
  first update, and finds the flying missile while the two centres are
  within the blast's radius and the missile's corner radius,
  √(32² + 32² + 32²) ≈ 55.4, its collider being the box resized to 64 on
  every side (`weapons/projectile-contacts.md` § Meeting a blast, 0x43225C,
  0x409EF0; the candidate reach, `movement/sweep.md`, 0x406940), the height
  between the two taken in the exe's doubled space as for the jetpack
  ([jetpack.md](jetpack.md)). Its push goes onto the missile's velocity —
  across by `F·(1 − 3d/4R)`, up by twice that whatever the side, over the
  mass 30 (`weapons/fire/blast-push-projectile.md`, 0x40A500, 0x4321D7) —
  and its own handler sets it off in any state (0x438481): it moves one
  frame along the pushed velocity and bursts there, its own burst. A gas or
  healing cloud sets it off with no push (0x40A30E). A blast only reaches
  what is in its reach at its first moment (0x48A579..0x48A593).
  `lib/game/blastSweep.ts` (`strike`, `lastMove`), `blasted` in
  `lib/game/homing.ts`.
- `[gap]` **A gas cloud does not set it off in the engine**: only the
  heal's sweep (`mend`) is handed on; a gas cloud is swept by
  `lib/game/gas.ts` itself, which emits no `blasted` ([#585](https://github.com/senyaak/pigs-of-worldwar/issues/585)).
- `[gap]` **A blast reaches it through a wall**: the sweep's two
  line-of-sight rays (0x40A12B) are cast by no blast of the engine
  ([#553](https://github.com/senyaak/pigs-of-worldwar/issues/553)).
