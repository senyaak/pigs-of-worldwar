# What a mine does once it is set off

Set off, a buried mine becomes a projectile at its tile's middle, on row 40, or
row 41 for an anti-personnel one (`weapons/tripped-mine.md`). What it does from
there hangs on who did it. `lib/game/trippedMine.ts`; `unit/trippedMine.spec.ts`.

- `[exe]` **A ROUND'S MINE BLOWS AT ONCE, ON THE GROUND.** The handler that sets
  it off hands it to the same call a FIRE press on a grenade makes (0x437BE4 →
  0x435B90), which ends it in the update it is born in. It is never drawn, wears
  no countdown, and never meets the ground: so it is not lifted off it, and a wet
  tile does not stop it. A bullet, a grenade and a rocket alike.
- `[exe]` **A PIG'S MINE LIES THERE FIRST.** Nobody makes that call for one a pig
  trod on or came down on. It is seated at the tile's middle with its box on the
  ground, its centre 32 over it (0x437FC0..0x438048), for its row's fuse of 12
  frames and `rand() & 7` more, and two updates after that: it blows 13 to 21
  frames after the click, 0.52 to 0.84 of a second, 32 over the ground
  (0x436A62..0x436A6E, 0x43614C). It wears a "1" all the while
  ([projectile-mark.md](projectile-mark.md)). The fuse is rolled for a round's
  mine too, and for nothing.
- `[exe]` **WHERE THE TILE'S MIDDLE IS WATER, A PIG'S MINE SINKS.** Its first
  contact with the ground goes through the water's test before the seat, at the
  mine's own place, the exact middle, wherever on the tile the pig was
  (0x437C74, 0x437CCE). It hisses, throws the splash, and goes straight down for
  25 frames with no blast (`weapons/fire/water-douse.md`), the "1" still over it
  and no shadow under it; the turn waits until it is gone. `[measured]` On 37 of
  the shipped maps' 190 mined water tiles, ISLAND's 28 and RIDGE's 9
  (`weapons/wet-mine-tiles.py`); `e2e/002/wet-mine.spec.ts` counts the same ones
  through the game's own readers.
- `[exe]` **A MINE THE SIDE ON TURN SEES IS ON DRY GROUND.** The water test reads
  the picture the tile wears now, and the detectors' yellow-and-black one has no
  water in it (`weapons/wet-mine-tiles.md`, dll 0x10002922..0x100029CA). So such
  a mine goes off where the same one unseen would sink, unless its ground is put
  back first: a detector stepping onto it off dry land does that itself, by
  leaving its old tile. `Mines.wet` in `lib/game/mines.ts`. The rest of the game
  still asks the tile's own picture.
- `[exe]` **AN ANTI-PERSONNEL MINE THROWS FOUR OF THE MORTAR'S SHELLS.** As it
  bursts, buried or laid and refused, it lets go three at 83.5° up, a third of a
  turn apart and each born 40 over the last, and a fourth straight up over them
  (0x433DB1..0x4340A0), at half a charge and nobody's. They go round from the
  mine's own yaw (0x433E45): 0 for a buried one, the way its layer faced as it
  went down for a laid one (0x47B31B). The plain mine throws none (0x433CD0).
- `[exe]` **A laid mine refused its tile runs the same clock** on its own row's
  25 frames ([mines.md](mines.md) is what sets a buried one off).
- `[gap]` **A blast does not move one.** In the exe a mine lying there is woken
  and thrown by another blast's sweep (0x40A2FA, 0x40A309), and goes off on time
  wherever it is by then. Here it stays where it lies.
- `[gap]` **A mine a tank or a truck drives onto** has a life of its own, and is
  not built: #741.
