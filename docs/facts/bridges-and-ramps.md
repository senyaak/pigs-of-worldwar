# Bridges and ramps

- `[exe]` **A ramp, a step or a roof is drawn TILTED, by its box's own
  angle** (`objects/ramps.md`, `objects/pog-format.md` § Field 11). A record
  of field 11 = 1 whose piece KIND — its name-table index less 0x1C — is 9 or
  110 and up is turned about its own z by `atan2(field 9, field 10)`, its
  box's rise over its run, in whole 4096ths of a turn (0x4AA9A0..0x4AA9A8,
  0x4AAD65), inside its yaw, and the draw takes that turn (0x45E110). Seven of
  the nine field-11 = 1 models on the shipped maps are of those kinds:
  `BRID2_S`, `STS_ST01`, `M1S_ST01` and `BRR02PPP` at 45°, and the roofs of
  the ST, SN and W1 building sets, `STR06PPP`, `SNR05PPP` and `W1R06PPP`, at
  26.54° (302 of 4096). `BRIDGE_S` and `D_BRID`, the same box and field 11
  but kinds 4 and 11, stand as authored (0x4AA9AA). Turned so, each piece's
  art fills its record's box. `BRID2_S`'s art is authored lying down — a
  triangular prism with a flat face, a 45° face and a third side carrying no
  geometry — and turned, the flat face is the SLOPE, the 45° face the wall at
  the top end, and the unfaced side the bottom, under the ground. `isTilted`
  and `tiltUnits` in `lib/game/ramps.ts`; the maps agree: CAMP's second bridge runs
  2240 → 1728 → 1216 onto its own ground with its four `M1S_SU03` legs filling
  1216..1728 under exactly the first piece, and ISLAND's twelve ramps each top
  out at their deck's own walking surface with the yaw picking which way they
  climb. Untilted the pieces are 725 across a 512 spacing, overlap by 213, and
  sit 256 BELOW the deck. `e2e/002/ramp.spec.ts` pins all of it, and
  `e2e/002/roof-tilt.spec.ts` reads the roofs' slope off the canvas.
