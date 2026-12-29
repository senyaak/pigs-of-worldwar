# HOMING MISSILE

Skill 34. No class kit holds it; placed crates hand it over (crate byte 31,
`weapons/reachable.md`). `lib/game/targeting.ts` is the target and the
presses, `lib/game/targetView.ts` the view, `lib/game/homingAim.ts` the two
held for the battle, and `lib/game/homing.ts` the flight; the fire ladder
answers it (`lib/game/attack.ts`). Specs: `unit/homingAim.spec.ts`,
`unit/homing.spec.ts`, `unit/homingScreen.spec.ts`, `unit/snapObjects.spec.ts`,
`unit/targetView.spec.ts`, `unit/targetMarker.spec.ts`,
`e2e/002/homing-view.spec.ts`, `e2e/002/rocket-model.spec.ts`,
`e2e/002/target-marker.spec.ts`.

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
  across it, and the pig neither walks nor turns. Of a pair held together
  FORWARD wins, and LEFT ([input.md](../input.md)). The remake gives it the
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
  since the pass tests the body type alone. So is a HIDE decoy standing — a
  breakable built at the disguise, at the centre of the box its kind is built
  with, its half-height over the hidden pig's soles (`weapons/espionage.md`
  § Where the decoy stands, 0x47D31B..0x47D3A6; `lib/game/snapObjects.ts`) —
  though the hidden pig, which the pig pass does not skip (0x497B93..0x497BA5)
  and which stands on its decoy's spot, is taken first. The exe makes no
  flying debris to take: the breakable's constructor 0x48D000 has five
  callers — the map's props, the decoy, a dead pig's boots and a crate's
  canopy twice (`objects/breakable-box.md`) — and 0x48D2C6 is its own call
  of the moving-body maker, which every breakable gets. So is a crate the script holds
  back — on the shipped maps CAMP's alone (`script/held-crates.py`) — at the
  spot its record put it, unseen: the loader builds it there and only hides
  it (`script/notes.md` § A held-back object is on the object list all the
  time, 0x4A5BD9..0x4A5BF6, 0x4A5C42; `weapons/targeting.md` § The snap,
  0x497D67). A pig it
  snaps onto squeals (`P_SQUEA1`, volume 90, pitch 120, 0x497F06). The
  acting pig is a pig like any other here: a press with the cursor not
  moved snaps onto the shooter itself. The camera goes back SNAPPING to the
  mode it came from (`Camera::SetMode([game+0x51C], 1)`, 0x493987); put
  away, it glides back (`SetMode(4, 0)`, 0x493D38).
- `[exe]` **A tie in the second pass goes to the object the exe made
  first**: the walk runs from the head of the object list, and its strict
  test keeps the first of two at the same flat distance (0x497E23). The list
  is in creation order (its one insert, 0x4A7DB0, appends), a map's objects
  are made in POG record order whatever their class, and what the battle
  makes — a crate dropped by the script or a dying pig, one the skip-turn
  ladder hands out, a HIDE decoy — comes after every one of them, in the order made
  (`objects/load-order.md`; `weapons/targeting.md` § The snap). The engine
  orders the candidates by id, a record's being its 1-based place in the file
  and a made crate's or decoy's the next past every record's
  (`lib/game/snapObjects.ts`, `lib/game/scenery.ts`).
- `[exe]` **It leaves from beside the hand**, at the x and y of the ROCKET's row, 1 of
  0x4D0EE0, and its muzzle effect stands at the whole row, the barrel's end (0x47A0DC,
  0x47A128, `weapons/fire/muzzle-in-box.md`): index 28 of the shot routine's byte map is 0x0D, whose arm is
  0x47A076 (`weapons/missiles.md` § In flight).
- `[exe]` **The flight:** it leaves along the aim — which, unlike the guided
  missile's, has no 45° floor (`weapons/missiles.md`, 0x46A86D) — and the
  heading at 400 × the charge out of 4096, never under 150 (0x432170..0x432182), an
  ordinary falling shot for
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
  water it goes out without a burst (0x437CC2): it stops where it touched and
  sinks, 32 a frame for 25 frames, then is gone, and no blast or other
  projectile reaches it while it sinks ([../water.md](../water.md); 0x437D3B).
  The engine tests the map's
  boxes, the crates and the pigs by the missile's own box of
  64, turned to its flight ([shell-contacts.md](shell-contacts.md)), along
  the frame's move in `LOB_STEP` pieces (`lib/game/bodyTouch.ts`,
  `bodyMet`).
