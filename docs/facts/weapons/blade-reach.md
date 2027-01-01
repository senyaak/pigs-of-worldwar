# How far a blade reaches

- `[exe]` **A blade reaches 300 to 400 ahead, further on a diagonal.** The farthest
  a pig's middle can stand and be struck, straight ahead on level ground:

  | skill | facing along a map axis | on its best whole degree |
  | - | - | - |
  | 1 TROTTER | 312 | 377 |
  | 2 KNIFE | 303 | 399 |
  | 3 BAYONET | 398 | 465 |
  | 4 SWORD | 333 | 465 |
  | 5 CATTLE PROD | 398 | 465 |

  The blade is three points, its tip, its middle and the hand, and the box round
  them, 170 across and 360 up or down, lies on the map's axes whichever way the
  pig faces; each axis takes the point nearest on it, with every fraction cut off
  (0x475C6A..0x475E69). So is the swinger's own place before the blade is put on it
  (0x44116F, 0x4411B1; `src/lib/game/bonePose.ts`). `weapons/melee.md` § How far each
  blade reaches; `strikeGap` in `src/lib/game/melee.ts`.
- `[exe]` **The tip stands half its row off the hand**, 230 for the bayonet: the
  pose it goes through is at the drawn model's half size (`anim/bone-point.md`,
  0x10011A99). `jointToWorld` in `src/lib/game/skeleton.ts`.
- `[exe]` **Each strike measures the frame drawn last**, a frame behind the one it
  falls on: clip 21, the trotter's, the knife's and the sword's, strikes three
  times, on frames 18 to 20; clip 22, the bayonet's and the prod's, four, on 10 to
  13 (0x475A21, 0x46F9D6). `STRIKE_FRAMES` in `src/lib/game/melee.ts`.
- `[exe]` **The bayonet and the cattle prod are held level** whatever the aim keys
  do (0x46A891..0x46A89B, `weapons/notes.md`). `clampAim` in `src/lib/game/aim.ts`.
- `[exe]` **The prod throws a pig 2317 over level ground**, 26 steps in the air, and
  it lands at 125, under the 200 a fall has to pass, so the landing costs nothing
  (`weapons/melee.md` § Where the throw lands, 0x4786C1, 0x477282).
- `[gap]` The knife reaches 400 here at its best, not 399: clip 21 stands the whole
  body one unit to the side, which the pose leaves out (#1553).

`unit/bladeReach.spec.ts`, `unit/sights.spec.ts`; off the installed game's own clips,
`e2e/000/proving-bench-blades.spec.ts`.
