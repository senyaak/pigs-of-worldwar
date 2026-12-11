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
  sit 256 BELOW the deck. `e2e/002/ramp.spec.ts` pins all of it.
- `[deliberate]` **A RAMP is WALKED UP, and the SHAPE it is walked on is
  still the remake's stand-in for the exe's.** `[exe]` `movement/collision-box.md`,
  `objects/ramps.md` § The tilted piece's box: in the original every
  field-11 = 1 piece is an ORIENTED BOX (class 0x4BC070; its pair tests work
  on faces, edges and corners, 0x401000, 0x404200, 0x40E6D0) — the record's own
  box for `BRIDGE_S` and `D_BRID`, and for the seven tilted pieces a plank 16
  thick through the piece's centre, turned with the art (0x4AAD65..0x4AAF3E) —
  swept like any object, so the walk climbs it through the step-up. Building
  that plank is the rest of #393, and it waits on #811: with the step-up at
  today's 64 (`WALL_CLIMB`, `fromExeY(128)`) the plank's lip, 88 over the
  ground at a ramp's foot, is a wall. The 3×3 block of TILE values once
  suspected of letting an object touch the ground is the MINE REVEAL
  (`[obj+0x182]`, `Map::SetTile`, 0x4767a0 / 0x4768c0 / 0x476ba5), not this.
  The stand-in's shape comes off the record: a 45° piece joins the collision
  world with the box the record carries and a top that CLIMBS across it,
  `bottom` at the box's local −x end to `top` at its +x (`sloped` in
  `lib/game/obstacles.ts`). The ordinary step-up envelope then walks it, and
  three things had to give first, each of them the same mistake — measuring
  against the ground the pig is over rather than the surface it is ON:
  - **the pig's own radius is not applied to a ramp.** Its body reaches 160
    ahead of its feet and 160 up a 45° slope is 160 higher, so a cylinder both
    stalls it 212 short of the join and pops it up onto a piece it is not over.
    A slope holds a pig up by its FEET.
  - **anything flush with a ramp is not a wall.** Same 160: a support pillar
    and the deck at the top both read as walls from a stride away. The test is
    the surface at the box's own EDGE, where the pig will be standing when it
    touches (`rampLeadsTo`). What it costs is that a pig walks THROUGH the
    pillars under a bridge.
  - **standing on a walkway is open footing, and it is not the ground.** CAMP's
    bridge crosses tiles the map flags WALL — the plateau's own edge — so
    `freeY` measured off the terrain refused the last step onto the plateau,
    the wedge counter threw the pig off the deck after 25 frames, and the
    scrabble clip played the whole way across. ISLAND's spans are all over
    open WATER, so a pig on the deck swam: the swim clip, the 16-a-frame cap
    and the waterline for a resting height, forty feet up. Every one of those
    now asks what the pig is standing on (`standing` in
    `lib/game/locomotion.ts`).

  `e2e/002/ramp.spec.ts` walks CAMP's own bridge end to end, 1216 to 2240,
  and ISLAND's from the beach onto a deck over water.
- `[CHECK — remake]` **A BRIDGE is walked over too**, and the same stand-in
  says which pieces carry it. For six of the nine field-11 = 1 models the box's
  upper face is exactly the face the ART draws (+256 on both, off by 0.0); the
  three roofs are not walked on. So
  the six join the collision world on their own box — the four ramps sloped,
  `BRIDGE_S` and `D_BRID` flat, which is what makes them the abutments at a
  bridge's ends (CAMP: tops of 1724 and 1733 against deck sections at 1728).
  Play found this the way it finds everything: "мост который идёт дальше после
  рампы — без коллизии, проваливаюсь под него." Three more things followed, and
  all three were the same mistake once more — asking the LANDSCAPE about a pig
  that is not on it:
  - **the step-up envelope is measured from where the step ENDS**, never lower
    than the pig's own feet. Walking up a bank at something level with the crest
    the two differ by the slope times the pig's radius, and CAMP's abutment came
    out 65 against an envelope of 64 — a wall by one unit.
  - **what holds a pig up is its own BOX resting on something** — the 320 the
    spawn markers give it — so it is held while any part of it is over the edge,
    the way a box on a ledge is. That was tried the other way, by the feet
    alone, and the TUTORIAL says no: the gap is 512, a running jump carries 303,
    and by the feet the step is impossible at any launch the exe gives, while by
    the box it is 512 less 160 either side. The cost is that a pig stands up to
    160 out over a drop before it falls, which is what a box on a ledge does in
    a solver that cannot tip it. A RAMP is still held by the feet — see
    `wallReachOf`.
  - **whether a pig is IN the water is the ENGINE's to say**, not the tile's.
    Two other domains were asking the landscape and both got it wrong the moment
    CAMP's deck crossed the water line: the bank played a SPLASH and the camera
    dropped its subject by `SWIM_SINK` and lurched. `swimming` is one field on
    the locomotion state now, and `three/chase.ts` and `audio/battle.ts` read
    that one number.
  - **the FALL look-ahead is the landscape's**, and it is wrong both ways over a
    bridge, so `step` takes a `supported` predicate now (`lib/game/movement.ts`)
    and the walk-off case is `locomotion`'s. Crossing the ditch the ground falls
    away under every step, and the pig launched itself off a drop it was
    standing over; walking off the far end the ground below reads level, and it
    snapped 650 units down into the water without ever leaving its feet.

    **The launch off the LIP is the one that survived a first pass**, and it is
    worth knowing why: CAMP's abutment tops out at 1724 against a bank crest of
    1722, so a pig stepping off the lip left the ground TWO units under the deck
    — and a body in flight only lands on what is below it, so it sailed over the
    abutment and into the ditch. It also only happens at the ENGINE's step: at
    1/60 a stride is about 22 units and at the 1/25 the other locomotion specs
    drive with it is 52, which steps clean over the two-unit window. Every walk in
    `e2e/002/ramp.spec.ts` therefore runs at `STEP_SECONDS`, and the bridge one
    fails without the fix.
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
  gone (#276).
- `[gap]` **The three ROOFS are not in the collision world yet** — `STR06PPP`
  on MASHED, `W1R06PPP` on BAY, `SNR05PPP` on DEMO2 and ICEFLOW, the roofs of
  the ST, W1 and SN building sets, drawn at 26.54° (above). In the original
  each is the tilted plank too (`objects/ramps.md`); it is the rest of #393.
- `[measured]` **The GAP in CAMP's first bridge is real, stays, and is
  JUMPABLE.** Nothing covers x −1536..−1024 between its two deck sections, so
  the walk ends in the air — which is what the tutorial's own JUMP THE GAP line
  is for (`gtext` clip 18, `tutorial/notes.md`). It has to be taken from the
  lip: the spec walks to −1163, jumps, and lands at −1504 on the far deck.

  **The jump's own numbers are not the problem and were re-read to be sure.**
  The forward impulse fires ONCE, on frame three exactly — `[esi+0x20C]` counts
  the frames of the fall and `cmp eax,3; jne` skips every other one (0x46e93e),
  then `0x4A9260(0x30, 0, heading, 0)` is one kick along the facing. So a
  running jump carries 303 units and a standing one 167, and no reading of the
  exe makes it 512. What makes the gap possible is being held up by the box.
