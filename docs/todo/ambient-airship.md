# THE AIRSHIP OVER THE MAP — sent, flown, drawn, heard and shot down; its wreck is open

The reading is done: `objects/airship.md` § "The ambient airship — 0x470630,
sent by nobody" (the disasm repo) — the NORMAL MODE gate, the sender
0x470670, the flight 0x49C850 and the wreck's crate (0x49AD4A), with
`objects/airship-hits.md` for why only this airship can be hit and
`objects/airship-drone-stop.md` for its drone stopping when it goes. The
facts are [../facts/ambient-airship.md](../facts/ambient-airship.md).

**Built**: the gate, the entry and the flight with its drone
(`lib/game/ambientAirship.ts`, #130), and the battle sending one in NORMAL
MODE and flying it every frame (`lib/game/ambientAirships.ts`,
`lib/game/battle/ambientGate.ts`, #668), and none while the skill menu is up
(#669). The one in the air is `Engine.ambient.flight()`. It is drawn rolled
into its turns, on the snapshot, and its drone plays (#670;
`three/airshipArt.ts`). Its box moves through the collision world, a round
or a blast of a point downs it, and on its next update it is gone, box and
drone (#671; `lib/game/ambientBody.ts`, `ObstacleField.add`).

## What is still open

1. **The wreck** (0x49ABB9, #672): what the wreck arm does on the frame
   between the hit and the going — `E_1` at 100 / 90, a one-point blast of id
   0x43, radius 0x800, force 1500 (0x49ACC3), effect 2 (0x49ACFD), and — not
   on the training ground and with fewer than five pickups alive
   (`Scenery.alive`) — a crate of `rand % 3` → 57, 58 or 59, one of it, 1024
   under the hull for 58 and 59, at its centre for 57, woken, so it falls and
   stops where it lands (0x49AD4A..0x49AFE0; `objects/airship-crate-fall.md`).
   It goes in `go` of `lib/game/ambientAirships.ts`, before the box is
   discarded.
