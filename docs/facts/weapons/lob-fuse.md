# The frame a fused lob goes off on, and the one a round is armed from

- `[exe]` **A lob on a fuse goes off on its update arming + fuse + jitter + 3.**
  The update counts the timer up and then tests it (0x436944), and each test
  waits while the timer is at most its count: so it is out of the arming on
  update arming + 1 (0x436967), which starts the timer again (0x4369E3), past
  the fuse on the one after the fuse's own count (0x436A68), and finished on the
  next (0x43614C), whose walk runs the burst (0x4A8985..0x4A8990)
  (`weapons/fire/grenade-state-machine.md`).
- `[exe]` **Counted from the throw that is one frame fewer.** The pig throws
  from its own update (0x474DA8), the newborn goes to the end of the list the
  world is walking (0x4A7DDC..0x4A7E00) and has its first update in that same
  step; its first move is the next step's (0x4A8945 before 0x4A895A;
  `effects/child-first-update.md`). So does what a burst or an airship lets go.

  | | row: arming, fuse | goes off on update | frames after the throw |
  | - | - | - | - |
  | the grenade family, a bomblet | 3, 150 | 156..163 | 155..162 |
  | 33 MEDICINE BALL | 2, 150 | 155..162 | 154..161 |
  | 37 TNT, 38 SUPER TNT | 50, 125 | 178..185 | 177..184 |
  | 59's fire bomb | 3, 5 | 11..18 | 10..17 |
  | a fire-rain droplet | 2, 100 and `rand & 0xF` | 105..127 | 104..126 |

  `fuseSeconds` in `src/lib/game/grenade.ts`; `unit/lobFuse.spec.ts`.
- `[exe]` **What meets a shot between two of its updates finds the state the last
  one left.** A frame's contacts come ahead of its update (0x4A8955, then
  0x4A895A) and the map's edge ahead of the switch on the state (0x43601C, then
  0x43695A), so a contact round goes off on what it touches (0x438462), and any
  round at the edge, from frame arming + 1 on: `armedInFrame` in
  `src/lib/game/lobs.ts`. A press comes between two frames (0x435BC0) and takes
  one from frame arming on ([airburst.md](airburst.md)), and a mine clicks and
  shows its "!" with the update that ends its arming, 25 frames after it is
  laid (0x43699D..0x4369C6): `armed` in `src/lib/game/grenade.ts`.
- `[exe]` **The countdown over it is out a frame before it goes off**: state 6
  prints nothing ([projectile-mark.md](projectile-mark.md)).

A mine going off counts the same way, without the arming:
[tripped-mine.md](tripped-mine.md).
