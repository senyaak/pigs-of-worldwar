# The windmill's chimney smokes

The chimney on the big windmill of EYRIE and of ROAD (`CHIM`, one on each map) smokes
from the start of the battle: small dim grey puffs that rise, slow down and drift off
along the wind, wider and fainter as they go. Everything here is
`effects/chimney-smoke.md` in the disasm repo, unless it says otherwise. The smoke
itself, effect 0x3B, is `lib/game/chimneySmoke.ts`; which props have it, when and in
what wind, `lib/game/chimneys.ts`.

A frame is 40 ms, up is up, and a heading is counted in 4096ths of a turn.

- `[exe]` **It starts in the first world step** (0x48E0CA..0x48E21C), half the
  chimney's box over its middle, 64 on both maps, and is made that once: the chimney
  has one update of its own and switches it off in it. A nudge or a knock makes no
  second one, and a chimney that has moved leaves its smoke where it was made.
- `[exe]` **One roll a frame, and a puff on an even one**, or whatever the roll with
  fewer than three up (0x48BB01..0x48BB36). So it is a puff every other frame about,
  some sixteen up at a time, and it never runs out.
- `[exe]` **A puff sets off at 40 up a frame and keeps fifteen sixteenths of its speed
  from one frame to the next**, on every axis, each division cut toward zero
  (0x48BB4E..0x48BBF6). The wind adds up to 3 a frame along the ground. Without the shake,
  −5..+4 on every axis (0x487187), it is 263 up and 117 along after ten frames and 383 up
  and 785 along in its last, the thirty-third, when it drifts 33 a frame and climbs no
  more (`[measured]` `effects/chimney-smoke.py`). The new puff is slowed in the frame it
  is laid in too, so its first step is 37 up.
- `[exe]` **It is added to the picture**, colour (10,10,10) of 31, 125 across at birth and
  612 at the end on a 480-line screen, and smaller on a taller one, its light going evenly
  to nothing (the setter 0x487171..0x487193, the draw 0x489CCB..0x489D9D). It wears `ptp1`,
  a grey puff of 0.68 at its brightest texel (0x487191; `effects/particle-sprite.md` § The
  puff textures), and takes no fog (§ No fog on it). So a single puff adds about 40 of 255
  at most, and the plume is brightest at the chimney, where the young ones stand close
  (`three/chimneySmokeArt.ts`).
- `[exe]` **The wind is one heading for the whole battle**, the yaw the map's `WIN_SH` or
  `WIND2H` sails were placed with; of several, each next one is halved with what came
  before (0x48D204..0x48D223). The smoke goes a quarter turn from it,
  (−sin, 0, cos) (0x487955..0x487A92). Both maps have one such sail, at 0, so both smoke
  toward +z. Without sails it is a roll, `rand() & 0xFFF` (0x48F010..0x48F01A). The exe
  rolls it on any map without them; here only on one with a chimney, nothing else reading
  it, so the stream of the other battles is not moved. No shipped map has a chimney and no
  sails.
- `[exe]` **It goes on through every turn and every view, and stands still in a pause**:
  it is stepped by the world step (0x47FBB2..0x47FBD4). No wait of the battle counts it.
- `[exe]` **It ends with the chimney.** The prop's destructor finishes the effect
  (0x48D6F9), which has one update more and is deleted with every puff in the air
  (0x4A8985). Both maps' chimneys are placed fixed, so no blow breaks them; one goes all
  the same when it is nudged with ten bodies awake (0x4A978E;
  [loose-scenery.md](loose-scenery.md)).
- `[exe]` **It is one of the kept effects** (0x489168): a full pool passes it by
  ([effect-pool.md](effect-pool.md)), and it has 1,600 bytes of the particle memory for
  the whole battle ([effect-memory.md](effect-memory.md)). With no slot to have there
  would be no smoke, and the chimney does not try again.
- The warp of the debug surface, which drops the battle's other effects, leaves it.
- **`CHIM2`, with a bigger smoke 0x3A, and `SWILL1`, with this one, are not built.** The
  exe has both and no shipped map or `.gen` list places either (`[measured]`
  `effects/chimney-smoke.py`).

## Open

- `[gap]` A puff under two pixels wide is still drawn, and what hides one is the remake's
  own depth and not one depth for the whole square:
  [#803](https://github.com/senyaak/pigs-of-worldwar/issues/803).

Specs: `unit/chimneySmoke.spec.ts`, `unit/chimneys.spec.ts`, and
`e2e/002/chimney-smoke.spec.ts` for the picture.
