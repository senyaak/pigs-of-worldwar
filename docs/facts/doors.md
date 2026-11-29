# Doors

Getting into and out of a building or a vehicle. The arms are in
`objects/getting-inside.md`: vehicle OUT 0x469BF6, vehicle IN 0x469F21, building
OUT 0x46A0F6, building IN 0x46A228. `lib/game/doorway.ts`,
`lib/game/battle/doors.ts`, `unit/doorway.spec.ts`.

- `[exe]` **Which one a pig may get into is the door scan**, `objects/door-scan.md`:
  the building scan 0x46C8F0 and the vehicle scan 0x46C680, one routine over two
  lists. A mount is a candidate when it is nearer than 1024 centre to centre, height
  included (0x46C90B, 0x44E850), not full (0x46CA50), and either less than 256 from
  the pig on both flat axes (0x46CA7F, 0x46CAA8) or within 45° of the way the pig
  faces (0x46CB09). The nearest candidate wins (0x46CB10). The 256 is positions on
  positions; the scan never reads a box. `lib/game/doorScan.ts`, `indoors.reachable`,
  `unit/doorScan.spec.ts`.
- `[exe]` **A building or vehicle the other side is in is refused**, however much
  room it has: 0x43F910 answers the side of the first pig in it, or nothing when it is
  empty, and the scan skips it when that is not the scanning pig's own (0x46CA6B; the
  vehicle's at 0x46C80C). An empty one, or a friend's with room, is taken.
- `[exe]` Two simplifications of the scan: the remake runs ONE scan over buildings and
  vehicles together, where the exe keeps a candidate of each class (`[pig+0x314]`,
  `[pig+0x310]`) for its two door skills, 61 and 60; and the height in the distance is
  the remake's own, the body's origin against the mount's middle, with the vertical
  scale the open `HEIGHT_SCALE` question ([space-and-scale.md](space-and-scale.md)).
  `[gap]` The vehicle scan skips a vehicle of kind 6 (0x46C742); not built. The
  skipped kind is PP1, which no shipped map places and nothing builds at runtime
  (`objects/vehicles.md` § The kinds), so no player meets the difference.
- `[exe]` **The glide runs between clip 7's events 68 and 69**, phases 1950 and
  3300 (0x4734B0; the test at 0x46E148). The same for all four arms.
- `[exe]` **Each step is a seventeenth of the way, and eighteen of them land.** The
  cursor moves 76 a frame (the library's 75 for clip 7, plus one at 0x440E6D), the
  divisor is 1350 over 76 truncated (0x46A2DA), and the window includes both ends
  (0x46E157, 0x46E166). So a pig finishes a seventeenth past what the arm aimed it
  at.
- `[exe]` **IN is one behaviour for both classes**: all three axes to the object's
  own transform (building 0x46A338, 0x46A392, 0x46A3EA; vehicle 0x46A031, 0x46A08B,
  0x46A0E3), after the crouch. A pig falling or flying skips the crouch (0x46A24A,
  0x469F43).
- `[exe]` **OUT has no crouch at all**: both arms put the clip's cursor on event 68
  (0x46A200, 0x469EFF), so the pig moves on the first frame and the clip plays only
  from there.
- `[exe]` **OUT of a building is straight up**: the horizontal steps are written as
  zero (0x46A150, 0x46A15E). `[play]` "должен прыгать в центр строения и выпрыгивать
  из центра строения наверх."
- `[exe]` **OUT of a vehicle is 1024 units off its side** (0x469C9B, 0x469C8C through
  0x44E620), held inside ±0x2FF6 when it would pass ±0x3000 (0x469CF9..0x469E31). At a
  stored yaw of zero, which is every vehicle on every shipped map (`[measured]`,
  `objects/vehicle-yaws.py`), that is along +x. At the clip's end a pig within 0x20 of
  the ground, or under it, is stood on it (0x47C94D..0x47C9C1).
- `[exe]` **How high is the same question for both**: `0x479690` at the spot being
  gone to (0x46A1CF, 0x469EC3), the ground there raised 128 at a time (64 here, the
  exe's heights being doubled) until the pig's body is clear of every object.
- `[exe]` **The pig comes out facing off the mount's own angle**, a quarter on from it
  (0x46A123, 0x469C23): the record's yaw as the pig's own angle for a building
  (0x43F3A3), and +x for a vehicle at yaw zero (0x499C76).
- `[exe]` **Going in or out is settled when the clip ends**: 60 and 61 go from the
  end of the sequence (0x46E3E9, 0x473600) to the toggles in the fire table (0x47C8A6,
  0x47CB13). That is where a pig going in stops being drawn (0x47CAB0, 0x47CB64).
- `[exe]` **Stood on a wall tile, a pig is thrown off it on the next frame**: inside the
  same test that stands him on the ground, the vehicle's toggle asks whether the spot
  is wall (0x47CA0E) and sets the wedge count to 26 (0x47CA1E), one past the 25 the
  pig update throws at (0x46D8A9). So he gets at once the hop off a wall that a pig
  walking in gets after 25 frames ([walls-and-slopes.md](walls-and-slopes.md)). A pig
  left higher than 0x20 over the ground is not asked, and a building's toggle has no
  such test.
  `wedgeOnLeaving` in `lib/game/doorway.ts`.
- `[gap]` Not built: the angle a pig sits at inside (0x47CB98, 0x47CAE4). A vehicle
  stored at any other yaw is turned by the yaw negated (0x499C76), where `boxOf` turns
  every record by the yaw itself; no shipped map has one.
- `[exe]` Four simplifications of what is known: the steps are not truncated to whole
  units, a pig coming out starts from the mount's exact middle rather than the
  seventeenth past it the glide in left it at, the glide moves the pig's soles
  where the exe moves its body's origin, and the wall-tile exit's "something changed"
  flag (0x47CA17, the one every wedged frame raises, 0x46FE83) is not raised: the
  remake's waits do not count a wedged frame, and see the hop from the frame after.
