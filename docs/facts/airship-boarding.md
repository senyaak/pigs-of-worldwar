# Boarding an airship

A pig can get into the airship a strike sends, from high enough, and never into
the one the battle sends by itself. The reading is `objects/airship-boarding.md`
(the disasm repo). `lib/game/flyingMounts.ts`, `lib/game/indoors.ts`,
`lib/game/battle/doorClip.ts`; spec `unit/airshipBoarding.spec.ts`.

- `[exe]` **The door scan offers an airship as it offers a TANK.** The vehicle
  scan skips kind 6 alone (0x46C742) and an AIRSHIP1 is kind 5: under 1024 from
  body to body through all three axes (0x46C69B, 0x46C7D7), room for one, and
  the pig within 256 on both flat axes or facing it within 45°
  (0x46C81C..0x46C8AB). The nearest mount wins, airship or tank.
- `[exe]` **The press works on the airship the last scan named, wherever it has
  flown.** The IN arm tests neither distance nor side (0x469F21), and a pig scans
  again only when it walks, turns or is moved. `doorScan` and `reachable` in
  `lib/game/indoors.ts`.
- `[exe]` **When a pig can press it**: in its own turn with the hand free. The
  strike holds the turn while its airship flies in and hovers (0x49CBF3,
  0x49D2C0), and the airship is still over the map for some seconds after, so it
  is the next turn's pig that meets it, or one that let go of a jetpack
  ([weapons/jetpack.md](weapons/jetpack.md)). The airship flies 0x800 over the
  map's highest ground (0x4704A8), so only a pig on a tall tree or a set piece
  gets within 1024 on foot, on eight of the maps
  (`[measured]` `objects/airship-door-reach.py`), and one on a jetpack anywhere.
- `[exe]` **It climbs to where the airship was at the press**
  (0x469FDE..0x46A0E3) and is not taken on: the seat is written from the ground
  drive alone (0x49DF50), which a flying airship never comes to (0x49AA10). It
  hangs there undrawn and out of the physics (0x47CAA7..0x47CABC): no blast or
  round reaches it. An exe defect ([exe-fixes.md](exe-fixes.md)).
- `[exe]` **Nothing under it touches it, and the view stays up with it.** Its body
  is out of the physics from the press (0x46A0ED), its wedge count is put to
  nothing while it climbs (0x46FE18 → 0x470149) and not run while it hangs
  (0x46D755..0x46D758), so rock below throws it nowhere; the camera reads that
  body (0x4A2311..0x4A236B). `offItsFeet` and `hangOn` in `lib/game/doorway.ts`:
  the state the camera follows takes no step of the walk.
- `[exe]` **While it hangs it is a pig in a vehicle that does nothing**: the walk
  and turn keys move neither it nor the airship (0x49A81E..0x49A826), and the
  airship has no magazine, so its menu offers no round (0x499AF9..0x499C27). Its
  turn can pass, and it hangs on through the others'.
- `[exe]` **It drops when the airship leaves.** Past ±31230 the airship is
  finished, and its finish puts the pig out from where it hangs (0x49A1CE,
  0x46A5B0): 64..127 toward the middle of the map and 64..127 up, drawn again,
  and falling. A pig still climbing is put out the same way, its climb cut, and
  so is a dead one still listed: it gets up ([buildings.md](buildings.md) § A
  building breaks).
  Every pig's scan that named the airship is cleared (0x49A1A0..0x49A1A8).
  `finished` in `lib/game/airships.ts`, `remove` in `lib/game/indoors.ts`.
- `[exe]` **The door pressed again takes it out over the place it hangs**, at the
  height the airship has by then (0x469C7B), and 1024 off along the hull's side
  as out of any vehicle ([doors.md](doors.md)). The scan it made below still
  names the airship, so the door works on it once more.
- `[exe]` **The battle's own airship is never boarded, by its height alone**:
  it flies 0x1200 over the highest ground (0x4706C5..0x4706CF), and the scan
  offers it like the other. No pig on foot comes within 1024 of it, and a
  jetpack meets its box first ([ambient-airship.md](ambient-airship.md)).
