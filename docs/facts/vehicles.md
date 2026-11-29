# Vehicles

A TANK, CARRY or AMLAUNCH a pig drives: what its hull is against the map.
`lib/game/hullBody.ts`, `lib/game/drive.ts`, `lib/game/battle/hull.ts`; spec
`unit/drive.spec.ts`.

A player meets one on three campaign maps: six TANKs on OASIS, two CARRYs on
SNAKE, one AMLAUNCH on BAY (`lib/game/vehicles.ts`, measured over the 61
shipped POGs).

## The hull against the world

- `[exe]` **A hull is one body with one ellipsoid collider, centred on it**
  (`objects/vehicle-collision.md` § The body and its ellipsoid, the per-kind
  resize 0x499CB7..0x499D88). Its semi-axes, in world units, along the hull's
  length / up / across: AMLAUNCH 384 / 192 / 192, AM_TANK 320 / 192 / 192,
  BOAT 512 / 192 / 256, TANK 352 / 192 / 192, CARRY 384 / 192 / 256
  (`HULL_SHAPES`). The remake centres it on the middle of the vehicle's box.

- `[exe]` **Touching anything solid takes the whole frame back**: the move and
  the turn both, with no slide, push or bounce (`objects/vehicle-collision.md`
  § Where it runs, 0x49E7CE and 0x49E82A). So it is the NOSE that meets a
  wall: a TANK driven straight at one stops with its centre 352 short of the
  face, less at most one frame's move, and a hull wedged beside a wall cannot
  swing its nose into it.

- `[exe]` **The ground is not one of the things it touches** (0x49E31B: a
  contact with the landscape only sets a flag). What it does touch, in the
  remake, is the collision world `lib/game/obstacles.ts` builds — the map's
  solid records as boxes, walkways included: the read names bridge and step
  pieces among the solids a hull stops at. A ramp counts as its whole box.

- `[measured]` **No shipped vehicle is parked touching anything**: over all
  61 POGs, each of the 21 vehicle records' ellipsoid, at its own record's
  position and turn, touches no other solid box (a throwaway script over
  `ObstacleField` and `hullTouches`; the nearest, SNAKE's CARRY #27, has 304
  of clear travel behind it).

## Not built yet

- `[gap]` **The hull keeps its parked height while it drives.** The exe sets
  it down every frame on the highest of five ground probes, so it rides over
  any slope and drop and never falls; the remake refuses a drop instead —
  #74.
- `[gap]` **It does not lean with the ground** — #75.
- `[gap]` **Pigs, crates and other hulls are not bodies to it the way the
  exe's are**: a pig does not stop a hull (the ram knocks it from the box
  instead), a crate is not solid at all, and another vehicle is its record's
  box rather than its ellipsoid — #HULL-BODIES.
