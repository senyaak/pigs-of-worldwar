// HOW SOLID A DOUSED PROJECTILE IS DRAWN, of 255, in each of the 25 steps of its
// sink, the douse's own the first. Written out, so that no spec repeats the sum
// of the code it checks (lib/game/sinkFade.ts).
//
// exe: `weapons/fire/water-douse.md` § Step by step (the disasm repo) — the draw
// asks for the sink count times five, 120 down to 0 (0x45E1DD..0x45E1F7); and
// `frontend/overlay-draw.md` § The alpha is eased — what the faces are drawn with
// goes a sixth of the way there at each draw, the fraction dropped (dll
// 0x1000D571..0x1000D597), from the 255 it was drawn with in flight (0x45E1D2).
export const SINK_ROW: readonly number[] = [
  232, 212, 194, 179, 165, 153, 142, 132, 123, 114, 106, 99, 92, 85, 79, 73, 67, 61, 55, 49, 44, 39, 34, 29, 24
]
