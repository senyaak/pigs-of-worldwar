# THE AIRSHIP OVER THE MAP — its flight is built, the battle does not send it yet

The reading is done: `objects/airship.md` § "The ambient airship — 0x470630,
sent by nobody" (the disasm repo) — the NORMAL MODE gate, the sender
0x470670, the flight 0x49C850 and the wreck's crate (0x49AD4A), with
`objects/airship-hits.md` for why only this airship can be hit. The facts are
[../facts/ambient-airship.md](../facts/ambient-airship.md).

**Built** (#130, part one): the gate as a pure test, the entry and the whole
flight with its drone — `lib/game/ambientAirship.ts`,
`unit/ambientAirship.spec.ts`. Nothing calls it yet.

## What is still open

1. **Send it in the battle.** Call `sendsAmbient` once a frame in the
   remake's NORMAL MODE — a pig in hand, past the turn's opening card, not in
   the beat after a blow or at the turn's end — with the gauge
   (`Battle.charging`), whether it is a network game (false until the remake
   has one, `docs/netplay.md`) and the count of airships alive, strike
   airships included; step every ambient airship once a frame with `stepAmbient`, the
   world's not the turn's, beside the strike airships (`lib/game/airships.ts`,
   `lib/game/engine.ts`). Decide which stream `exeRand` draws from: the gate
   rolls on every such frame, so drawing it from the battle's one stream moves
   every later roll of every seeded spec.
2. **The skill menu.** The exe's SKILL MENU arm does not send one
   (0x491700..0x491837), and the remake's menu lives in the renderer, which
   the engine does not hear: the engine has to know the menu is up.
3. **Draw it** with `three/airshipArt.ts`, turned by `−heading` and rolled by
   `ambientRoll` (0x4A9660), and put it on the snapshot; play its drone on the
   `drone` event `audio/battleAudio.ts` already plays for the strike airship.
4. **The hits.** Its body is in the physics (0x499ECA): a round stopped in its
   box, a blast that reaches it (`Vehicle::OnHit` 0x49C650) or the ground
   (0x49C630) wrecks it, its health being one point. Its box (kind 5,
   `HULL_SHAPES`) has to move through the collision world every frame, which
   `ObstacleField` can move but not yet add at runtime.
5. **The wreck** (0x49ABB9): `E_1` at 100 / 90, a one-point blast of id 0x43,
   radius 0x800, force 1500 (0x49ACC3), effect 2 (0x49ACFD), and — not on the
   training ground and with fewer than five pickups alive (`Scenery.alive`) —
   a crate of `rand % 3` → 57, 58 or 59, one of it, 1024 under the hull,
   woken, so it falls and stops where it lands (0x49AD4A..0x49AFE0;
   `objects/pickup-height.md`). How a woken pickup falls — which force
   0x4AA0D0 gives a body of type 0x135B, and whether the wake adds it — is a
   read to make first.
6. **The paint check** the issue asks for (`docs/testing.md`): the airship on
   the canvas of a battle.
