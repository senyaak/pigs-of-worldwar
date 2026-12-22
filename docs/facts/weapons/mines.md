# What a projectile, or a thrown pig, does to a mine in the ground

- `[exe]` **ANY PROJECTILE THAT MEETS THE GROUND ON A MINE TILE SETS IT OFF.**
  A bullet, a dart, a rocket and a grenade alike: each landscape contact runs
  one handler, `Projectile::OnHitLandscape` (`weapons/mines.md`, 0x4377d0), and
  its mine arm (0x437a50) asks nothing of the kind. What a foot sets off goes
  off: the click, the blast at the tile's centre, the bit cleared for good — but
  at once, where a pig's waits ([tripped-mine.md](tripped-mine.md)).
  `lib/game/bullets.ts` and `lib/game/lobs.ts` both call `mines.tread`, on
  contact and not at rest, so a grenade that bounces once on the tile has done it.
- `[exe]` **A ROUND PASSING OVER THE TILE DOES NOTHING.** The trigger is the
  contact, and the air above a tile is not a contact (0x4a8b41).
- `[exe]` **UNDER WATER TOO, FOR A ROUND.** The mine arm comes before the water
  arms (0x437bfb), so the grenade that then sinks or skips has already set it
  off (`weapons/fire/water-one-handler-no-depth.md`), and its blast comes in the
  same update. One a PIG sets off there may sink instead
  ([tripped-mine.md](tripped-mine.md)). `[measured]` 197 of the
  6073 mine tiles on the 61 shipped maps carry the water bit as well, on BAY,
  BRIDGE, ISLAND, LAKE and RIDGE, by a throwaway count over the PMGs.
- `[exe]` **ROW +0x26 HAS NOTHING TO DO WITH IT.** It was read for a while as the
  gate that let bullets trip a mine and stopped grenades. Its one reader
  (0x436201) only turns the body along its flight, which is why it is 1 on what
  flies nose first and 0 on what tumbles (`weapons/mines.md`). The remake reads
  it only to turn a lob's model and its collider
  (`lib/game/projectilePose.ts`, `TURNS_TO_FLIGHT`; lib/game/bodyTouch.ts).

## A pig on its feet

- `[exe]` **EVERY STEP BUT THE THREE THE WATER TAKES.** A pig standing on a mine
  tile sets it off (0x46BFD9), unless that very step came down into water
  (0x46BC87), went from dry ground into it (0x46BD18) or came out of it onto dry
  ground (0x46BD16, 0x46BE8C): those end in the splash's business, and the next
  step sets the mine off, a pig standing still in the water included
  (`weapons/wet-mine-tiles.md`). "Water" is what the tile shows, so the ground
  of a mine the side on turn sees is dry to its feet. `lib/game/mineTread.ts`;
  `unit/mineTread.spec.ts`.

## A thrown pig

- `[exe]` **A FLYING PIG SETS OFF THE MINE OF EACH TILE IT TOUCHES, ON THE
  TOUCH.** Every touch of a pig's body on the landscape runs the pig's ground
  contact (`movement/walk-contacts.md` § The ground, 0x476D30), and it reads the
  mine bit of the tile under the body (0x476DF2) before the landing or the bounce
  it hands the touch on to (0x4770D0). A pig thrown across a minefield sets off
  the tile of its first touch and of every bounce after, wherever it comes to
  rest; a tile it only flies over does nothing. `lib/game/mineContact.ts`, called
  for each flight's contact in `lib/game/tumble.ts` and for the acting pig's in
  `lib/game/battle.ts`.
- `[exe]` **WET OR DRY, BUT NOT ON A ROOF.** The contact asks no `IsInWater`
  before the mine (0x476D30..0x477030; `weapons/wet-mine-tiles.md`), so a pig
  coming down in the water of a mine tile sets it off on the touch, and the
  mine then goes off or sinks like any pig's
  ([tripped-mine.md](tripped-mine.md)). A pig coming down on an
  object's top is that object's contact, `Pig::OnHit` 0x477390 through the pump's
  0x4A8B4C (`movement/pig-onhit.md`), and no instruction of 0x477390..0x47855F
  reads the tile's byte (+0x13B0E), so the mine under the object stays.
- `[measured]` **WHAT TRIPPED LIBERATE'S MINE (#195).** A throwaway headless run of
  the debug fling (a grenade's knock, 45° along +z) on LIBERATE at the commit it
  was seen on, ccbf452e: GINGER, thrown from 4672, 1280, first touched tile 41,35,
  a mine, about 0.8 s after the throw, bounced once, and rested on the same tile.
  The remake then set the mine off by the TREAD (`lib/game/battle/driving.ts`),
  about 0.6 s later, once the throw's get-up had run down. The exe sets it off on
  the touch. Since then GINGER starts at 4096, 1024, and the same throw no longer
  carries him onto a mine.
- `[gap]` **THE GROUND CONTACT'S OTHER ARM IS NOT BUILT.** A pig with less than a
  whole point left that touches a mine tile is blown apart on the spot, with no
  mine projectile, away from the training ground (0x476EE7;
  `damage/kill-handler.md`). The remake sets the mine off for it as for anybody.
