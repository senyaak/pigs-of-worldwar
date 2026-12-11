# A wall piece and its corner stones

What a map's wall model is made of, and how its joints are drawn. Measured with
one-off scripts over `Maps/CAMP.POG`, `CAMP.MAD` and `camp.mtd`, the survey over
every shipped map's `.POG`, `.MAD` and `.mtd`. The paint check is
`e2e/002/seams.spec.ts`; the rule is `lib/game/buildingSets.ts`.

- `[measured]` **A wall piece does not overlap its neighbour.** Its outer face runs
  exactly to the joint, and its ends are mitred inward: STW07PWW's outer face ends
  at x = −8704 and STW04_W_'s begins there. Round a corner the two mitres lie in
  one plane, inside the wall, where no eye reaches. The 64 units by which two
  pieces' bounding boxes overlap are not wall: they are the flank of the stones
  below.

- `[measured]` **Each end of a wall piece carries CORNER STONES in the art**, a
  second quad on the wall's own outer plane, overlapping it. On the house they are
  `ST018` and `ST019`, 12×30 texels over 192×512 units. Their keyed texels leave 6
  opaque columns (`....######..` and its mirror), lying over the wall's last 96
  units; the flank hangs past the wall's end. The other wall families do the same
  with `BRIC018`/`019`, `MET018`/`019`, `MET006`/`007`, `MET_1000`/`1001`,
  `MET_2000`/`2002` and `W1018`/`019`.

- `[exe]` **The PC original never draws them.** A placed object whose name-table
  index is 0xAD..0x17B — `STF01PPP` to `W1W07PWW`, the ST, BR, M1, SN, CA and W1
  building sets — is built with a flag under which every face whose texture is
  see-through gets the texture −1, and the draw skips such a face
  (`objects/prop-texturing.md` § The building sets never draw a see-through face:
  0x45DF70..0x45DF81, pushed at 0x45E3F1 / 0x45E4A6; dll 0x10012E4B, 0x10012EA3;
  skipped at dll 0x1000D5B9, 0x1000D5EC). A texture is see-through when a texel
  uses a colour that is 0 once its semi-transparency bit is off (dll 0x1001350E,
  `objects/prop-keyed-faces.py`; `hasKeyColour`, `lib/formats/tim.ts`).
  `[measured]` over all 61 maps, by that script and by the remake's own readers
  alike: 31 models in the range have such faces, placed by 189 records, and every
  one loses exactly its two corner-stone groups; no wall body is lost. Out of the
  range 50 models keep theirs — trees, bushes, grass, barbed wire, crates, tents,
  vehicles. So a wall piece shows its own texture to its mitred end, with nothing
  laid over it.

- `[measured]` **A keyed group painted on an opaque one of its own model is in the
  art of those 31 names only**: the remake's survey over every model of every
  `.MAD` in the installation, maps and `Chars/` alike, finds no other, and none at
  all once the building sets' see-through groups are left out. So nothing drawn
  has a painted layer to settle, and no group is given a depth bias for one.

- `[measured]` **Two other kinds of group share a plane and overlap.** Opaque on
  opaque: 18 of the 673 models the shipped maps place, counting a model once per
  map, or 3 of 142 names (`TANK`, `BIG_GUN`, `SWILL2`). Keyed on keyed: 116 of the
  673, or 10 of the 142 (`BUSH2`, `BUSH2H`, `TREEG`, `TREEGH`, `TREEGH1`, `TREEGH2`,
  `TREEPH`, `TREEPH1`, `TREEPH2`, `TREEW`). No group gets a bias: on OASIS's `TANK`,
  a bias of `TANK1011` over `TANK1001` turns the ends of the tracks from a light
  riveted plate with stipple at its edges to a dark face all over, 1 to 5100 pixels
  across 8 views.

- `[exe]` **Faces are one-sided.** The library sets its cull mode to
  counter-clockwise once at start-up and nothing changes it (`library/coplanar-faces.md`
  § Culling, `_d3d.dll` 0x10006404), so a face shows only from the side −n points
  to, n worked on the file's own corners in the file's own order, and is never drawn
  from behind. Every opaque-on-opaque and keyed-on-keyed pair above that is wound
  opposite ways is the two sides of one card, on the same corners, so one shows from
  each side and the two never fight: the `TANK`'s track ends show the light
  `TANK1001` from outside and the dark `TANK1011` only from between plate and hull;
  TREEG's first card shows `TREE1B` from −z and `TREE1A` from +z. The pairs wound
  the same way, `BIG_GUN`'s and `SWILL2`'s seams, overlap by a sliver one unit wide.
  `three/modelMesh.ts` draws every model's faces three's front side only, which is
  that side: `lib/formats/model.ts` stores each face reversed and the scene turns,
  never mirrors. `[measured]` `unit/modelSides.spec.ts` on a card built to order;
  `e2e/000/model-sides.spec.ts` on OASIS's `TANK` and BAY's `TREEG`.

- `[exe]` **A model's texture is sampled bilinearly, both ways, with no mip
  levels.** The library sets one filter state for everything it draws:
  MAGFILTER and MINFILTER once each, both LINEAR, at start-up only, and
  MIPFILTER never (`objects/prop-texturing.md` § The states it is drawn under,
  dll 0x10006521, 0x10006535, in dll 0x10006380). So a prop, a pig or a face
  alternate seen close up shades smoothly from texel to texel, never in blocks.
  `modelMap` in `three/modelMesh.ts`, the face alternates' upload too
  (`three/faces.ts`). The remake magnified NEAREST until #353.

