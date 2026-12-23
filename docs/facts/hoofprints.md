# Hoofprints

- `[exe]` **Every hoof that comes down on land leaves a print**: a dark-brown
  pair of marks, 65 to 85 long and about 30 wide, half see-through, lying the
  way the pig faces. The footstep builds it beside the step's sound and puff,
  at the same point (0x4752E9 for hoof 1, 0x475367 for hoof 2;
  `effects/hoof-print.md`). `lib/game/hoofprint.ts`, laid by the engine off the
  `stepped` event.
- `[exe]` **Which steps.** Every step of hoof 1 or 2 but a swim's, clips 5, 6 and
  0x4A (0x470160): the runs, the turn on the spot, the throw, the scramble. The
  whole body's step, foot 0 — a landing, a scuff in flight — has no print
  (0x4751DA..0x47527A).
- `[exe]` **What refuses one** is asked by the print itself and is not what the
  puff asks (0x44BC80):
  - water by the ART under the hoof alone (`afIsPointWatery`, 0x44BCB9), with
    neither the tile's water bit nor its type asked: `wateryArt` in
    `lib/game/terrain.ts`. `[measured]` Shore art lies on tiles without the bit
    on twelve of the 55 shipped maps, TRENCH's 104 tiles the most
    (`effects/hoof-print-water.py`; the six `GEN*` maps, whose ground is made at
    load, are not counted). Stone, which throws no puff,
    takes a print;
  - the feet of the pig whose TURN it is more than 32 over the ground (0x44BCD9),
    whoever stepped: a defect ([exe-fixes.md](exe-fixes.md)). A pig inside a
    building or a vehicle has its body at the mount's, so it is up in a tall
    building and down in a tank (`damage/dying-inside.md`).
- `[exe]` **The image** is one of nine, `pcfx003`..`pcfx011` of `EXPLTIMS.MAD`, by
  how far the pig faces off the x axis, mirrored into the facing's quarter
  (0x44BC92..0x44BD17). The marks lag the facing by up to 18 degrees between the
  steps; that is the art.
- `[exe]` **It lies on the terrain**: a square 80 across cut at the tile edges,
  each corner on the ground under it plus 5, as a shadow's
  (`lib/game/groundSquare.ts`). It tilts with a slope, folds over a tile edge and
  lies under a deck, never on it.
- `[exe]` **It lasts ten seconds of the battle clock**, at 0x80 of 255 until the
  last 1.28, which it fades over (0x44B440). The clock restarts with every turn
  and a print's time does not, so one still down at the change lies on until some
  turn has run to its birth plus ten seconds: laid at 55 s, it goes 65 s into the
  next turn, or into the first later one that runs so long. A defect, with no upper
  limit ([exe-fixes.md](exe-fixes.md)). There is no cap on their number either.
- **The mark is not the print's own.** The exe has one object for a blast's
  scorch, a vehicle's splodges and a print, 0x44B2B0: `lib/game/groundMarks.ts`
  holds its list, life and fade, and `three/groundMarkArt.ts` draws whatever is on
  it. The scorch is [scorches.md](scorches.md)'s; the splodges are not built.
- `e2e/002/hoofprints.spec.ts` reads colour, strength, size, direction and fade off
  the canvas; `unit/hoofprint.spec.ts` and `unit/groundMarks.spec.ts` hold the
  rest.