- `[exe]` **Its first frame ends in the pose it was born in** (0x432371); the
  update that turns it to its movement comes after the sweep (0x4361F2). So let
  go at the 45° it comes up with, square on at a touching pig, it clips the pig's
  head at a charge up to about 0x610 and passes over it at a stronger one
  (`weapons/fire/muzzle-in-box.md` § What the player sees). `touch` in
  `lib/game/homing.ts`; `unit/muzzleInBox.spec.ts`.
- `[exe]` **Of a body and the ground met at once the ground answers first**, as for a
  gun's round ([shell-contacts.md](shell-contacts.md)): a mine in the tile goes off, and
  water puts the missile out with no burst. On dry ground it goes off by either, once
  (0x437F45, 0x43848F; `weapons/fire/body-and-ground.md`).
- `[gap]` **Along the rest of a frame its whole box is asked.** The exe asks its middle on
  the way and its box where the frame ends (`movement/sweep.md` § The test). So a strong
  one aimed up can brush the head of a near pig that the exe's passes over.
  Owner: senyaak/pigs-of-worldwar#881.
- `[exe]` **The touch itself does nothing to what it meets**: a pig turns
  kind 35 away (0x478735..0x478756), and a vehicle, a building, a prop at
  rest and a crate on the ground answer a projectile with nothing; it takes
  only the blast. A crate still under its canopy loses it at the touch and
  drops (0x4665B1..0x46664E). A gun's barrel is out of the physics
  (`objects/barrels.md`, 0x43E5F9) and is met as its carrier's box.
- `[exe]` **Its firer is no body to it for the ten-frame launch hold**
  (0x47AFED, 0x47AFF6..0x47AFFC; [launch-hold.md](launch-hold.md)), and a pig like
  any other after it.
- `[exe]` **Its burst is row 16**, the guided missile's: effect 0x49 reads the
  same row as 0x48 (`effects/rows.md`, § Row 16), so seven grey smoke jets trailing rust,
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
- `[exe]` **It casts a shadow on the ground under it**, as every projectile
  above water does: the generic draw takes it by its type (0x45E267) and lays
  the spot at 0x45E351 with twice its collider's radius — kind 35's box of 64,
  size 110, 72 across on the ground (`library/shadow.md` § A pickup and a
  projectile; `weapons/fire/collider-by-kind.md`). None once doused and
  sinking (0x45E343). [../shadow.md](../shadow.md); `three/battle/shadows.ts`.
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
- `[exe]` **It trails the rocket's smoke 200 behind it** along its flight,
  effect 0x14 from 0x4367AD, made on its second frame of seeking
  ([trails.md](trails.md)).
