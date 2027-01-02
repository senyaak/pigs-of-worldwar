# A piece of scenery knocked loose

A breakable piece of scenery stands asleep, a record that never moves, until
something WAKES it. From then on it is a moving body. The build is
`lib/game/wokenPieces.ts` (what wakes it, what wears it out),
`lib/game/nudge.ts` (what it brings down with it), `lib/game/propBody.ts` (how
it moves) and `lib/game/propBox.ts` (its box). What a blow does to a piece that
stands is [scenery-damage.md](scenery-damage.md).

- `[exe]` **The wake** puts the body on the awake list and takes the piece's
  heal-back from it (0x4A9720, 0x4A97EC; `objects/breakable-wake.md`). It
  gives no motion: whoever calls it does. It is refused by a piece the map
  marks fixed (0x4A97AE..0x4A97BB) and changes nothing on one already awake
  (0x4A9741..0x4A9767).
- `[exe]` **With ten bodies or more awake the piece breaks instead**
  (0x4A9786..0x4A97A5), a fixed one too, that test being before the fixed bit's
  (0x4A97AE). The piece itself is not in the count
  ([awake-bodies.md](awake-bodies.md)). It is the one way a fixed piece goes.

## What knocks one loose

`objects/breakable-wake.md` § What wakes a piece at rest.

- `[exe]` **What stood on a piece that breaks or comes loose comes down after
  it**: the wall blown away brings down its roof. The piece nudges (0x4A9800,
  from the wake at 0x4A97DF and the break at 0x48D795): whatever breakable has
  its middle more than 32 over the piece's own, and touches the piece's box
  raised by 32 and narrowed across by 16 a side (80 for a side longer than 64
  from the middle), counts down 2 to 9 of its own frames (0x4A9DF3..0x4A9DF9)
  and is woken. A **bridge piece**, kinds 2 to 11, takes what is within 32 of it
  on any side and at any height, so a bridge comes down from the blow along its
  length. That goes on from piece to piece, each waking in its turn.
- `[exe]` A piece as the map built it is taken only by one that woke, or broke
  where it stood. One broken once it was loose takes only what something has
  loosened (`[obj+0xA5]`, `[obj+0x89]`; 0x4A9D9E..0x4A9DBE).
- `[exe]` **The countdown holds the turn** (`[0x537FC0]`, 0x48E518), and a piece
  of a building set whose count runs out is **thrown** as well: 70 to 101 a
  frame, level, spinning 0.09 about its own z (0x48E534..0x48E714,
  `objects/woken-matrix.md` § The push). The bearing is its yaw's with z the
  other way, as the exe has it.
- `[exe]` **A pig on a piece that goes is found the same way** and drops at the
  end of its own count (0x4A9DE2, 0x46CD01..0x46CD1B):
  `lib/game/battle/loosePigs.ts`. **A crate or a drum** is too, and falls or goes up
  ([pickup-damage.md](pickup-damage.md) § Knocked from below).
- `[exe]` **Once something has loosened a piece**, a hit that took it under two
  thirds of its health for one ([scenery-damage.md](scenery-damage.md)), two
  more things wake it: **a blast** that catches it pushes it as it pushes a pig,
  over its mass of 30 (0x40A2C8, 0x40A309; `lib/game/blast.ts`, `loosen`), and
  **the hull the acting pig drives** shoves it 64 a frame away from the hull's
  middle (0x48EB46..0x48EE0D; `lib/game/battle/pieceBump.ts`). A gas pushes
  nothing. A piece as it was built only stops the hull. **A dead pig's boots** go at
  the drive's touch whatever state they are in, in their grey smoke and silently
  (0x48EB87..0x48EB8F).
- `[exe]` **A pig walking home throws any piece it walks into**, loosened or not:
  64 a frame at 45 degrees away from it, and a point, on every frame of the
  touch (0x4773BA..0x4773DA, 0x47740A, 0x47751F, 0x47752F; the same file).
