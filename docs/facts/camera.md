# The battle camera

- `[exe]` **THE PRESS VIEW, mode 0x10.** Pressing fire with a mine, TNT,
  SUPER TNT, SUICIDE, HEALING HANDS, MEDIC, PICK POCKET, HIDE or SHOCKWAVE
  (35..38, 51..56) slides the camera round to a low three-quarter view of
  the acting pig: about 1450 out on the flat and 768 above the ground —
  28° down on open ground — 113° round from the way the pig faces, looking
  straight at it. It closes a sixth of the gap a frame on the flat and a
  fifth in height and stops within 20; it climbs to see over ground rising
  between it and the pig, never steeper than 67.5° down; inside a building
  or vehicle it keeps twice the distance; it swings with the pig if the pig
  turns; the old view's look above the pig fades out a third a frame.
  `weapons/fire/press-camera.md`, the handler 0x4A3620, its branch
  0x4A3895..0x4A3A10, § Where it settles. Code: `lib/game/pressCamera.ts`,
  `three/chase.ts` `press`; specs `unit/pressCamera.spec.ts`,
  `e2e/002/press-camera.spec.ts`.
- `[exe]` **It holds through the ten-frame fuse and the skill's clip**:
  35..38 clip 77, 28 frames; 51, 53, 55, 56 clip 81, 53 frames; 52 clip 78,
  74 frames; 54 clip 79, 51 frames (§ How long it lasts). Then 51 and 56
  hand on to the blast camera, mode 2 (0x47CC67, 0x47CD26); 53 and 55 keep
  it until everything has stopped (mode 13, 0x494632) — here, until the
  sergeant's beat or the handover; 35..38, 52 and 54 go back to the
  weapon-in-hand view. The fuse is the remake's own `FIRE_FUSE` and the
  clip's frames go at the engine's frame (`fromExeFrames`, `time.md`).
  `lib/game/pressView.ts`, `unit/pressView.spec.ts`.
- `[deliberate]` **Which side of the pig it ends on** is not in the read
  (§ Still open, 0x4A3971: the handedness of the library's world). The
  remake takes the handedness its world already uses for the melee view
  (`MELEE_TURN`, `three/chase.ts`): the exe's "heading less 0x300" is the
  remake's heading plus 67.5°.
- `[deliberate]` **What the view looks at is the pig's body origin**, the
  hip (`lib/game/body.ts`); how high the exe's body origin sits was not read
  (§ Still open), and the settle numbers above assume it on the ground.
- **Known gaps**, each the note's § Still open: the turn clock running out
  can put this mode on the pig's last shot or laid charge (0x49009D; reach
  unread, senyaak/pigs-disasm#153), not built; the 0x4000 button in mode 11
  may hand the view to the map view (senyaak/pigs-disasm#154), not built;
  the snap branch (0x4A36C0..0x4A3894) no caller is seen taking, not built.
  A press the remake refuses on its own — a HEALING HANDS with nobody in the
  cone, which plays no clip here (`lib/game/healing.ts`) — raises no press
  view, though in the exe `Pig::Fire` has already asked for it
  (senyaak/pigs-of-worldwar#341).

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
  `e2e/002/camera.spec.ts`.
- `[gap]` **The barrel is not hidden while the barrel cam is up.** The exe
  clears the barrel's draw byte on entering the view and sets it again the
  frame the aim key goes up (`weapons/fire/barrel-cam.md` § The barrel is
  hidden, 0x492E5D, 0x49290C); its three other callers (0x48F597, 0x492018,
  0x493B8C) are not read. Not built.

- `[exe]` **THE WEAPON-IN-HAND VIEW, mode 4**, which a thrown weapon in
  the trotters raises (the `lob` view) and a ridden 16 GUIDED MISSILE rides
  in (`rideBlade`, `rideThrown`). It stands the row's distance from the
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
- `[gap]` **Empty hands are not mode 4, and mode 0 has no look**
  (senyaak/pigs-of-worldwar#577). With empty hands or a blade the exe holds
  mode 4 on the blade row, looking 0xAC above the pig
  (`weapons/fire/empty-hand-camera.md`, senyaak/pigs-disasm#327); the
  remake's ordinary `chase` view stands in for it and draws no look, so the
  look shows only on a thrown weapon and the ridden missile. Mode 0's own
  look, 0x46 (0x49FCF8), is not built either: every view that is not mode 4
  looks at its point with none, and leaving mode 4 eases down to none. What
  the player sees of it: in the exe a pig taking a thrown weapon is already
  in mode 4 with the look at 0xAC, so `SetMode(4, …)` returns at once
  (0x49F755) and the camera only changes row; here the `lob` view eases its
  look up from none, because the `chase` it leaves has none.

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
  0x49EF50, 0x4A0380). Code: `lib/game/targetView.ts`, spec
  `unit/targetView.spec.ts`. The battle opens it when 34 is taken in hand
  and the renderer stands its camera where the engine's view is
  (`lib/game/homingAim.ts`, `three/chase.ts` `target`,
  `e2e/002/homing-view.spec.ts`).

- `[play]` **A FLIGHT is kept inside the middle 60% of the frame.** Mode
  0x0D's aim point is the exe's (a sixth a frame toward a third of the
  flight's height) and has no vertical bound of its own, so a rocket or a
  steep lob climbs out of the top of the frame. Play ruled a fifth of the
  screen from either edge; `FRAME_KEEP` in `three/chase.ts` lifts the aim
  point that far and no further, and the ordinary grenade's 9° never
  touches it. `e2e/002/bazooka-aim.spec.ts`.