- `[exe]` **The placement leaves a marker at the target**, effect 5
  (0x493A4F; the air calls' press makes the same one, 0x494009): five rings
  of forty dim puffs on one circle of radius 200 about the point, at the
  target's own height — a pig's or an object's position when the target
  snapped to one, the ground under the point otherwise. Each ring launches
  its forty straight up at one speed, `rand() % 40 + 15`, in one faint tint,
  three channels of `rand() % 5 + 2` out of 31; gravity 2 brings them back,
  and when the ring is below the point it hops again from where it is with a
  new speed and tint, so the five seethe on their own beats, from a sixth of a
  pig's height to about twice it. The puffs are 500 across, ADDED to the
  picture (flags 0x5A, 0x489D9D) and fading on their colour from 12..37 of
  255 to nothing; the whole marker is gone on its hundredth frame, four
  seconds, and it does not follow a target that moves
  (`effects/marker.md`, 0x488511, 0x4883A2, 0x48AAB9, 0x486D1A).
  `lib/game/targetMarker.ts` is the marker, an entry of the battle's list of
  effects and five more behind it, rolled from its stream
  ([../effects.md](../effects.md)); `three/targetMarkerArt.ts` draws it, and
  `unit/targetMarker.spec.ts` and `e2e/002/target-marker.spec.ts` hold it to
  the note and the canvas.
- `[gap]` **The snap does not take a crate's canopy**, though it is a
  breakable the second pass meets (`objects/breakable-box.md`;
  senyaak/pigs-of-worldwar#1125). A dead pig's boots are on the breakable
  list the snap reads since #591 (`lib/game/targets.ts`, `bootsTarget`), with
  no spec of the snap on them yet (#1125).
- `[exe]` **The marker's puffs wear `ptp1`**, entry 1 of `EXPLTIMS.MAD`, which
  type 7 names (0x486D1A): `[measured]` 64×64, 2941 texels of one neutral grey
  each, 7 to 21 of 31, the rest colour 0 and adding nothing
  (`effects/particle-sprite.md` § The puff textures, its `puff-textures.py`).
  One puff adds at most 8 to 25 of 255, but all two hundred lie over the middle
  of the circle, so the middle of the marker is white until its last half second
  or so and only the rim shows the faint tint (`effects/marker.md` § What the
  player sees). How it is added is every such sprite's
  ([../effects.md](../effects.md)); `e2e/002/target-marker.spec.ts` holds the rim
  to the sprite, pixel by pixel. With `EXPLTIMS.MAD` unreadable there is no
  marker, and the failure is reported.
- `[exe]` **The skill menu cannot open while the view is up**: it opens in
  the ordinary input handler alone (0x4929E3..0x492A81), which the battle
  skips while the view's flag is up (0x4916DA → 0x495690, whose mode-9 arm
  tests no menu bit), so the menu's key does nothing until the target is
  placed or the missile is put away (`weapons/targeting.md` § The skill
  menu). The remake's targeting set, the guided missile's, answers the key
  with nothing (`lib/game/controls.ts`, `verbOf`); `unit/homingAim.spec.ts`
  and `e2e/002/target-marker.spec.ts`.
- `[exe]` **A blast or another projectile sets it off**, in the twelve
  falling frames and in the seek alike. It goes off on touching any other
  projectile, flying or lying, which takes nothing from the touch
  (0x4382DE → 0x438401 → 0x438481, `weapons/projectile-contacts.md` §
  Meeting another projectile); the engine meets the bullets, the lobs, the
  jetpack's pack, the guided missile and the mines laid and lying still, a
  laid mine by its box of 64 seated on the ground, which stays (as for the
  guided missile, [guided-missile.md](guided-missile.md)), none the water
  has put out, each by
  its own kind's collider against the missile's box of 64 turned to its
  flight ([shell-contacts.md](shell-contacts.md); `lib/game/bodyTouch.ts`,
  `shellTouching`).
  A blast sets it off at any age. A blast's effect sweeps once, at its
  first update, and finds the flying missile when its sphere meets the
  missile's box, 64 on every side and turned to its flight
  (`weapons/projectile-contacts.md` § Meeting a blast, 0x43225C, 0x409EF0):
  32 past the blast's radius square to a face, farther on a diagonal
  (`movement/box-sphere.md` § When it hits, 0x404200; `catches`,
  `lib/game/blastCatch.ts`), as for the jetpack ([jetpack.md](jetpack.md)). Its push goes onto the missile's velocity —
  across by `F·(1 − 3d/4R)`, up by twice that whatever the side, over the
  mass 30 (`weapons/fire/blast-push-projectile.md`, 0x40A500, 0x4321D7) —
  and its own handler sets it off in any state (0x438481): it moves one
  frame along the pushed velocity and bursts there, its own burst, in the
  frame after the blast's and never in the blast's own, as the jetpack's pack
  does ([jetpack.md](jetpack.md); `weapons/fire/blast-push-projectile.md`
  § What the push does next, 0x4A895A, 0x4A8945, 0x4A8955). A gas or
  healing cloud sets it off with no push (0x40A30E). A blast only reaches
  what is in its reach at its first moment (0x48A579..0x48A593).
  `lib/game/blastSweep.ts` (`strike`, `lastMove`), `blasted` in
  `lib/game/homing.ts`.
- `[exe]` **A gas cloud sets it off too**, with no push, out to the cloud's
  row radius (512 for a canister, 2048 for the GAS SHELL's pop) past the
  missile's box, as a blast does, and only at the cloud's first moment
  (`weapons/projectile-contacts.md` § Meeting a blast, 0x489AAA..0x489AB3,
  0x40A30E, 0x48A579..0x48A593). `lib/game/gas.ts` says each cloud as
  `gasPuffed` with its radius, and `lib/game/flightSweeps.ts` hands it on with
  the blasts' sweeps (`unit/gasSetsOffInFlight.spec.ts`).
- `[exe]` **A blast does not reach it through a wall**: hidden from both of the
  sweep's sight lines, it is neither pushed nor set off
  (`weapons/fire/blast-sight-rays.md`, 0x40A272; `lib/game/blastSight.ts`,
  [blast.md](blast.md)).
