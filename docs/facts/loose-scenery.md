# A piece of scenery knocked loose

A breakable piece of scenery stands asleep, a record that never moves, until
something WAKES it. From then on it is a moving body. The build is
`lib/game/wokenPieces.ts` (what wakes it, what wears it out),
`lib/game/propBody.ts` (how it moves) and `lib/game/propBox.ts` (its box). What
a blow does to a piece that stands is [scenery-damage.md](scenery-damage.md).

- `[gap]` **Nothing in a battle wakes one yet.** What does, and the pieces it
  wakes beside it, and what a tenth body awake does, is #590; the count of
  bodies awake is [awake-bodies.md](awake-bodies.md). A spec wakes
  one itself, `pow.debug.wakePiece` in the app.
- `[exe]` **The wake** puts the body on the awake list and takes the piece's
  heal-back from it (0x4A9720, 0x4A97EC; `objects/breakable-wake.md`). It
  gives no motion: whoever calls it does. It is refused by a piece the map
  marks fixed (0x4A97AE..0x4A97BB) and changes nothing on one already awake
  (0x4A9741..0x4A9767).

## How it moves

- `[exe]` **It falls as a hull does**: each 40 ms frame it loses a 128th of its
  speed, moves, and takes gravity's 10 (0x410DE0; `lib/game/freeBody.ts`).
- `[exe]` **It turns by its spin**, about the world's axes: 5% of the spin is
  lost, then it turns by `2·atan(|ω|/2)` (0x4147D0; `objects/woken-matrix.md`).
  A tilted piece starts from its tilt, and a machine that turns where it stands
  from the turn it had ([turning-scenery.md](turning-scenery.md)).
- `[exe]` **It meets a thing at rest as a wall of its own material.** Its mass
  is 30 and its pair friction 0.6, restitution 0.4 (0x48D2BF,
  0x48D47F..0x48D49C); at rest another piece, a crate or a prop answers with
  that same pair, a building with its own, the ground with its tile's
  (0x40F1B2..0x40F20F, 0x415590; `movement/prop-contact.md`). The thing at rest
  does not move.
- `[exe]` **A knock barely spins it.** Its travel takes the whole impulse, its
  spin 0.195 of it at the first contact and 0.005 less at each one after, down
  to 0.015 from the 37th (0x41067F..0x4106A0; `movement/prop-impulse.md`).
- `[exe]` **One fast enough to pass through a thing in a frame is stopped at
  it**: the frame's path of its centre is tested when it is longer than its
  smallest half-extent (0x406E9A, 0x4071A5..0x407242; `movement/sweep.md`).
- `[gap]` **A body that is itself moving is passed through**: another loose
  piece and a falling crate (#1345), a projectile (#929), and a pig and a
  vehicle standing or not (slot 8, 0x40FA10, senyaak/pigs-disasm#653). The
  pig's side of it, his own step, meets the piece as a wall.

## How long it lasts

`objects/woken-life.md` in the disasm repo.

- `[exe]` **The rest rule never puts it to sleep.** The rest rule passes over a
  body whose bit 0x20 is clear (0x415477..0x415480), and the piece clears its
  own on its first awake frame (0x48E772..0x48E77E). It lies where it fell,
  still awake.
- `[exe]` **But the ground puts a dead pig's boots back to sleep**: at their
  first touch of it they are stilled and taken off the awake list
  (0x48EA42..0x48EA54), and they stay where they landed without wearing out.
  `[gap]` The boots are not woken here (`wake` answers null for them): #1344.
- `[exe]` **Every contact costs an eighth of a point** (0x48E96A..0x48E97C,
  0x48EF12..0x48EF1E), silently, and **past 100 frames awake the next one takes
  all it has** (0x48EA59..0x48EA6D, 0x48EF20..0x48EF32): about four seconds,
  and later for one still in the air. Only a target, a target's stand or the
  dummy, kinds 0x43..0x4B, prints a number then (0x48D9C2..0x48D9D4); a wall,
  floor, roof or stair prints none.
- `[exe]` **A weak piece breaks before that.** A contact that leaves 0x7F or
  less breaks it (0x48DB23): a target, a stand or the dummy, of 1 point, at its
  first contact unless its record gives it more; DUGOUT, DUGOUT_S, PROP and
  WE_CHUT2, of 10, at the 73rd (`objects/name-table.md`).
- `[exe]` **A tilted piece goes at its first touch of the ground**
  (0x48E956..0x48E966).
- `[exe]` **The kinds that do not move go on the first frame** after the wake:
  bushes, trees, a machine's parts, the outhouse (0x48E748..0x48E752).
- `[exe]` **Past the map's edge, ±15871, it is put back** where the last frame
  had it, across the ground, **and goes** (0x48E877..0x48E8A7).
- It goes as a broken piece does: the same puff, the same script signal. No
  weapon did it, so no wait after a weapon's use begins (`worn` on the bus's
  `broke`).
- `[exe]` **Every wait for the world to be still waits for it**, the awake list
  being what they ask (0x415420; `settling` in `lib/game/battle/waits.ts`).
- `[gap]` The thud a touch makes is #813.

## Where it is

- Its box in the collision world goes with it: pigs walk into it and stand on it
  where it is, and a blast, a round and the computer's search meet it there
  (`obstacles.moveTo`; the field sent to the brain's process carries it).
- The collision world's boxes stand upright and lean, so the box is filed on the
  side that is nearest up; its corners are the body's own
  (`filedBox` in `lib/game/propBox.ts`).
- Its model is drawn at the body's centre and turn, between the last two frames
  (`pose` in `three/props.ts`).
- `[gap]` The fade of what stands between the camera and the pig
  (`three/battle/seeThrough.ts`) still tests the box the piece was placed with:
  #1342.

Specs: `unit/wokenPiece.spec.ts`, `unit/boxContact.spec.ts`, and
`e2e/002/woken-piece.spec.ts` for the picture.
