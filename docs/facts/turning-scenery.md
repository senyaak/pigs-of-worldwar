# A sail, a pump's arm and a radar dish turn

Six breakable pieces of scenery are never still: they turn where they stand,
every frame of the battle, and their boxes with them. The build is
`lib/game/turningPieces.ts`. Everything here is `movement/turned-bodies.md`
§ A placed prop in the disasm repo, unless it says otherwise.

| piece | how it turns | where it stands |
| - | - | - |
| `WIN_SH`, `WIN_SV`, the big windmill's sails | round, 0x10 a frame: 10.24 s a turn | EYRIE, ROAD |
| `WIND2H`, `WIND2V`, the small windmill's | round, 0x60 a frame: 1.7 s a turn | DESVAL, DEVI, GUNS, ONEWAY, SNIPER, TESTER, TRENCH, TWIN, ZULUS |
| `SW2ARM`, the pump's arm | to and fro | FINAL |
| `RADAR`, the dish | round about the vertical, 0x80 a frame: 1.28 s a turn | DESVAL, TWIN |

A turn is counted in 4096ths of a circle, a frame is 40 ms.

- `[exe]` **A sail goes round its own x, a level axle**, inside the yaw the map
  gave the piece (0x48E409..0x48E50A; the rates 0x48D1E6, 0x48D1DA). It starts
  as the map placed it, and its +z end goes up first.
- `[exe]` **The arm rocks about the same axis**, 33.75° either way, 0x180. It
  sets off at 2 to 5 a frame, a roll, gains 4 each frame up to 0x40, stops dead
  at the end and sets off back at another roll (0x48E227..0x48E401;
  0x48D1C7..0x48D1D2). The rolls are off the battle's own stream, so every
  machine of a network battle has the arm in one place.
- `[exe]` **The dish turns about the vertical** (0x48DC86..0x48DCC8, 0x48D1AF).
- `[exe]` **Only while it stands asleep** (0x48DC39..0x48DC48). A piece woken
  ([loose-scenery.md](loose-scenery.md)) turns no more: its body starts from the
  turn it had. A hit that does not break it does not stop it, these being kinds
  that get no heal-back (0x48DBAE).
- `[exe]` **It stands still in a pause**: the world step that turns it is not
  run (0x47FBB2..0x47FBD4).
- `[exe]` **The box is the drawn piece's**, the draw and every contact reading
  the body's one 3×3. Here a pig, a shot, a hull and the computer's search meet
  it through `obstacles.moveTo`, a blast through the target's own box, both put
  where the piece is drawn, between its last two frames.
- **WATWHE and SWILLARM, the water wheel and the other pump's arm, are not
  built.** The exe turns them too, and no shipped map places either
  (`movement/turned-bodies.py`).

## Open

- `[gap]` A pig touched by a sail or an arm is only stopped by its box: the throw
  is #1306.
- `[gap]` The fade of what stands between the camera and the pig tests the box the
  piece was placed with: #1342.
- `[gap]` The pump's knock at each end of its rock (0x48E3D2) and the big
  windmill's creak each quarter turn (0x48E4C6) are not played: #1572.

Specs: `unit/turningPieces.spec.ts`, and `e2e/002/turning-pieces.spec.ts` for the
picture.
