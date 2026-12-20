# THE AIRSHIP OVER THE MAP — the battle sends and flies it; nothing shows it yet

The reading is done: `objects/airship.md` § "The ambient airship — 0x470630,
sent by nobody" (the disasm repo) — the NORMAL MODE gate, the sender
0x470670, the flight 0x49C850 and the wreck's crate (0x49AD4A), with
`objects/airship-hits.md` for why only this airship can be hit. The facts are
[../facts/ambient-airship.md](../facts/ambient-airship.md).

**Built**: the gate, the entry and the flight with its drone
(`lib/game/ambientAirship.ts`, #130), and the battle sending one in NORMAL
MODE and flying it every frame (`lib/game/ambientAirships.ts`,
`lib/game/battle/ambientGate.ts`, #668). The one in the air is
`Engine.ambient.flight()`.

## What is still open

1. **The skill menu** (#669). The exe's SKILL MENU arm does not send one
   (0x491700..0x491837); the remake's gate still does. The battle is told the
   menu is up already (`Battle.setSkillMenu`, `state.skillMenu`), so it is one
   more thing for `normalMode` (`lib/game/battle/ambientGate.ts`) to ask.
2. **Draw it** (#670) with `three/airshipArt.ts`, turned by `−heading` and
   rolled by `ambientRoll` (0x4A9660), and put it on the snapshot; play its
   drone on the `drone` event `audio/battleAudio.ts` already plays for the
   strike airship. The paint check #130 asks for (`docs/testing.md`) goes with
   it: the airship on the canvas of a battle.
3. **The hits** (#671). Its body is in the physics (0x499ECA): a round stopped
   in its box, a blast that reaches it (`Vehicle::OnHit` 0x49C650) or the
   ground (0x49C630) wrecks it, its health being one point. Its box (kind 5,
   `HULL_SHAPES`) has to move through the collision world every frame, which
   `ObstacleField` can move but not yet add at runtime.
4. **The wreck** (0x49ABB9, #672): `E_1` at 100 / 90, a one-point blast of id
   0x43, radius 0x800, force 1500 (0x49ACC3), effect 2 (0x49ACFD), and — not on
   the training ground and with fewer than five pickups alive
   (`Scenery.alive`) — a crate of `rand % 3` → 57, 58 or 59, one of it, 1024
   under the hull, woken, so it falls and stops where it lands
   (0x49AD4A..0x49AFE0; `objects/pickup-height.md`). How a woken pickup falls —
   which force 0x4AA0D0 gives a body of type 0x135B, and whether the wake adds
   it — is a read to make first.
