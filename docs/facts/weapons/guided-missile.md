# GUIDED MISSILE

Skill 16. No class kit holds it; placed crates hand it over (crate value 15,
[reachable.md](reachable.md)). Built: `lib/game/guided.ts` (the flight),
the fire ladder (`lib/game/attack.ts`), the `steering` control set
(`lib/game/controls.ts`, `lib/game/battle/steer.ts`) and the camera riding
it (`three/battle/watch.ts`).

- `[exe]` **It goes through the fire key like a gun**: no gauge, the battle
  cry, the ten-frame fuse, and the launch at the fuse's end, at the guns'
  full charge (`weapons/fire/gauge.md`, 0x493EEC; `weapons/missiles.md`,
  the fire arm 0x47AB08). It spends the turn.
- `[exe]` **The launcher is level while it is drawn** and jumps to 45° in the one step
  the draw ends, 28 steps or 1.12 s on: the draw writes 0 (0x469137 → 0x4691A5), and its
  end asks for a change of nothing (0x46E7EE), which the 45° floor answers. An aim key
  held during the draw moves nothing (0x46A803). A splash that cuts the draw short lifts
  nothing (0x4702B1..0x470313); the first step onto dry ground does
  (0x46BE3E → 0x46BFCF).
  `ai/guided-missile-aim.md` § The aim 16 actually holds; `drawBegins` and `drawEnds` in
  `lib/game/sights.ts`, `unit/missileDraw.spec.ts`.
- `[gap]` **A launcher whose draw the splash cut short, on a pig that climbs onto
  something with the water still under it**, stays level in the exe until the aim is
  moved (0x46BFCF refused at 0x46A803 and 0x467A88; `water/splash.md` § Out of it),
  and a missile fired before that leaves level. Ours is at 45° as soon as the pig may
  act.
- `[exe]` **It leaves** from beside the hand, at the x and y of the rocket's row, 1 of
  0x4D0EE0 (`weapons/missiles.md`, 0x47CF68 → 0x47A076), its muzzle effect standing at
  the whole row, the barrel's end (0x47A0DC, 0x47A128,
  `weapons/fire/muzzle-in-box.md`), along the aim — never
  under 45° (0x46A86D) — and the pig's heading, at **249 a frame**, and flies
  straight at that speed: its velocity is set along its own angles every
  frame (0x436AAB), so it neither falls nor slows.
- `[exe]` **The walk keys fly it**, 0x40 of a turn (5.6°) a frame on each
  axis while held: forward (the pad's UP) noses it DOWN, back noses it up,
  left and right turn it the way they turn a pig (0x494888..0x4948E9). The
  nose never reaches straight up or straight down: a turn that would take it
  there is refused (0x435EB0). The yaw is free (0x435EF0). While it flies the
  pig is not driven at all.
- `[exe]` **It goes off** on whatever it touches — the ground, a pig, a
  building, a vehicle, a prop or a crate, in both handlers (0x437F37,
  0x438481; `weapons/missiles.md` § Meeting the ground, a body or a blast) —
  or by itself after 750 frames and up to seven more (0x436AB0), thirty
  seconds at the exe's frame. The fuse is state 4's last test, after the
  frame's move and the velocity: it only sets state 6 (0x436AC4), and the
  burst comes the next frame, when the physics has moved it once more and
  state 6's arm finishes it (0x43614C, deleted at 0x4A8985) — one movement,
  249, past where the fuse ran out; a FIRE press in between is turned away
  as for a blast's state 6 (`step` and `ending` in `lib/game/guided.ts`).
  The burst: seventy-five points at the core over 2048,
  force 5200, effect 0x48 (0x433133). The touch itself gives nothing: a pig
  turns kind 34 away (0x478735..0x478756), and the rest take only the blast;
  a crate still under its canopy drops (0x4665B1..0x46664E). Its firer is
  out of the world for the ten-frame [launch hold](launch-hold.md) (0x47AB14, 0x47AB1E) and a
  pig like any other after it. Into water it goes out without a burst
  (0x437CC2): it stops where it touched and sinks, 32 a frame for 25 frames,
  then is gone ([../water.md](../water.md); 0x437D3B). While it sinks a FIRE
  press passes it by (the douse clears `[+0xA3]`, 0x437D44; the press needs
  it at 1, 0x494839), no blast or other projectile reaches it, and the keys
  still turn its angles (0x494872), though nothing moves it along them: the
  sink returns before the state machine (0x435F8E..0x43600C; `sinkStep` in
  `lib/game/guided.ts`). The engine meets the bodies as the homing missile does
  (`lib/game/bodyTouch.ts`, `bodyMet`).
- `[exe]` **A blast or another projectile sets it off.** It goes off on
  touching any other projectile, flying or lying, which takes nothing from
  the touch (0x4382DE → 0x438401 → 0x438481, `weapons/projectile-contacts.md`
  § Meeting another projectile); the engine meets the bullets, the lobs, the
  jetpack's pack, the homing missile and the mines laid and lying still — a
  body at rest on the grid is paired with one in flight like any other
  (`movement/pairing.md`, 0x416B70), and the mine's own handler does nothing
  for the missile (0x438401 → 0x438462), so the missile bursts on it and the
  mine stays — none the water has put out, each by
  its own kind's collider against the missile's box of 64 turned to its
  flight ([shell-contacts.md](shell-contacts.md); `lib/game/bodyTouch.ts`,
  `shellTouching`): a grenade's sphere of 64 sets it off 96 out from its
  path, level and square to it.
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
  `lib/game/guided.ts`. Once a blast has it, a FIRE press no longer sets it
  off: the hand-detonate turns state 6 away (0x435BB3..0x435BCD).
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
- `[exe]` **A second FIRE press blows it up where it is**, from its first
  frame: row 34 carries the hand-detonate flag and its flight state is never
  one the routine turns away (0x494839, 0x435BB3..0x435BCD).
- `[exe]` **The camera rides it** in mode 4 (0x47ABF3), behind the missile
  along its heading and **aimed at the missile itself**: the thrown branch's
  1536 look-ahead is computed and discarded in the PC build (0x4A230C; both
  branches load the subject's own x, y and z, 0x4A2281, 0x4A2311..0x4A2366),
  its axis easing up to mode 4's look 0xAC above it (0x49FCED,
  [../camera.md](../camera.md)). The launch is `L_ROC` at volume 100, pitch 110 (0x47AB08).
- `[exe]` **From whichever of mode 4's two rows the turn left in force**
  (`weapons/fire/weapon-in-hand-stamp.md`, the stamp 0x49F6F0): the BLADE row,
  1500 out under an 800 ceiling (19.7° above level), or the THROWN row, 3500
  under 692 (29.2°). Every turn starts on the blade row (0x48FB2E); a blade in
  hand stamps it (0x493C25), a thrown weapon, a mine, a charge or the jetpack
  the thrown one (0x493C89); putting any drawn skill but 62 away stamps the
  blade row (0x493D0F, 0x493D2A); 16's own take-in-hand stamps nothing
  (0x493C9D). A player changes weapon only through the menu, whose opening
  puts the old one away (0x492A6E), so **a player's missile is ridden from
  the blade row**. A computer pig holsters without the put-away (0x49064F)
  and so rides the **thrown row** after drawing a thrown weapon earlier in
  the turn. A mine or a charge laid stamps the blade row on its way
  (0x494773, 0x494614), and so does a jetpack pilot handed back with its turn
  kept, the jetpack's press flag still up (0x49476C..0x494773,
  `turns/press-flag.md`): a 16 chosen after the landing, by a player or the
  computer, is ridden from the blade row. `lib/game/handRow.ts`, the `rideBlade` and
  `rideThrown` views of `three/chase.ts`.
