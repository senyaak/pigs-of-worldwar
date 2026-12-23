# Vehicles — index

A TANK, CARRY or AMLAUNCH a pig drives: how fast it drives, what its hull is
against the map, how it stands on and leans with the ground, the carrier's
EJECT, what water does to one, and how one is broken. `lib/game/hullBody.ts`,
`lib/game/drive.ts`, `lib/game/battle/hull.ts`; spec `unit/drive.spec.ts`.

- [vehicles/drive.md](vehicles/drive.md) — the walk keys drive the hull: a TANK 32 a frame and a carrier 64, half on water, stopped dead when let go, whole x and z, a leaning hull covers less ground; where a player meets one
- [vehicles/engine-sound.md](vehicles/engine-sound.md) — driving or turning runs `EN_TANK` at the hull, rising for a second and winding down on release; a TANK's or AM_TANK's gun whines on a second loop; the water's edge restarts it with a splash; a wreck silences it
- [vehicles/hull-and-crates.md](vehicles/hull-and-crates.md) — a crate a hull touches is the driving pig's, or blows up with a full kit or the pig elsewhere; a drum always blows up; the blasts
- [vehicles/hull-and-world.md](vehicles/hull-and-world.md) — a hull's one box, turned and leaned with it; a contact takes the frame back, the ground never stops it; a pig, a crate, another vehicle, the RAM
- [vehicles/magazine-and-eject.md](vehicles/magazine-and-eject.md) — a tank's magazine (47 once and 48, or 48 and 49 once), the pig's own 57..59 after it, a carrier's EJECT puts its last passenger out
- [vehicles/set-down-and-lean.md](vehicles/set-down-and-lean.md) — five probes set the hull down on the highest ground, it never falls; four probes lean it; the art drawn at the body, 96 over flat ground
- [vehicles/water.md](vehicles/water.md) — a TANK or a CARRY on water loses a point a frame, the amphibious three are spared, the ground-contact gate
- [vehicles/wreck.md](vehicles/wreck.md) — 150 points, what hurts a hull and what does not, the wreck's bang, its pigs put out, its blast and its one streamer