- `[exe]` **Its box is a thin PLANK, turned with the art, and that is what a pig
  walks on.** Every field-11 = 1 piece is a box body like any prop
  (`movement/collision-box.md`, class 0x4BC070): the record's own box for
  `BRIDGE_S` and `D_BRID` (0x4AA9AA..0x4AA9FD), and for the seven tilted pieces
  a plank 16 thick through the piece's centre, in the slope's plane
  (0x4AAD65..0x4AAF3E, `objects/ramps.md` § The tilted piece's box). `plankOf` in
  `lib/game/ramps.ts` is its size, `boxOf` in `lib/game/obstacles.ts` the box
  every pig, round, hull, blast and canopy meets. The 3×3 block of TILE values
  once suspected of letting an object touch the ground is the MINE REVEAL
  (`[obj+0x182]`, `Map::SetTile`, 0x4767a0 / 0x4768c0 / 0x476ba5), not this.
  - **Its length and width are exchanged**, a defect of the exe
    ([exe-fixes.md](exe-fixes.md)): a `BRID2_S`, 512 wide on a slope 724 long,
    has a plank 512 along the slope and 724 across it. It covers the middle of
    the slope and sticks out 106 past each side.
  - **A pig lies on it by its own box** (`restingOn`): 160 across and never
    turned (0x466F19), so it is the box's uphill side that touches a slope
    (0x402610, 0x401000), and on a 45° piece climbed straight the feet are 80 over
    the face under the pig's middle. Past the slope's upper end the upper edge
    holds it, until its box is off.
  - **The lower edge is a step up**: 81 over the foot of a 45° piece 512 wide,
    within the step-up's 128 (0x478EF9..0x4790D4), so CAMP's and ISLAND's ramps
    are walked. A grunt's step is 52, though, and one begun within 5 of that edge
    on level ground ends where the plank is over 128 up: the pig goes aside along the
    foot of the ramp (`objects/ramps.md` § A pig's step at the foot and the head,
    0x47904F, 0x4790D9; `unit/walkLook.spec.ts`). `[measured]` by the exe's own
    `TryMove`, straight at the 21 `BRID2_S` a pig can walk to, from 26 starts 2 apart
    each: 484 of 546 walks go up, fewest on OASIS's #26, 10 of 26. Here 491 do, 11 on
    that one: the exe cuts the ground's height to an even whole number, and with it
    uncut its `TryMove` gives these same 491 (#1791). On the two 256 wide, `M1S_ST01`
    and `STS_ST01`, it is 171 over the foot, and **no pig walks up one: it is jumped onto**, and a running jump from
    it reaches the floor above, 224 over its upper edge in ICEFLOW's (and DEMO2's)
    house and in SEPIA1's. `[measured]` by a throwaway flood of the pieces'
    surroundings on the 61 maps and a sweep of running jumps off the step.
    The jump rises 262 ([movement.md](movement.md), a pig in the air).
  - **There is nothing under the slope but the plank.** A pig walks beneath it as
    far as its head goes, and a wall or a pillar under one stands like any other
    (`movement/sweep.md`, 0x406BB0: every box is tested). A roof's plank reaches
    past the house the same way, its lower end down among the heads outside: some
    300 over the ground on MASHED and on BAY, where a pig is 320 tall.
  - **What is pushed back goes out along the face it met**: a point by
    `movement/box-point.md` (0x405F00, 0x4053F0, 0x405190; `boxEntry`), and
    straight up when it was inside already; a pig's box by `movement/box-box.md`
    (0x403320; `contactNormal`).
  - **No round flies through it, thin as it is.** A round meets the plank by its
    own kind's collider ([weapons/shell-contacts.md](weapons/shell-contacts.md)). A
    gun's round and a dart, points, are tested with their whole step
    (`movement/sweep-point-mover.md`); a sphere or a box that moved farther than its
    radius or its smallest half-side has its middle followed and is met where that
    went in (`movement/sweep.md` § The test, 0x406E9A..0x4076C2; `sweepWalk` in
    `lib/game/sweepWalk.ts`). Only one whose middle passes outside the plank's
    edge can slip by it in a long step (`movement/box-box.md` § A box through
    another in one frame). A grenade comes back off the slope, down the hill.
    `unit/roundPlank.spec.ts`.
  - `[gap]` A hull against it by the exe's own composition of the two turns,
    short of the high end or inside the side: #942.
  - **Standing on a walkway is open footing, and it is not the ground.** CAMP's
    bridge crosses tiles the map flags WALL — the plateau's own edge — so
    the wedge counter threw the pig off the deck after 25 frames, and the
    scrabble clip played the whole way across. ISLAND's spans are all over
    open WATER, so a pig on the deck swam: the swim clip, the 16-a-frame cap
    and the waterline for a resting height, forty feet up. Every one of those
    now asks what the pig is standing on (`standing` in
    `lib/game/locomotion.ts`).

  `unit/plank.spec.ts` pins the plank, `unit/ramps.spec.ts` its sizes, and
  `e2e/002/ramp.spec.ts` walks CAMP's own bridge end to end, 1216 to 2240,
  and ISLAND's from the beach onto a deck over water.
- `[CHECK — remake]` **A BRIDGE is walked over too.** `BRIDGE_S` and `D_BRID`
  stand on their record's own box, flat, which is what makes them the abutments at
  a bridge's ends (CAMP: tops of 1724 and 1733 against deck sections at 1728).
  Play found this the way it finds everything: "мост который идёт дальше после
  рампы — без коллизии, проваливаюсь под него." Three more things followed, and
  all three were the same mistake once more — asking the LANDSCAPE about a pig
  that is not on it:
  - **the step-up envelope is measured from where the step ENDS**, never lower
    than the pig's own feet. Walking up a bank at something level with the crest
    the two differ by the slope times the pig's radius, and CAMP's abutment came
    out 65 against an envelope of 64 — a wall by one unit.
  - **what holds a pig up is its own BODY resting on something** — half its
    length, 196 (`PIG_HOLD` in `lib/game/obstacles.ts`), where the exe's is its
    box's 80: #1301 — so it is held while any part of it is over the edge,
    the way a box on a ledge is. That was tried the other way, by the feet
    alone, and the TUTORIAL says no: the gap is 512, a running jump carries 493,
    and by the feet the step is impossible at any launch the exe gives, while by
    its length it is 512 less 196 either side (the box's 80 would do too). The cost is that a pig stands up to
    196 out over a drop before it falls, which is what a box on a ledge does in
    a solver that cannot tip it. A tilted piece holds it by the exe's box (above).
  - **whether a pig is IN the water is the ENGINE's to say**, not the tile's.
    Two other domains were asking the landscape and both got it wrong the moment
    CAMP's deck crossed the water line: the bank played a SPLASH and the camera
    dropped its subject by `SWIM_SINK` and lurched. `swimming` is one field on
    the locomotion state now, and `three/chase.ts` and `audio/battle.ts` read
    that one number.
  - **walking OFF a walkway is `locomotion`'s fall**, which the landscape
    cannot see: walking off the far end of CAMP's bridge the ground below reads
    level, and without it the pig snapped 650 units down into the water without
    ever leaving its feet. The test is the exe's step down, the moved box 32
    lower meeting no ground under any of its four bottom corners
    ([walls-and-slopes.md](walls-and-slopes.md), `lib/game/nothingUnder.ts`); the
    ground itself never starts a fall, so crossing the ditch the deck is walked
    like level ground. Every walk in `e2e/002/ramp.spec.ts` runs at
    `STEP_SECONDS`, the engine's step.
- `[exe]` **A BRIDGE has no sound of its own: a step on it is the tile's, or
  stone's.** `Pig::Footstep` (0x475010) reads the pig's TILE and its feet-down
  flag and nothing else (`anim/audio-events.md`, `effects/hoof-puff.md` § The
  call): no object under the hoof, and nothing between the switch and the puff
  (0x475421) asks the surface again. With the feet within 32 of the landscape a
  step on a deck is the tile under it, its sound and its puff; held higher
  (`[pig+0x382]` not 1, 0x4750e0) it takes the switch's default arm, FT_STONE
  and effect 0x2D, which throws no cloud. No shipped map carries a tile of
  type 2 or 3 (`objects/deck-tiles.js`), so `FT_WOOD` is never a footstep.
  `surfaceUnder` in `lib/game/footsteps.ts`; the remake's own wooden deck is
  gone (#276). A hoof's print is laid on the landscape under the deck, and only
  with the acting pig's feet that near it ([hoofprints.md](hoofprints.md)).
- `[measured]` **The GAP in CAMP's first bridge is real, stays, and is
  JUMPABLE.** Nothing covers x −1536..−1024 between its two deck sections, so
  the walk ends in the air — which is what the tutorial's own JUMP THE GAP line
  is for (`gtext` clip 18, `tutorial/notes.md`). It has to be taken from the
  lip, and asked for a step before it: the frame it is asked on still walks its 52, and
  a step past the edge is a fall with no jump ([movement.md](movement.md)).
  `e2e/002/ramp.spec.ts` asks past −1030 and comes down on the far deck.

  **The jump's own numbers are not the problem and were re-read to be sure.**
  The forward impulse fires ONCE, at a count of three exactly — `[esi+0x20C]` counts
  the updates of the fall, a running jump's first before it has flown
  ([movement.md](movement.md)), and `cmp eax,3; jne` skips every other one (0x46e93e),
  then `0x4A9260(0x30, 0, heading, 0)` is one kick along the heading of the launch. So a
  running jump carries 493 units and a standing one 297, and no reading of the
  exe makes it 512. What makes the gap possible is being held up by the box.