- `[exe]` **What is drawn** is `WE_ROCKT`, the model both its row and the
  15 ROCKET's name (`weapons/missiles.md`, the rows table;
  `objects/name-table.md`, row 422 of 0x4D9680), out of the map's archive
  (`three/rocketArt.ts`, [projectile-models.md](projectile-models.md)).
- `[exe]` **It flies nose first, and turns as it is steered.** Its row's
  +0x26 is 1, so every frame it moves, its body — and the model the draw
  places by it — is turned to that frame's movement
  (`weapons/fire/projectile-pose.md`, 0x4361F2..0x436297; the draw
  0x45E1FA..0x45E246). `lib/game/flightFacing.ts`, `three/noseAlong.ts`.
- `[exe]` **Its path trails the steering by a frame.** The exe's frame runs
  the game logic first (0x47FB35), where the pad turns the angles
  (0x494888..0x4948E9); then the world step (0x47FBD4), whose physics
  (0x4A8945) moves the missile by the velocity the last frame set, and only
  then does state 4 set the new one along the turned angles (0x436AAB;
  `weapons/fire/projectile-pose.md` § The order within a frame). So a key
  pressed on one frame first bends the path on the next, and the frame a key
  is let go still moves along the last turn; the path is straight from the
  frame after. While a walk key is held its path, and the nose that follows
  it, is one frame's turn (5.6°) behind the angles. `step` in
  `lib/game/guided.ts`; the drawn flight carries the movement (`GuidedShot`,
  `lib/game/snapshot.ts`).
- `[exe]` **Its burst is row 16**, not the grenade's fireball: effect 0x48
  (0x433133) reads parameter row 16, a fan of seven grey smoke jets trailing rust on the
  first frame, six puffs on the third and six dark particles on the ninth
  (`effects/rows.md`, § Row 16; [../effects.md](../effects.md)).
  `GUIDED_EFFECT` in `lib/game/effects.ts`, `unit/missileBursts.spec.ts`.
- `[exe]` **With no walk key down, a joystick's stick flies it** like an
  aircraft, in proportion: each frame the pitch takes **+Y/2** and the yaw
  **−X/2** of the stick's bytes, halved toward zero — back on the stick noses
  it up, right turns it right, 63 at full push against a key's 0x40, and the
  dead centre turns nothing (`weapons/missiles.md` § The pad STEERS the shot,
  `frontend/analog-input.md`; 0x4947FB..0x494831, 0x494900..0x494938). The
  nose is held off the vertical as under the keys (0x435EB0). While any walk
  key is down the stick is not read at all, even when both of a pair cancel
  (0x4948EE): the steering set hands over whether one is (`walkKeys`,
  `lib/game/controls.ts`). `stickTurn` and `flyTurn` in `lib/game/guided.ts`,
  `lib/game/battle/steer.ts`.
