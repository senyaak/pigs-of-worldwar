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
- `[exe]` **It leaves** from the rocket's muzzle, row 1 of 0x4D0EE0 off the
  hand (`weapons/missiles.md`, 0x47CF68 → 0x47A076), along the aim — never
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
  seconds at the exe's frame: seventy-five points at the core over 2048,
  force 5200, effect 0x48 (0x433133). The touch itself gives nothing: a pig
  turns kind 34 away (0x478735..0x478756), and the rest take only the blast;
  a crate still under its canopy drops (0x4665B1..0x46664E). Its firer is
  out of the world for the ten-frame launch hold (0x47AB14, 0x47AB1E) and a
  pig like any other after it. Into water it goes out without a burst
  (0x437CC2). The engine meets the bodies as the homing missile does
  (`lib/game/bodyTouch.ts`, `bodyMet`).
- `[gap]` **A blast or another projectile does not set it off yet**: whether
  a blast's sweep reaches a flying projectile is not read
  (senyaak/pigs-disasm#126 asks it of the jetpack).
- `[exe]` **A second FIRE press blows it up where it is**, from its first
  frame: row 34 carries the hand-detonate flag and its flight state is never
  one the routine turns away (0x494839, 0x435BB3..0x435BCD).
- `[exe]` **The camera rides it** in mode 4 (0x47ABF3): drawn with the
  remake's mode-4 rig, the `lob` view, behind the missile along its heading.
  The launch is `L_ROC` at volume 100, pitch 110 (0x47AB08).
- `[gap]` **Which of mode 4's two stamps it rides with** — 3500 and the look
  1536 past it, or 1500 and the look on it — is whatever the last
  take-in-hand of a thrown weapon or a blade left in the row (0x49F6F0);
  16's own take-in-hand stamps nothing. The remake draws the thrown one
  ([#382](https://github.com/senyaak/pigs-of-worldwar/issues/382)).
- `[exe]` **What is drawn** is `WE_ROCKT`, the model both its row and the
  15 ROCKET's name (`weapons/missiles.md`, the rows table;
  `objects/name-table.md`, row 422 of 0x4D9680), out of the map's archive
  (`three/rocketArt.ts`, [projectile-models.md](projectile-models.md)).
- `[exe]` **It flies nose first, and turns as it is steered.** Its row's
  +0x26 is 1, so every frame it moves, its body — and the model the draw
  places by it — is turned to that frame's movement
  (`weapons/fire/projectile-pose.md`, 0x4361F2..0x436297; the draw
  0x45E1FA..0x45E246). `lib/game/flightFacing.ts`, `three/noseAlong.ts`.
- `[gap]` **Its path trails the steering by a frame.** The exe's frame turns
  the angles first (the pad, 0x494888..0x4948E9), then moves the missile by
  the velocity the last frame set, and sets the new one last (0x4A8930,
  0x436A87; `weapons/fire/projectile-pose.md` § The order within a frame), so
  while a walk key is held its path, and the nose that follows it, is one
  frame's turn (5.6°) behind the steering. The remake's flight moves it along
  the angles it has just turned to (`lib/game/guided.ts`, `step`)
  ([#409](https://github.com/senyaak/pigs-of-worldwar/issues/409)).
- `[exe]` **Its burst is row 16**, not the grenade's fireball: effect 0x48
  (0x433133) reads parameter row 16, a fan of seven rust smoke jets on the
  first frame, six puffs on the third and six dark particles on the ninth
  (`effects/rows.md`, § Row 16; [../effects.md](../effects.md)).
  `GUIDED_EFFECT` in `lib/game/effects.ts`, `unit/missileBursts.spec.ts`.
- `[gap]` The pad's analog halves (0x4948FB..0x494938) are not built: the
  remake's controls have no analog stick
  ([#385](https://github.com/senyaak/pigs-of-worldwar/issues/385)).