- `[gap]` What else nudges, and so finds only what is loosened: a pig walking
  (#939), a vehicle, a building (0x4A9800's other callers) and a crate (#1621).
- `[gap]` A HIDE decoy's own break nudges what is loosened over it
  (0x48D76D..0x48D788); here it does not.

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
- `[exe]` **A pig on its feet, or a vehicle on the ground, is a wall to it**, of
  its own pair squared: it bounces, and neither hurts nor moves them
  (0x40FA10, `movement/prop-meets-pig.md`). Dropped flat on a pig's head at 60 a
  frame, a floor goes back up at 9.6.
- `[exe]` **A pig in the air is knocked away**: the two of them take the one
  impulse, each over its own mass, 30 and 30, by the product of their two pairs
  (0x40FCB0..0x410009). The pig then hears of it as of any object it flies into:
  its spin halved and, FLYING, its pair stepped and a slam past 250 a frame
  charged (0x4776D2..0x47777A). The pair is answered once, by the piece: a pig in
  the air passes over a loose piece in its own step (`ObstacleField.setLoose`),
  and does not land on one, which the exe's landing refuses too (0x479AD0).
- `[gap]` **Any other body that is itself moving is passed through**: another
  loose piece and a falling crate (#1345), a projectile but a thrown
  lob (#929; [shell-contacts.md](weapons/shell-contacts.md)), a pig under a
  canopy (#1586), and a hull a pig walking home has thrown.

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
- `[exe]` **A vehicle's touch is a contact too** (0x48EE12), the one that shoves the
  piece among them, and one of a settling hull or a hull in the air (`scuffPieces` in
  `lib/game/battle/pieceBump.ts`); a piece at rest pays nothing.
- `[exe]` **So is a thrown lob's** (0x48EAFA, 0x48EE12), closing or not, once a frame: a
  target or the dummy of 1 point, knocked loose, breaks when a grenade touches it.
  `touched` of `thingMetByLob` in `lib/game/battle/lobbedThing.ts`, `unit/lobThing.spec.ts`.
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

## The thud

`objects/prop-thud.md` in the disasm repo; `lib/game/pieceThud.ts`,
`unit/pieceThud.spec.ts`.

- `[exe]` **It thuds when it hits the ground or a body**, a vehicle's touch
  included: the contact's speed over 10 a frame, and more than three of its updates since
  the last (0x48E97F..0x48E98F, 0x48EE4F..0x48EE5F). So it is heard at most once in four
  frames. A touch that breaks the piece is heard too: the thud is before its end.
- `[exe]` **The first thud after a wake from rest** is five frames after the frame of the
  wake for a blast's, and for a vehicle's or a pig's whose record is behind the piece's in
  the map; four when that record is before it, the piece's own update still coming in that
  frame (0x4A7DDC..0x4A7E00, 0x4A8955..0x4A8982). The touch of the hull that drives into
  it is heard from the fourth either way. One a nudge brought down has counted while it
  waited, through a second nudge as well (0x4A9DEC..0x4A9DF9); a machine that turns has
  counted since the battle began, and a chimney has counted one (0x48DF2D, 0x48E21C).
- `[exe]` **At a tenth of that speed, up to 60**, and a pitch of `100 + (rand & 63)`
  off the battle's stream (0x48E9AF..0x48EA38, 0x48EE7F..0x48EF08).
- `[exe]` **The name table's place decides which sound it is**: 30 `I_PICKUP` for the
  kinds under 0x4E (the bridges, signs, barrels, gates, windmills and targets, and
  BUSH1 and BUSH2 too), 52 `P_BUSH` from BUSH3 up (every other plant, and every wall, floor
  and roof of a building set). A defect of the exe ([exe-fixes.md](exe-fixes.md)).
- `[exe]` **One lying on the ground ticks**, at a volume of 1: the slot has no gate for a
  piece that lies, as a grenade's has none ([moment-sounds.md](moment-sounds.md)).
- `[exe]` **Against a vehicle the speed is the piece's own**, a hull driven or settling
  having none in its body, and the two's together for a hull a toss has thrown. The
  piece a drive shoves makes no thud at it: it was at rest when they met. **Against a thrown
  lob it is the two's together**, as they came, before either is answered (0x407A6C).
- `[gap]` **A pig that walks into a loose piece** makes it thud, by the same speed and
  count, and costs it the eighth of a point, handed out from the pig's own walk
  (0x46B753, 0x48EAF0..0x48EAFA, 0x48EE12). Here a pig walking home takes its own point
  alone, and any other pig's walk does nothing to the piece: only the piece's own step
  finds the pig. #950.
- `[gap]` **A hull a toss has thrown, or a thrown lob,** can be heard a frame early on a loose
  piece: its flight and the piece step on clocks of their own here, so its touch can come after the
  piece's update of that frame and see the count one higher than the exe's world step
  does, which hands its contacts out before every update (0x4A8955, 0x4A8982).

## Where it is

- Its box in the collision world goes with it: pigs walk into it and stand on it
  where it is, and a blast, a round and the computer's search meet it there
  (`obstacles.moveTo`; the field sent to the brain's process carries it).
- The collision world's boxes stand upright and lean, so the box is filed on the
  side that is nearest up; its corners are the body's own
  (`filedBox` in `lib/game/propBox.ts`).
- Its model is drawn at the body's centre and turn, between the last two frames
  (`pose` in `three/props.ts`).

Specs: `unit/nudge.spec.ts` (what stands on it), `unit/pieceContacts.spec.ts` (what
knocks it loose, and pigs and vehicles), `unit/wokenBattle.spec.ts` (a whole
battle), `unit/wokenPiece.spec.ts`, `unit/boxContact.spec.ts`, and
`e2e/002/woken-piece.spec.ts` for the picture.