- `[exe]` **A see-through texel is cut once its smoothed alpha is under 8 of
  255, and blended above it.** The alpha test is on with ALPHAREF 8 and
  ALPHAFUNC GREATEREQUAL (dll 0x10006547, 0x10006556, 0x10006565), a key-colour
  texel being uploaded with alpha 0 (`library/notes.md` § Sprite TIM
  transparency); the object arm of the flush turns ALPHABLENDENABLE on (dll
  0x10004831) and sets no factors, so the device's start-up SRCALPHA /
  INVSRCALPHA stand (dll 0x100063E6, 0x100063F5); Z writes stay on
  (`library/coplanar-faces.md`, dll 0x1000638C). So a fir's leaves, grass and
  barbed wire end in a soft edge that fades into what is behind, not a stepped
  one. `ALPHA_CUT` and `textureMaterial` in `three/modelMesh.ts`: a material
  whose texture has a texel of alpha 0 is blended (`BLEND_IN_PLACE`,
  `three/drawOrder.ts`); an opaque texture blends to itself and is not
  blended. Specs `unit/modelFilter.spec.ts` and
  `e2e/002/model-filter-paint.spec.ts` (a wall texel edge of CAMP's house is a
  ramp on the canvas; a fir's leaf edge fades into what is behind it, still
  there past the half). The remake cut at alpha 0.5, unblended, until #353.
  Still open in the note: what puts SRCALPHA back if a kind-3 entry's ONE /
  ONE (dll 0x10003FB3) is the last blend set before an object; the remake
  blends every object by the start-up pair.

- `[exe]` **The order they are drawn in: one model whole, its keyed faces
  after its own opaque ones, and the models, sprites and particles far to
  near among each other.** `afDrawObj` draws every opaque page of the model,
  then every keyed page (`library/coplanar-faces.md` § The order `afDrawObj`
  draws one model's faces, dll 0x1000D6C7..0x1000D72E, 0x1000D730..0x1000D797);
  each model is one node of the sort list, in the bucket of its depth
  (dll 0x10008CA0), and the flush walks the buckets far to near after the
  water grid and the landscape (`weapons/fire/mark-over-projectile.md` § The
  order, dll 0x10003BEF..0x10003C24; `water/drawing.md` § What the water
  hides). So smoke, a flame or a ring in front of a fir is drawn after the fir
  and lands on it.

- `[gap]` **The remake's order, not the exe's**, owned by
  [#1133](https://github.com/senyaak/pigs-of-worldwar/issues/1133), which
  builds the far-to-near order above: every model's faces are drawn in
  three's opaque pass, the see-through ones blended there, and in the map's
  record order for the props (the fixed order of `three/props.ts`); within
  one record its see-through faces after its opaque ones (`opaqueOrder` in
  `three/drawOrder.ts`, on the battle's renderer, `three/scene.ts`). What is
  blended and writes no depth — the water sheet, the effects' puffs, rings and
  trails — is drawn after all of it, in three's transparent pass, so it lands
  over a fir in front of which it stands, as in the original, and under the
  water a see-through face is tinted as the ground is. Where the two orders
  part: the original draws a nearer model's soft edge over a farther model or
  puff already down; the remake draws records in map order and puffs last, so
  a farther record drawn after a nearer one, or a puff behind a fir, is cut
  where the nearer soft edge wrote its depth (alpha 8/255 and up), and what
  was drawn before shows there instead. Specs `unit/drawOrder.spec.ts` (three's own
  render list) and `e2e/002/model-filter-paint.spec.ts` R3 (a fire-rain
  flame in front of a CAMP fir is drawn on it) and R4 (a fir stood in CAMP's
  pond is tinted under the surface); before round 1 of #353 a fir's blended
  faces were sorted after the water and the effects and covered them.

- `[play]` "Всё ещё текстуры странно себя ведут на стыках дома." **It was the
  stones against their OWN wall**, two triangles in one plane each rounding its own
  depth at a pixel, so the wall's stone came through the corner stones in stripes
  and stipple that moved with the camera. The stones being faces the original never
  draws, there is nothing left at a joint to fight. `[measured]` on the canvas, in
  the paint check's four looks at the joints: of the 1099 spots where the stones
  would lie over their wall, all 1099 show the wall (789 showed the stones while
  they were drawn); of the 252 spots of the fin over the next piece's wall, seen
  from close by, all 252 show that wall (126 showed the stones).

- `[measured]` **The two earlier suspects were measured and are not it.** Swapping
  every record's draw order moved 2 to 235 pixels, all of them the stones' fin
  below, and the order is fixed for good, so nothing moves in play. Turning off
  minification's filtering moves no pixel at a joint: the change is on the wall tops,
  seen edge-on, and at close range it is 0 or 1 pixels. There is no atlas for a UV
  edge to bleed across here either: each TIM is its own texture, clamped.

- `[exe]` **The fin was the stones, not the half texel.** Drawn, the stones
  reached about 3 units past the wall's end, a fin 1 to 2 pixels wide up the
  wall's full height: 11 texels' worth of UV spread over the 192-unit quad put the
  opaque column 61 units along it, and the wall ends at 64. The half texel that
  does it is the original's own — a UV byte lands on its texel's centre,
  `(u + X)/256 + 1/512` (`objects/prop-texturing.md` § The UV, dll 0x10008282,
  0x10008862) — and stays in `three/modelMesh.ts`. The original simply never draws
  the stones, so there is no fin.
