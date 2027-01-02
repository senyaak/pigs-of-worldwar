# The battle camera

- `[exe]` **THE VIEW IS 53.13° TALL, 67.38° wide at 4:3.** The library
  projects the battle itself, with a focal length equal to the screen's
  height on a 4:3 screen at rest — the models' `⌊2·cy/15⌋·live` with `live`
  15 (`_d3d.dll` 0x10006709..0x10006731), the ground's two factors (0x100076A5..
  0x100076C7) — so the view is 2·atan(1/2) tall and 2·atan(2/3) wide, at every
  4:3 resolution. The π/4 matrix the library hands Direct3D (0x100096FC) places
  no vertex. `library/projection.md`, `scale/notes.md`. Code:
  `three/fieldOfView.ts`, set on the battle's camera in `three/battle.ts`;
  every per-mode position and distance is unchanged. Specs
  `unit/fieldOfView.spec.ts`, `e2e/002/battle-view.spec.ts` (the focal length
  measured on the canvas). The battle's picture is as big as the launcher's
  Display Mode, 4:3 whatever shape the window has ([launcher.md](launcher.md)).

- `[exe]` **THE PRESS VIEW, mode 0x10.** Pressing fire with a mine, TNT,
  SUPER TNT, SUICIDE, HEALING HANDS, MEDIC, PICK POCKET, HIDE or SHOCKWAVE
  (35..38, 51..56) — MEDIC and HIDE as the skill menu takes them, with no
  press ([turns.md](turns.md)) — slides the camera round to a low three-quarter view of
  the acting pig: about 1470 out on the flat and 768 above the ground —
  22° down on open ground — 113° round from the way the pig faces, looking
  at the middle of the pig. It closes a sixth of the gap a frame on the flat and a
  fifth in height and stops within 20; it climbs to see over ground rising
  between it and the pig, never steeper than 67.5° down; inside a building
  or vehicle it keeps twice the distance; it swings with the pig if the pig
  turns; the old view's look above the pig fades out a third a frame — the
  common tail's ease toward the press view's none, from the old mode's look
  (mode 4's 0xAC), truncated, so it comes to rest 3 above the pig (0.26°),
  not on it (0x49F794, 0x4A0DC7..0x4A0DF1; the replay `press-camera.py`).
  `weapons/fire/press-camera.md`, the handler 0x4A3620, its branch
  0x4A3895..0x4A3A10, § Where it settles. Code: `lib/game/pressCamera.ts`,
  `lib/game/handLook.ts`, `three/chase.ts` `press`; specs
  `unit/pressCamera.spec.ts`, `unit/handLook.spec.ts`,
  `e2e/002/press-camera.spec.ts`.
- `[exe]` **It holds through the ten-frame fuse and the skill's clip**:
  35..38 clip 77, 28 frames; 51, 53, 55, 56 clip 81, 53 frames; 52 clip 78,
  74 frames; 54 clip 79, 51 frames (§ How long it lasts). Then 51 and 56
  hand on to the blast camera, mode 2 (0x47CC67, 0x47CD26); 53 and 55 keep
  it until everything has stopped (mode 13, 0x494632) — here, until the
  sergeant's beat or the handover; 35..38, 52 and 54 go back to the
  weapon-in-hand view. The fuse is the remake's own `FIRE_FUSE` and the
  clip's frames go at the engine's frame (`fromExeFrames`, `time.md`).
  `lib/game/pressView.ts`, `unit/pressView.spec.ts`. A HEALING HANDS with
  nobody to heal is held the same way: the view is asked for before anybody
  is looked for (0x469522; [heal.md](heal.md)), `unit/healPress.spec.ts`.
- `[exe]` **It ends behind the pig and off to its LEFT.** The camera looks
  along the heading less 0x300 (0x4A3968..0x4A3976); the library draws the
  world left-handed, so a smaller heading is a turn to the pig's right, the
  look is 67.5° to the right of the nose, and the camera, opposite its look,
  stands on the side of the model's +z, the pig's left: on screen the pig
  faces into the picture toward the left edge. `weapons/fire/press-camera.md`
  § The press's branch step 4, `library/handedness.md` (senyaak/pigs-disasm#464).
  A remake heading runs the other way round (the model's +z turned by
  `heading + PIG_HEADING_OFFSET` is (−cos h, sin h)), so the exe's minus is
  the remake's plus: `PRESS_TURN`, `lib/game/pressCamera.ts`. Specs
  `unit/pressCamera.spec.ts`, `e2e/002/press-camera.spec.ts`.
- `[exe]` **What the view looks at is the middle of the pig**, its body
  position: the centre of its box, 160 above the ground under it and 95
  above the model's origin (`Pig::GetGroundY` 0x479860, the half-height
  added at 0x479897; the draw 0x4410C2, 0x441185..0x4411AA;
  `weapons/fire/press-camera.md` § The press's branch, steps 1 and 2).
  `PRESS_LOOK_RISE`, `pressLook`, `lib/game/pressCamera.ts`;
  `unit/pressCamera.spec.ts`.
- `[exe]` **A PAUSE in the press view flies over the map, and gives the camera
  back cut and standing still.** PAUSE puts the camera in mode 7 whatever mode
  has it (0x49205F; [pause.md](pause.md)). CONTINUE and the pause button ask
  for the press view again with a snap (0x49219E, 0x491F61), and its snap
  branch puts the camera 1500 out from the pig, 135° round from the way it
  faces and to its left, 300 over its body and never lower than 768 over the
  ground under the camera (inside ±15000 of the middle) — 768 up on flat
  ground — looking straight at the middle of the pig (0x4A36C0..0x4A3894). It
  is the same 1500 inside a building or vehicle. Then it neither moves nor
  turns again, whatever the pig does (0x4A36C5): a defect of the exe, built as
  the exe has it ([exe-fixes.md](exe-fixes.md)). What ends it is what ends the
  view: the weapon-in-hand view, or mode 2, which opens from where the camera
  stood. A press cannot be let go of or taken back in between. A second pause
  cuts it again, from the pig as it stands then; the next press glides. The
  name plates keep what the map view left, up ([hud.md](hud.md)).
  `frontend/pause-camera.md`. Code: `lib/game/battle/cameraBack.ts`,
  `pressCut` in `lib/game/pressCamera.ts`, `three/chase.ts` `stand`; specs
  `unit/pressPause.spec.ts`, `e2e/002/press-pause.spec.ts`.
- `[gap]` **A pause in the other camera modes gives the camera back with no
  cut.** The exe asks for each with the same snap (0x491F61, 0x49219E;
  `frontend/pause-camera.md`); here the camera goes on from where it stood
  when the pause began. The weapon in hand, mode 4, which the aim views come
  back as too (0x49204C), would be cut straight behind the pig and glide on
  (0x4A2121..0x4A2272); the ride round a thrown
  weapon, 0x0D, would start over (0x49F912, 0x4A0C1F); a crate's view, mode 0,
  and the jetpack's and the homing missile's, 0x0A, would be rigid on their
  subject from then on (0x4A0FDC..0x4A10CF, 0x4A43C0, 0x4A0C1F;
  `frontend/pause-snap-modes.md`); hand to hand, 0x13, would stand still, as the press
  view does (0x4A49E0..0x4A4BAA); the blast view, 2, would pick its pig again
  (0x49F8F3..0x49F908). senyaak/pigs-of-worldwar#1617. The targeting view, 9, refuses the map view
  (0x49F75B..0x49F763; senyaak/pigs-of-worldwar#1214).
- `[exe]` **It takes a TNT the turn's clock ran out over.** With a 37 TNT or
  38 SUPER TNT of the acting pig still lying as the time runs out, the view
  leaves the pig and glides from where it stood to the charge
  (0x490055..0x49009D). It frames it as it frames a pig: 1500 from it and 768
  over the ground at the least, twice as far with the pig in a building or a vehicle or on its way through the
  door, looking at
  the middle of its box, half its height over the ground (64 or 96 of the
  exe's). It comes round by the charge's own turn, which landing put back to
  none, so to the same side of it on the map whichever way the pig faced
  (0x4A3965, 0x437FBD). The look above fades out from 0x46 and not mode 4's 0xAC,
  a shot made mode 4's subject having lowered it (0x49ECC3). It stays there for
  the rest of the fuse, about 55 to 62 frames, and at the charge's end, burst or
  put out by water, hands on to mode 2 on a marker there, from where it stands
  (0x4357F9..0x435886). No other end of a turn does this. The arm's other
  shot, the jetpack's pack, it refuses (0x490085).
  `turns/run-out-camera.md`. Code: `lib/game/chargeCamera.ts`,
  `lib/game/battle/runOut.ts`, `three/battle/chargeWatch.ts`; specs
  `unit/runOutCamera.spec.ts`, `unit/handLook.spec.ts`,
  `e2e/002/charge-camera.spec.ts`.
- `[exe]` **A pause while it is on that charge cuts to a place off the CHARGE.**
  The wait for the charge takes the pause button (0x495258..0x49525C), the map
  view keeps the subject it found (0x49FB08, 0x49FB1E) and the close gives it
  back (0x49F86C), so the cut above is made from the charge: 1500 out by the
  charge's own turn and 0x600 more, 300 over its middle and never lower than 768
  over the ground, looking at its middle (0x4A36CB..0x4A3765). There the camera
  stands until the charge is over, a charge thrown meanwhile included, and mode 2
  opens from there. A second pause cuts again, off the charge where it is by
  then. A cut a pause made in the pig's press window has no part in it: the
  charge is a new subject, asked for with no snap (0x49EC81, 0x49009D). Code:
  `giveCameraBack` in `lib/game/battle/cameraBack.ts`, `stand` and `cut` in
  `lib/game/chargeCamera.ts`, `three/battle/chargeWatch.ts`; spec
  `unit/chargePause.spec.ts`.

- `[exe]` **THE CUT TO A HURT PIG, mode 3.** When the turn's end looks at a
  pig it left under twenty points ([turns.md](turns.md)), the camera is put
  1000 out in front of the pig along the way it faces, 300 above its body and
  never lower than 768 over the ground under the camera (inside ±15000 of the
  middle), looking at the body — on flat ground 768 up, about 31° down. It is
  put there again every step, not eased, so it stays in front of the pig
  whatever the pig does. `damage/dying-camera.md` § The cut (0x4A1AB9..0x4A1C7F),
  `scanner/plates-up.md` § Mode 3's cut (0x4A1C8D: under state 6 the settled
  flag stays down); asked for by the pass at 0x49780B..0x497821. Code:
  `lib/game/subjectCut.ts`, `lib/game/passCamera.ts`,
  `three/battle/passWatch.ts` (the `cut` view, on `chase.visit`); specs
  `unit/subjectCut.spec.ts`, `e2e/002/hurt-visit.spec.ts`. Not built: the
  extra distance a pig on a parachute adds, 25 a step (0x4A1E31..0x4A1E5E),
  which no pig carries at the end of a turn.
- `[exe]` **The same cut stands on two more living pigs**, the name plates up
  throughout. On **the pig that reacts to the sergeant's remark**, for as long
  as he speaks (0x497917, 0x497926; [animation.md](animation.md)): the one that
  took the turn, or its side's first left when that one is gone. With nobody
  left to react the camera stays where it stands and touches the plates no more
  than it moves (0x4A19EE). And on **each survivor the ending's tour comes to**
  (0x490F70, 0x490F7F), below. `turns/end-of-game.md`, `turns/camera-give-back.md`. Code: `speak` in `lib/game/battle/sargeBeat.ts`,
  `lib/game/battle/ending.ts`, `three/battle/passWatch.ts` (the `cut` and `rest`
  views); specs `unit/livingCut.spec.ts`, `e2e/002/tour-camera.spec.ts`.
- `[exe]` **The ending's tour: the first two seconds are the acting pig's**, in
  the turn's own view, mode 4 on the blade row behind it (0x48FB2E, 0x48FB43,
  0x48FB51). It is the last of the winners' side to have played, or whoever just
  played in a score game, and nothing asks its state: one whose body is gone is
  looked at where it lay. Then every two seconds (0x490EFF) the camera goes on to
  the next pig of the one list every side's pigs are on, and from the tail to the
  head (0x490F0C..0x490FA5), **round and round until the ending is left**
  (0x490F04): by a key after three seconds, or by itself at 19.98. Passed over
  are the removed, those off the field (0x490F46..0x490F53) and the pig the
  camera is on (0x490F6B). **One in a building or a vehicle is shown**, which is
  the mount, and so is one still dying, which the camera backs off from. With
  nobody else to show the camera stays as it is, so a lone survivor that is the
  acting pig keeps the turn's view to the end. On no pig, its own taken off the
  field to come back, it stands still and goes on from the list's head
  (0x46724A, 0x490F33). `turns/end-of-game.md`. Code: `lib/game/endOfGame.ts`,
  `lib/game/battle/ending.ts`, `three/battle/endingWatch.ts`; spec
  `unit/endingTour.spec.ts`.
- `[exe]` **What mode 3 looks at is the pig's body**, alive or dying: the
  middle of its box, 160 over the ground a pig stands or swims on (0x479860;
  `damage/dying-camera.md` § The cut, `movement/collision-box.md` § Where the
  box stands), so from its place 768 up it looks 31.3° down. A pig that sits
  in a vehicle or a building has its body at the mount's, and the camera looks
  at that (0x440124..0x44018D, 0x49A5F2..0x49A64D; `damage/dying-inside.md`
  § Where the body is, and that it sleeps). Code: `visited`,
  `lib/game/battle/view.ts`; spec `unit/visitedBody.spec.ts`.
- `[exe]` **THE DYING PIG'S CAMERA, mode 3.** The pig the turn's end finds dead
  gets the same cut once: 1000 in front of it, 768 over flat ground and higher
  over a body on a rise, looking at it (0x4A1AB9, settled at 0x4A1C7F). Then
  the camera backs off: it stands for about three steps, then goes out along
  the line in front of the pig 20 a step, 500 a second, at the height the cut
  gave it, a sixth of the gap to its target in x and z and a fifth in height a
  step and nothing within 20 of it (0x4A1FAF, 0x4A0B50). Ground that rises in
  the way lifts it. It ends 9200 from the body (0x4A1FA9: the extra distance
  stops on 8200). With several dead, each is cut to in turn, in the pigs'
  order, and backed off from afresh; after the last the camera goes on
  backing off over its boots until the sergeant's remark or the next turn. A
  pause that ends over it cuts once more, 1000 and the extra distance the
  camera had come to in front of the body, and the backing off goes on from
  there (0x491F61, 0x49219E; the extra is given back at 0x49F7E8 and not
  zeroed, 0x49F872; `frontend/pause-camera.md`), with nothing left of the look
  above it that is told below (0x49F78C..0x49F790, 0x4A4D5E). It
  belongs to the turn-end pass (0x49780B..0x497821): a pig that drowns while the
  turn runs never gets it (0x46F60D). One that is not on turn is not cut
  to and holds nothing: unless the follow camera, mode 2, is up (the known gaps
  of the blast view, below), the view stays where it was; the clock runs and the
  controls stay the played pig's, its bang included, and only the turn's end
  waits for the body (0x46FA64). So too one drowned with no shore in reach
  (0x468AD4). `unwatched` in `lib/game/corpses.ts`; spec
  `unit/drownedCamera.spec.ts`. The played pig's own drowning ends its turn, and
  the turn's end has a camera for it (below, **The end of a turn**).
  `damage/dying-camera.md`,
  `damage/dying-body.md` § The camera on a dying pig. Code:
  `lib/game/passCamera.ts`, `lib/game/cameraProbe.ts`,
  `lib/game/battle/hurtWatch.ts` (`visited`), `lib/game/battle/cameraBack.ts`,
  `three/battle/passWatch.ts`;
  specs `unit/passCamera.spec.ts`, `unit/deathAtTurnEnd.spec.ts`,
  `e2e/002/death-at-turn-end.spec.ts`. No key moves it: the camera's hand keys
  in the wait after a death (0x49540A) have no arm for mode 3
  (0x49572E..0x49574B, the byte map at 0x496514). When the turn
  ended with a weapon in hand, mode 4's look above the pig is left over
  (0x494466, 0x49F78C): the cut aims without it, and as the camera backs off
  the picture is lifted by it, 115, 77, 52 … of 4096ths, down to 3, where it
  rests (0x4A0DC7..0x4A0E35). It goes on from one dying pig to the next
  (0x49F755). `lib/game/battle/endTurnCamera.ts` (`leftLook`).

- `[exe]` **THE BARREL CAM, mode 0x11.** Holding the aim view with a
  pillbox's 45 HEAVY M-GUN or 46 FLAME THROWER takes the camera off the
  pig and out to the barrel: 160 in front of the barrel's hinge along the
  way the pig faces — which inside is the building's, so just past the
  muzzle of a level barrel and outside the front wall — at the hinge's
  height, held no lower than the ground under it with no clearance. It
  glides there a third of the gap a frame (an axis within 3 stays), turns
  to the pig's facing a sixth of the gap a frame the short way round, and
  tilts toward the aim a sixth a frame, each angle at least one 4096th a
  frame. The camera does not rise or fall with the barrel; only its look
  does. `weapons/fire/barrel-cam.md`, the handler 0x4A3EF0 on its eased
  branch 0x4A4181..0x4A43BF, asked for as `0x49F740(0x11, 0)` (0x492EC8).
  Code: `lib/game/barrelCam.ts`, `lib/game/barrel.ts` `barrelHinge`,
  `three/chase.ts` `barrel`; specs `unit/barrelCam.spec.ts`,
  `e2e/002/camera.spec.ts`. Its two black side bars and crosshair, and the
  rifle cam's mask, are the dashboard's ([hud.md](hud.md)).
- `[exe]` **The pillbox's barrel is not drawn while the barrel cam is up.**
  It goes the frame the view comes up with 45 or 46 in hand (0x492E5D), the
  barrel alone: the pillbox stays. It is drawn again at the first of four: the
  aim key let go (0x49290C), the shot, which for 45 and 46 is the press of FIRE
  (0x493B8C), the pause opening (0x492018), and the turn handed on (0x48F597).
  A key still down once the pause has closed takes the view back, and the
  barrel goes again. The key is read in a turn's ordinary frames only, so a
  clock that runs out down the view leaves the barrel hidden through the wait,
  until the turn is handed on. No other view hides a barrel: those four only
  ever show one, so a tank's and a big gun's are always drawn.
  `objects/barrel-hidden.md`. Code: `lib/game/hiddenBarrel.ts`, drawn by
  `three/mountArt.ts` `hideBarrel`; specs `unit/hiddenBarrel.spec.ts`,
  `e2e/002/hidden-barrel.spec.ts` (the canvas).

- `[exe]` **THE WEAPON-IN-HAND VIEW, mode 4**, which the acting pig is
  watched in whenever it can be moved — on the blade row (the `blade` view)
  or the thrown row a thrown weapon in the trotters stamps (the `lob` view)
  — and a ridden 16 GUIDED MISSILE rides in (`rideBlade`, `rideThrown`). It
  stands the row's distance from the
  subject ITSELF under the row's ceiling — 3500 under 692 (29.2°) for a
  thrown weapon — and aims at the subject's own position: the thrown
  branch's 1536 ahead is computed and discarded in the PC build
  (`weapons/fire/weapon-in-hand-stamp.md`, 0x4A230C, 0x4A2281,
  0x4A2311..0x4A2366). This replaces the `[play]` look 768 past the pig the
  lob view used to carry. Its axis rests **0xAC 4096ths (15.1°) above** the
  subject (`weapons/fire/targeting-camera.md` item 5, 0x49FCED): taking the
  view, the look rises toward it a third of the remaining gap a frame (the
  float 0.333, truncated) and stops 3 short, at 0xA9, because a third of 3
  truncates to nothing; a change of mode starts the next one's ease from
  0xAC, the old mode's look, not from the tilt in use (0x49F78C..0x49F790,
  the tail 0x4A0DC7..0x4A0E35). Code: `lib/game/handLook.ts`,
  `three/chase.ts` (`handRig`, `follow`); spec `unit/handLook.spec.ts`.
