# The order props are drawn in, and which of two faces in one plane shows

What stands on a map as scenery: the records of its `.POG`, the crates the
battle makes, a mount's barrel and a hidden pig's disguise. How one model's own
faces go among each other is [wall-art.md](wall-art.md).

- `[exe]` **Props are drawn far to near, each model whole.** Once a frame each
  is one node of the library's sort list (0x45E246, `objects/prop-texturing.md`),
  in a bucket eight units deep: the depth along the view of the object's own
  position, its sign dropped, the position and the eye both cut to whole units
  first (`library/coplanar-faces.md` § One model, one entry on the sort list, dll
  0x10008CA0..0x10008D19; 0x45E145..0x45E19A; 0x44E327..0x44E398). The flush
  draws the buckets from the farthest to the nearest
  (`weapons/fire/mark-over-projectile.md` § The order, dll
  0x10003BEF..0x10003C24). It is the position that counts, not the face looked
  at: a long wall whose middle is far is drawn before a roof whose middle is near.

- `[exe]` **Within one bucket the prop made earlier is drawn later.** A node
  goes in at the head of its bucket (dll 0x10008D7D..0x10008D9C), and the props
  are filed in the order of the world's object list (0x44E42B), which only ever
  appends (0x4A7DB0, `effects/child-first-update.md`): the map's records in the
  file's order, a mount's barrel right behind its carrier, then what the battle
  makes in the order it makes it (`objects/load-order.md`).

- `[exe]` **Of two faces in one plane the one drawn later shows.** The depth test
  is less-or-equal (dll 0x1000639B) over 16 bits, a step of 7.6 units
  (`library/coplanar-faces.md` § Depth), so two such faces come to one depth. So
  where two bridge sections, or a wall and a roof, overlap in one plane, the piece
  whose middle is nearer the eye covers the other, and the cover changes hands as
  the camera goes from one side to the other. The two sails of a windmill, the
  big one's `WIN_SH` and `WIN_SV` and the small one's `WIND2H` and `WIND2V`
  ([turning-scenery.md](turning-scenery.md)), stand on one spot, so there the
  record that comes first in the file shows, from everywhere, but through its
  see-through texels.

- `[measured]` **26 of the 61 maps have such a pair**, 65 pairs of records in all:
  `sharingAPlane` in `three/coplanar.ts` over every map's records, the corner
  stones dropped ([wall-art.md](wall-art.md)). Most are `BRIDG_C2` sections; the
  widest are the `WIN_SH` and `WIN_SV` of ROAD and EYRIE, `STW07PPP` against
  `STR06PPP` on MASHED and the `STF03PPP` floor of RIDGE.

- **In the remake**: `three/sortList.ts` keeps the props in the order they were
  made and gives each its place before every view (`renderOrder`, the first key of
  `opaqueOrder` in `three/drawOrder.ts`). The order alone does not settle a shared
  plane here: this depth buffer is 24 bits deep and keeps each triangle's own
  rounding, so with the order alone a seam comes out as a stipple of both faces
  (`[measured]` on RUMBLE's bridge, records 14 and 43, by
  `e2e/002/prop-order-paint.spec.ts` with `LIFT` in `three/planeLift.ts` at 0:
  looked at from over record 14, 248 of 525 pixels show the nearer section, 29
  the farther and the rest a mix; from over record 43, 264 of 492 show the
  farther and none the nearer). So the later drawn of two records that
  share a plane is drawn a hair nearer, less than the original's step
  (`three/planeLift.ts`). Specs `unit/sortList.spec.ts`,
  `unit/coplanar.spec.ts`, `unit/planeLift.spec.ts` and, on the canvas,
  `e2e/002/prop-order-paint.spec.ts`.

- `[gap]` The other models (a mine, a round, an airship, a pig) and the sprites are
  not on this list yet, and an effect's particles have the library's order among
  themselves alone, after every model ([effects.md](effects.md)):
  [#1133](https://github.com/senyaak/pigs-of-worldwar/issues/1133).