- `[exe]` **While the acting pig is in a building or a vehicle, a view that keeps a
  row's distance keeps twice of it**, mode 9 excepted (0x4A0991..0x4A09C9). It is the
  ACTING pig that is asked about, whatever the camera is on. It is so from the first
  frame of the climb in, which names the carrier (building 0x46A2BB, vehicle
  0x469FB4), to the end of the way out, whose clip's end forgets it (building
  0x47CB25, vehicle 0x47C8C6; `objects/getting-inside.md` § The four door arms).
  `lib/game/rowDistance.ts`, `carried` in `lib/game/snapshot.ts`. The views it is
  met in:
  - the weapon in hand, mode 4: 7000 round a pillbox after its 45 or 46. A cut to it
    stands at the row's own and glides out from there (0x4A213F..0x4A2276). Specs
    `unit/keyHeldThroughShot.spec.ts`, `unit/doorDistance.spec.ts`,
    `e2e/002/pillbox-burst-camera.spec.ts`;
  - the throw view, mode 0x12: 3400 (0x4A484D). `[gap]` The exe first takes off the row what
    the camera is short of 768 over the ground under it (0x4A4814..0x4A482E), so on flat
    ground it stands about 2986 off, and about 1490 off a pig on foot
    (`weapons/fire/tr-cam.md` § The distance); here it is always 3400 and 1700
    (senyaak/pigs-of-worldwar#1434);
  - a crate coming down, mode 0: 6144 (0x4A111C);
  - a mine the ground refused a BIG_GUN's MINE SHELL, mode 0x0A: 10000 (0x4A4565);
  - the charge the clock ran out over, mode 0x10: 3000 (0x4A3949);
  - the backing off from a dying pig, mode 3: 1000 more (0x4A1FD1), and not its cut
    (0x4A1B6E). Spec `unit/passCamera.spec.ts`. The glide onto a canopy as a mission
    opens is the same mode and the same rule (0x4A1D6F).

  The other four: `unit/carriedDistance.spec.ts`. The ride round a thrown weapon
  (mode 0x0D), the follow camera (mode 2), a round looked after (mode 1), the scope
  and the barrel cam never ask for a row's distance this way (`callers 4A0960`).
- `[exe]` **In a TANK or an AM_TANK mode 4 looks along the barrel, and out of one it
  swings round only when the way out is over.** Mode 4 alone does it (0x4A2444 is
  the one call of 0x43EB70 in the camera), for an acting pig in state 3 whose
  carrier has a barrel (0x4A23FA..0x4A2451); a ridden missile it looks along itself
  (0x4A23DB..0x4A23E6). The state comes as the climb in ends (0x47CAA7) and goes as
  the way out does (0x47C8BC), so the climb in looks along the pig, and all the way
  out along the barrel, though the pig is turned on its first frame (0x469C34). Then
  the place the camera eases to goes the whole way round at once (0x4A2476). Out of a
  building, and out of a vehicle with no barrel, that is on the first frame out
  (0x4A2453). A barrel has no turn of its own: only its tilt on a leaning hull takes
  it off the hull's heading. A cut to the view stands behind the pig's own facing
  (0x4A21ED..0x4A2226). `weapons/fire/weapon-in-hand-camera.md` § Which way it looks.
  Code: `actingBarrel` in `lib/game/battle/doorClip.ts`, `three/chase.ts` `want`;
  spec `unit/barrelLook.spec.ts`.
- `[gap]` **A TANK's barrel straight up on a level hull turns the exe's mode 4 to one
  fixed side of the world**, whatever way the hull stands: the barrel's line over the
  ground is cut to whole numbers and comes to nought (0x43EBFD, 0x43EC0C;
  `weapons/fire/barrel-look.py`). Here the view stays along the hull
  (senyaak/pigs-of-worldwar#1867).
- `[exe]` **The aim key does not bring the aim view back from the shot to the end
  of the turn, held through it or let go and pressed again.** The shot (the press of a
  gun, the release or the full gauge of a thrown weapon) takes the sights, the
  overlay and the zoom down and draws the pillbox's barrel again (0x469477,
  0x494291, 0x493B8C), and the view eases to mode 4 behind the pig: on the thrown
  row for a thrown weapon and for 14, 45 and 46, on the row it finds for any other
  gun. It stands there for the ten frames of the fuse; what has the camera then is
  [weapons/shot-camera.md](weapons/shot-camera.md)'s. The key brings the sights up
  in the ordinary mode only (0x4916F6), which the shot has left (0x494584): that
  mode is back when the pig is, in a turn a laid charge or a 50 JETPACK has not
  ended (0x494340, 0x494655), or with the next turn, and a key still down gets its
  aim view then (0x492E7A). In the wait it turns the follow camera alone
  (0x49527C, 0x49647C; § The blast view); and in the watch over a hurt pig, held,
  it ends the watch past its half as any key does (0x491966, 0x491A37). `weapons/fire/sights-after-shot.md`.
  Code: `setSighting` in `lib/game/battle.ts`; spec
  `unit/keyHeldThroughShot.spec.ts`.
- `[exe]` **Every turn opens in mode 4 on the blade row, and the pig is
  never watched from the chase while it can be moved.** `NextTurn` stamps
  the blade row and asks for mode 4 on the acting pig (0x48FB2E, 0x48FB51),
  in a player's turn and a computer's; of every call of `SetMode`, the four
  that take mode 0 each hand back to mode 4 before the pig can act
  (`weapons/fire/empty-hand-camera.md`, senyaak/pigs-disasm#327). So empty
  hands, a blade and a gun are watched from the blade row, 1500 out under
  19.7°, looking 0xAC above the pig; a blade taken or a skill put away
  stamps the blade row again (0x493D2A, `weapons/fire/weapon-in-hand-stamp.md`),
  a thrown weapon, a mine or a charge the thrown row, and a gun stamps
  nothing. Between the two rows only the row changes: mode 4 already
  stands, so `SetMode(4, …)` returns at once (0x49F755) and the look stays
  where it rests. Code: `HAND_VIEW` in `three/chase.ts`, chosen in
  `three/battle/watch.ts` from the battle's row (`lib/game/handRow.ts`);
  specs `unit/restCamera.spec.ts`, `e2e/002/battle-view.spec.ts` (the pig
  drawn low in the opening view).
- `[exe]` **A crate is watched from the chase, mode 0, looking 0x46 (4.2°)
  above it** (`weapons/fire/targeting-camera.md` item 5, 0x49FCF8). Mode 0
  runs the same tail as mode 4 (0x4A10CF, 0x4A11C3, `scanner/plates-up.md`),
  so the look eases from mode 4's 0xAC down toward 0x46 a third of the gap a
  frame and rests 3 above it, at 0x49; when the crate is still the turn
  hands the camera back to mode 4 on the acting pig
  (`weapons/fire/empty-hand-camera.md`, 0x494614..0x494622,
  0x49474F..0x49475E), whose look eases up from 0x46. Code: `CHASE_LOOK`
  in `lib/game/handLook.ts`, `ride` in `three/chase.ts`; spec
  `unit/restCamera.spec.ts`. The remake watches the crate a blow sets down
  this way (the aftermath), and the last of the crates a turn opens with
  ([counted-crates.md](counted-crates.md)); the random drop and a map
  command's countdown crate have no camera of their own here.
- `[exe]` **What stands between the camera and what it follows hides it.**
  Nothing in the camera's code looks for what stands before its subject: none of
  the ten callers of `Map::IsBlocked` is in 0x49E000..0x4A6000
  (`weapons/fire/blast-visual-row.md` § The camera does NOT avoid walls). It asks
  for the ground's height, to keep off the ground, and the one ray it casts,
  0x4A0550, only limits the sniper rifle's zoom
  ([weapons/scope-zoom.md](weapons/scope-zoom.md)). So a house, a tree or a
  piece of scenery before the pig is drawn whole, and the camera keeps its heading behind a wall. Specs
  `e2e/002/seethrough.spec.ts` R1 (on the canvas), `unit/hiddenSubject.spec.ts` R2.

  Play asked for two moves against it. Both are written and switched off, in
  `lib/game/patches.ts`, and come back as mods after rc1
  ([../wishes.md](../wishes.md)):
  - `seeThrough`: the scenery that covers half the acting pig or more is drawn
    see-through (`lib/game/seeThrough.ts`, `three/battle/seeThrough.ts`). It tests
    the box a piece was placed with, also once the piece is knocked loose or
    turns. Pinned by `e2e/002/seethrough.spec.ts` R3.
  - `clearHeading`: the camera that watches what a blow left tries headings up to
    96° each way until it can see it (`lib/game/sightline.ts`, `ride` in
    `three/chase.ts`). Pinned by `unit/hiddenSubject.spec.ts` R3.
- **The `chase` view** is left only for a pig the turn is not given to, and
  draws no look. The pig an ending starts on is not one of those: its two
  seconds are in mode 4, as in the exe (0x48FB51).

- `[exe]` **THE TARGETING VIEW, mode 9**, which 34 HOMING MISSILE opens
  the moment it comes into the trotters. The camera pulls back and up from
  wherever it was — a third of the distance gap and a sixth of the climb a
  frame — and arrives in 15 to 17 frames (17 from the chase, 15 from a
  thrown weapon's view) about 15000 from the pig, 14903–14904 above it and
  1645–1650 back on the old camera's side, looking down at 83–84°; it never
  swings round, and the old look above the pig fades out a third a frame.
  On arriving the cursor is put where the camera stands; from then on the
  camera keeps its height and angles and slides flat after the cursor, a
  third of the gap a frame. The pad does nothing until it has arrived, then
  moves the cursor 16 on a fresh press and 16 more each held frame up to
  512, and the point the view looks at cannot leave the world (±12288).
  That point is the camera's sight line from the cursor, bisected onto the
  ground: on arrival it is on the pig. `weapons/fire/targeting-camera.md`
  (0x4A27B0, § Where it settles), `weapons/targeting.md` (0x49620A,
  0x49EF50, 0x4A0380). Its arithmetic is the exe's to the bit: the distance
  spring's share is the float 0x3EAA7EFA pushed at 0x4A2B73 (0.333 as a
  float), and the cos/sin tables are filled off the double at 0x4BC710,
  6.2831854820251465 — 2π rounded to a float, a hair over 2π (0x44E14B).
  Code: `lib/game/targetView.ts`, spec `unit/targetView.spec.ts`. The battle opens it when 34 is taken in hand
  and the renderer stands its camera where the engine's view is
  (`lib/game/homingAim.ts`, `three/chase.ts` `target`,
  `e2e/002/homing-view.spec.ts`). While it is up the sky dims to black and the haze
  lifts ([sky.md](sky.md)).

- `[exe]` **THE BLAST VIEW, mode 2**, which 51 SUICIDE asks for once the
  blast is made. The camera does not cut, pull back or turn: it stays where
  the press view left it, close and low behind where the pig stood, looking at
  what the press view looked at, the middle of the pig (0x4A139B, 0x4A13A1).
  When the blast throws pigs it takes one of them, either side, by how far each moved
  in its last step off the ground (below), and swings
  its view onto it a sixth of the remaining turn a frame, the short way
  round, never more than 67.5° down; it does not move while the pig is
  within 7000 on the flat, past that it glides a ninth of the extra a frame
  along the bearing, and more than 3072 above or below it rises or sinks a
  ninth of the extra a frame; ground within 4000 on the camera's side that
  would block the view makes it climb round the pig a sixth of the gap a
  frame; it is never lower than 768 above the ground inside ±15000. It
  moves on when the pig followed is gone, or has slowed under 50 a frame
  more than three seconds after the follow started, to the fastest flyer,
  or freezes where it is when none is flying; a pig walking home from past
  the edge is followed before any flyer. Holding the aim-view key in the
  wait turns the view with the arrows: LEFT and RIGHT turn it 0x40 a frame,
  UP tilts it down and DOWN up 0x40 a frame between level and 67.5° down,
  the stick halved when no arrow is down; while it is held the camera
  follows nothing, and 1.5 s after the last held frame it resumes.
  `weapons/fire/follow-camera.md`: the handler 0x4A1320..0x4A19DA, the
  picker 0x4A0250, the re-pick test 0x4A0320, the probe 0x4A0030, the hand
  slots 0x49F3B0 and 0x49F430, the sights input's arm 0x49647C; the
  suicide's arm 0x47CC4D..0x47CC77. The view only turns once its turning
  latch is up, a defect built as the exe has it
  ([exe-fixes.md](exe-fixes.md) § Defects built as the exe has them). Code:
  `lib/game/blastView.ts`, `lib/game/blastCamera.ts`, the `looking` control
  set (`lib/game/controls.ts`), `three/battle/blastWatch.ts`; spec
  `unit/blastView.spec.ts`. The suicider is off the field before the blast
  ([weapons/suicide.md](weapons/suicide.md)), so it is never one of the pigs
  followed.
- `[exe]` **56 SHOCKWAVE takes the same view, with the pig that used it for
  its subject.** `weapons/fire/shockwave-camera.md`; code `stand` in
  `lib/game/blastCamera.ts`, called by `lib/game/shockwave.ts`; specs
  `unit/shockwaveCamera.spec.ts`, `e2e/002/shockwave-camera.spec.ts`.
  - **The opening.** At the end of the clip the view stays where the press view
    left it, looking at the middle of the user (0x47CD26, with no new
    subject). The turning latch is up from the pass inside `SetMode`: its two
    stale slots hold what the burst's constructor left there (0x487CA8,
    0x487CAD; [exe-fixes.md](exe-fixes.md) § Defects built as the exe has them),
    far off any angle (0x4A184B..0x4A1871). So before anybody thrown has moved
    the view takes the user (0x4A1668..0x4A1682) and keeps it. Every three
    seconds it looks for a pig still moving fast, and only then swings onto one
    (0x4A0360, 0x4A161E).
  - **The way back.** When the pig it follows has landed and slowed, three
    seconds after the last look, or has gone, and nothing else moves, the view
    turns back to the user, who stays the subject for the whole mode
    (0x4A1459), instead of freezing as after SUICIDE.
  - **The reach.** Ground that would block the view is looked for up to 7500
    from the pig followed, row 2's own distance, against SUICIDE's 4000
    (0x47CC77), and the camera climbs over it (0x4A0079).
- `[exe]` **A strike airship's bomb hands the blast view on too.** The
  bomb 58's and 59's camera rides, at its burst or the end of its sink, puts
  the camera on a marker there in mode 2 from the strike's seat, looking
  where mode 1 last turned it; its probe reaches row 2's 7500
  ([weapons/air-strike.md](weapons/air-strike.md);
  `objects/airship-camera.md`, 0x434212..0x434221, 0x435878..0x435886).
  `lib/game/blastCamera.ts` (`marker`), `unit/strikeCamera.spec.ts`.
- `[exe]` **The end of a turn with empty hands asks for it on the acting
  pig**, from where the camera stands, with no cut (`Game::EndTurn`,
  0x49445E): the view stays put and turns onto the pig, whatever view was up,
  and the player's keys turn it through the wait. With a weapon in hand the
  turn's end puts it away, and mode 4 comes straight after (0x494466,
  0x493D38): the view cuts to behind the pig on the blade row, or for a skill with a
  targeting view goes back there with a glide, and stays behind it whatever a
  blast left where. Either way a sight is left at
  once, the aim key held or not. The latch's two stale slots hold what ran
  before left there, the machine's own; this one starts them empty.
  - **Whoever ends it**: the clock (0x49015A), a blow on the pig being played
    (0x467C6B), a hurt the training ground lets it live through (0x467C9D), its death
    in the water (0x467D4F), for want of a shore (0x47320F), crushed in a wall
    (0x46D7BB) or past the map's edge (0x46D039). One blown apart ends its turn
    twice (0x467C6B, 0x467CC5): with a weapon in hand the view cuts behind it and
    the follow camera goes on from there.
  - **Only from the pig.** With the camera on its own shell or missile, on what that
    left, on a strike, a charge, a crate or another pig, the follow camera is not asked
    for (0x494434..0x494459). The put-away still runs (0x494466), but by then the shot has
    emptied the hand, so a hit there moves nothing. Nor does a death, unless the follow
    camera is up already: then one of kind 1, 2 or 3 takes the view to the dying pig
    (0x468AAE..0x468ADE). `[gap]`, below, senyaak/pigs-of-worldwar#1503.
  - **A shot under way is not put away**: from a shot's press to its own put-away the
    cut is not asked for (0x493D18, 0x4944F0), so a pig hit in the fuse has the
    follow camera. A gauge still filling has no shot yet, and cuts. So does the next
    mine, which the turn's first leaves in the hand; but not when that first one was
    pressed with four seconds or less left, whose press is up until the next is laid
    (0x493B57).
  - `[gap]` A pig with less than a point left whose body touches a buried mine ends its
    turn too (0x476F32); that death is not built (senyaak/pigs-of-worldwar#951).

  `turns/run-out-camera.md`, `turns/crate-turn-camera.md`,
  `damage/hit-cancels-attack.md` § The turn,
  `weapons/fire/weapon-in-hand-stamp.md`. Code: `lib/game/battle/endTurnCamera.ts`,
  `lib/game/blastCamera.ts` (`follow`, `setLens`); specs
  `unit/runOutCamera.spec.ts`, `unit/endTurnCamera.spec.ts`. `[gap]` A pig the
  poison takes at the top of its turn ends that turn the same way (0x467D4F), and the
  remake leaves the camera behind it (senyaak/pigs-of-worldwar#1942).
- `[exe]` **A crate switched on in the wait is not watched from it.** The crate
  turn asks for the chase on the crate, and mode 2 refuses a subject that is not
  a pig. Its own being nothing (a SUICIDE, a strike bomb, an ordinary shot),
  mode 0 finds none and writes nothing, so the view stays where it stood, the
  aim-view key turning it no more, until the turn hands the camera on. Its own
  being a pig (SHOCKWAVE's user, the pig whose turn ended, the last mad pig,
  the pig a round hit), the ordinary chase goes behind that pig
  ([objectives.md](objectives.md); `turns/crate-turn-camera.md`, 0x49EC2B..0x49EC3F,
  0x4A0EEB..0x4A0EF0). `lib/game/blastCamera.ts` (`freeze`, `subject`),
  `unit/crateTurn.spec.ts`, `unit/hitCamera.spec.ts`.
- `[exe]` **The end of a shot the camera rode raises it**, on a marker the view
  drops at once: on nobody, from where the camera stands. Which shots, which
  piece of a cluster, a round that ends on land, a planted mine and a sunk
  projectile are in [shot-camera.md](weapons/shot-camera.md).
- `[exe]` **So does the end of a MADNESS canister**, on the last pig it caught,
  from the place and angles the ride round it had. When it comes, when it starts
  to turn, and what it does with nobody caught, is in
  [gas.md](weapons/gas.md) § 25 MADNESS (`weapons/madness-camera.md`, 0x432D22,
  0x437D82). `lib/game/blastCamera.ts` (`maddened`),
  `unit/madnessCamera.spec.ts`.
- `[exe]` **A pig is weighed by its last step off the ground**, and keeps it while it
  stands, walks or rides (0x4169D4; `movement/last-move.md`). So in the frame a blast
  throws them the view takes, of the pigs it wakes, the one whose own last landing ended
  with the longest move, if that was 1 or more, and not the one thrown hardest; with no
  such pig, the one that flies furthest in the first step. A pig already in the air is
  weighed by the step it has just made. One never off the ground since the battle began
  has no move (`[gap]`, the same note, § A pig never awake).
  `lib/game/lastMoves.ts`, `unit/jetpackCamera.spec.ts`.
- `[exe]` **A jetpack bursting with its pilot on it has the end of the turn's camera**
  (0x434F81): the follow camera on the pilot, from where the ride's stands, with no cut
  behind him, 50's press being still under way (0x493D20). No camera goes to the burst:
  the arm that would put it on a marker never runs (0x434E73..0x434EF2). He is kept for
  three seconds at the least and until he has slowed under 50 a step, however fast another
  pig flies, and only his death ends that sooner; then a pig walking home has it, else
  the one moving fastest, and the pilot again with none (0x4A0320..0x4A0368,
  0x4A1668..0x4A1682). He is passed over at the burst for a pig walking home, for one
  in motion whose last move is longer than his old one, and, when his own was under 1, for
  the thrown pig with the largest old one. **A pack he has let go of** moves no camera as it
  bursts (0x434EFF). `weapons/jetpack-landing-camera.md`. Code:
  `lib/game/battle/endTurnCamera.ts`, `lib/game/battle/listeners.ts` (`spotUnseen`);
  spec `unit/jetpackCamera.spec.ts`.
- **Known gaps of the blast view.** A pig that dies with no dying clip of its own
  while the view is up — drowned with no shore in reach, crushed, torn apart,
  over the map's edge — and one that ends its clip in the water becomes the
  view's subject and the pig followed (kinds 1, 2 and 3 of the death
  dispatcher, 0x468ABF..0x468ADE; `weapons/fire/shockwave-camera.md` § A pig
  that dies while the view is up), so the view rests on where it died; not
  built, after any blast and for the pig being played too: the view freezes after
  SUICIDE and goes back to the user after SHOCKWAVE (senyaak/pigs-of-worldwar#1503). A pig that
  SUICIDE's or a strike's view follows is looked at in its model's origin, the
  hip, where the exe looks at the middle of its box, 160 over its feet
  (`PRESS_LOOK_RISE`, senyaak/pigs-of-worldwar#1505).

- `[exe]` **A FLIGHT MAY LEAVE THE TOP OF THE FRAME.** Mode 0x0D looks at an
  aim point of its own, never at the flight: each frame it moves a third of
  the way to the flight on the flat and a sixth of the way toward a height a
  third of the way up from the ground under the flight, and nothing bounds it
  vertically, so a rocket or a steep lob climbs out of the top of the frame
  while the camera pans up after it (`weapons/fire/shot-camera-modes.md`
  § …and the AIM POINT, 0x4a3b69..0x4a3c17, 0x4a3ed1; the mode's only
  vertical limits are the camera's own: the elevation spring's, and 768 over
  the ground, § Mode 0x0D). Code: `lib/game/rideCamera.ts` (`LOOK_FLAT`, `LOOK_RISE`,
  `LOOK_LIFT`); specs `unit/flightAim.spec.ts`, `e2e/002/bazooka-aim.spec.ts`,
  `e2e/002/grenade-aim.spec.ts`.
- `[exe]` **THE RIDE LINES UP WITH THE THROWING PIG AND WIDENS AS THE SHOT
  LEAVES IT.** Mode 0x0D goes about the aim point, never about the flight. The
  camera swings round until it looks the way the acting pig faces, whatever way
  the flight is going by then, and from there it wants a place on a circle about
  the point: two thirds of the acting pig's distance from the point, no less
  than its own distance from it as it lined up and no more than 10000. Both
  distances are in space, height included; the radius is laid out flat
  (`weapons/fire/shot-camera-modes.md` § Mode 0x0D, 0x4a3c40,
  0x4a3ccb..0x4a3e09). It closes on that place a third of the gap a frame on the
  flat and a fifth in height, and not at all within 20
  (`frontend/pause-camera.md` § What every mode gets, 0x4a0c54..0x4a0d6c). A
  piece a shell bursts into is ridden by the same pig. Code:
  `lib/game/rideCamera.ts`, handed the pig by `three/battle/shotWatch.ts`; specs
  `unit/rideCircle.spec.ts`, `e2e/002/ride-circle.spec.ts`.
- `[exe]` **THE RIDE GOES ROUND TO THE CAMERA'S LEFT, AND THE POINT IS UNDER THE
  MIDDLE OF THE PICTURE** (`weapons/fire/shot-camera-modes.md` § Mode 0x0D):
  - The circle starts straight behind the way the pig faced as the ride began and
    goes round ten of 4096 a frame, to 0x300, 67.5°: the camera slides to its left
    and looks round to its right (0x49fa72..0x49fa82, 0x4a3d88..0x4a3dea;
    `library/handedness.md`). Its place is held within 12288 of the map's middle in
    x and in z (0x4a3e21..0x4a3e5e).
  - The view looks 17.6° down, and that has the 0x46 it rests above the point in it
    (0x49f912, 0x4a0e14..0x4a0e35), so on open ground the camera comes to stand
    about 23.7° over the point, from above and from below alike: 0x4a0900 bounds
    the pitch WANTED, and the camera's own is taken all the way to it. While the
    circle widens it lags a few degrees lower.
  - Ground that rises between the point and the camera makes the pitch wanted
    steeper, to 67.5° at the most, and the camera climbs over it (0x4a0030).
  - The point starts where the view before it looked: the pig, with a weapon in
    hand. Neither the mode's entry (0x49f912) nor the handing over of a projectile
    (0x49ecb4..0x49ece1) writes it.
  - A piece a shell bursts into, ridden on, starts the ride over: the line-up
    behind the way the pig faces now, and the whole turn again (0x432bda, 0x49f753,
    0x49f798). The point sweeps across to the piece.

  It is stepped in the exe's frames whatever the screen draws at. Code:
  `lib/game/rideCamera.ts`; spec `unit/rideView.spec.ts`.
- `[exe]` **MODE 1 NEVER MOVES, WHATEVER COMES AT IT.** It writes no position
  and the camera code has no collision query, so a subject flying at the lens
  turns the camera and moves it not at all
  (`weapons/fire/shot-camera-modes.md` § MODE 1 DOES NOT MOVE THE CAMERA,
  0x4a11e0). No camera of the remake rises off a subject that comes close:
  the remake's own 640 lift in modes 1, 0x0D and the crate's chase is gone
  (#720). Code: `watch`, `pursue`, `ride` in `three/chase.ts`; specs
  `unit/shotCameraStill.spec.ts`, `unit/rideCircle.spec.ts`. Only a blast's shake
  moves it, the next entry.
- `[exe]` **A BLAST'S SHAKE THROWS THE CAMERA ITSELF, and the view goes on from
  there.** Once a battle step, after the view has placed and turned the camera, each
  axis of its place gets a whole random amount below the strength, either way; the
  strength, 100 beside the blast, less with the square of the distance and never under 2
  at any distance (0x43ADF1..0x43AE06), loses two
  a step (0x49FEAA, 0x49FF28..0x4A0018; `weapons/fire/shake-and-tremor.md`). A new
  blast's strength is written over what is left of the last one's, so a weaker one
  farther off cuts a strong shake down (0x4A0529..0x4A0534). Nothing
  takes a throw off again, so what is left of it is the view's
  (`weapons/fire/shake-by-view.md`, handler by handler):
  - **it glides back** in the views that follow: the weapon in hand, the throw view,
    hand to hand, the jetpack, the crate, the press view, the ride round a shot, the
    barrel cam, and the backing off from a dying pig. The jetpack's and the crate's do
    so because they are asked for without a cut: neither ends one, so after it they are
    back the step after;
  - **it stays where it was thrown** in the views that stand: a round or an airship
    looked after, the blast view (which turns to its pig from there), the press view
    after a pause's cut, and any view left with nothing to look at;
  - **it is back the step after** where the place is written anew: a living pig
    looked at, the pig a SPECIAL OPS airship let go, whose view is asked for with a cut
    (0x49B1C5, 0x4A0C1F..0x4A0C4F), and the scope over the ground, whose height comes a third of the way
    back a step. The targeting view comes back a third a step over the ground and
    keeps the height. `[gap]` That is the view once settled (0x4A2D79..0x4A2E1A). On its
    way up the exe's goes on from the shaken place on every axis and puts the cursor
    where the camera stands on arrival (0x4A2AF4..0x4A2D74, 0x4A2C04..0x4A2C16), so a
    blast then moves the point first aimed at; here the way up and the cursor are as
    without a blast. senyaak/pigs-of-worldwar#1947.
    `[gap]` As a battle opens, the exe's view glides back to a pig watched under its
    canopy, in height too (mode 3 asked for without a cut, 0x4A1C99..0x4A1E29), and with
    no pig to look at it stays where it was thrown (0x4A19EE); here both come back a
    third a step over the ground and keep the height until the first turn. Only a blast
    while the pigs are still coming down, such as a mine one lands on, shows it.
    senyaak/pigs-of-worldwar#1206.

  The camera is turned before it is thrown, so the picture slides with it.
  Between two steps the picture is drawn partway along the throw, at any screen rate.
  The blast view's place and an airship's seat are the engine's, and the rig tells it
  how far it was thrown (`jolt` in `lib/game/battle.ts`); no rule reads either place.
  **The rolls are the screen's own, off no stream of the battle's.** The exe rolls
  them off the one it has (0x4AE3E0); here a battle plays the same with no window and
  at any rate. **In a network battle nothing shakes** (0x4A0520..0x4A0527). Code:
  `lib/game/cameraShake.ts`, `three/chase.ts`, `three/battle/soundWorld.ts`. It is a blast's
  sound that asks for it ([battle-sound.md](battle-sound.md) § A bang shakes the
  camera). Specs
  `unit/cameraShake.spec.ts`, `unit/shakeByView.spec.ts`, `unit/networkShake.spec.ts`.
- `[exe]` **A BLADE'S HIT TAKES IT, on the pig struck**, dead or alive, from where
  the camera stands; with mode 2 up already it leaves it be
  (`damage/blade-on-corpse.md`, 0x4760A2..0x4760BB). The five blades and the
  prod's strike are one routine, so all take it. `lib/game/strikes.ts` calls
  `follow` of `lib/game/blastCamera.ts`; spec `unit/deadKnockedUp.spec.ts`, R1.
  `[gap]` What the turning latch's two slots hold at this asker is not read
  (`weapons/fire/follow-camera.md`; senyaak/pigs-disasm#1056); they are taken for
  empty, as after the clock running out.
- `[exe]` **A BODY A BLOW THROWS DOES NOT TAKE THE CAMERA by being thrown.**
  The one camera that takes a thrown pig is mode 2, whose picker makes the
  pig moving fastest its second subject (`objects/airship-camera.md` § Mode 2
  with a marker for its subject, 0x4A0250), and only where something raises
  mode 2 (`turns/crate-turn-camera.md` § What camera mode 2 holds as its
  subject); a throw that raises nothing leaves the camera in its mode, on the
  acting pig. The remake's own watch on a thrown body is gone (#720). Code:
  `three/battle/subject.ts`; spec `e2e/002/fling-camera.spec.ts`.
- `[exe]` **A round that hits a pig hands it the camera**, by a cut or by
  turning mode 2 onto it, by the gun: [hit-camera.md](weapons/hit-camera.md).
