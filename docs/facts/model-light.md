# The light on a battle's models

Code: `three/objectLight.ts` (the light), `three/lightNormals.ts` (which way a
normal faces and how long it is), `three/objectMaterial.ts` (how it is drawn).

- `[exe]` **One fixed light shades every model of a battle.** Each corner gets
  a colour from its normal: a cool (136, 147, 167) turned away, a warm
  (249, 215, 167) fully lit, a narrow band between. The colour is blended
  across the face and the texture is multiplied by it, byte by byte (dll
  0x10011600, 0x100082CB..0x10008333; `debrief/token.md` § The light). The light
  comes from above, a little from −x and from +z.
- `[exe]` **The map, the mood, the weather and the ground under a model change
  nothing of it** (`sky/weather-values.md`).
- `[exe]` **A prop's shading is upside down.** This holds for props,
  buildings, vehicles, pickups, projectiles and animals. The original turns
  their vertices over when it makes the object and leaves the normals as they
  were (0x45E3F5, dll 0x1000D1DF..0x1000D237; `objects/prop-light.md`). So a
  roof is in the cool shade, and of a building's walls those toward −x and +z
  are warm.
- `[exe]` **A building is patchy.** About a third of the normals in the maps'
  models are no normals but leftover bytes, and the original lights by them
  (`objects/prop-light.md`, `objects/prop-models.md`). One wall can be warm at
  one corner and cool at the next.
- `[exe]` **A pig is lit from above, the whole body by one bone's turn**, the
  one its model's first normal names, bone 1 in most. An arm or a leg keeps the
  body's shade as it swings (dll 0x100114E0, 0x100114E9..0x100114FF;
  `frontend/overlay-draw.md` § The colour of a corner).
- `[exe]` **A pig's normals count half**, so a corner is fully lit within 72.8°
  of the light and not a prop's 81.5°. The same holds for its hat, what it has
  in its hand and its canopy, each lit by its own bone (dll
  0x1000DBEF..0x1000DC6B).
- `[gap]` **A pig's canopy is lit by the pig's own turn and not its spine's**,
  because it is hung on the pig's mesh (`three/parachute.ts`). Under the canopy
  the spine leans some ten degrees, so a part of the canopy's corners get
  another shade than the original's:
  [#1913](https://github.com/senyaak/pigs-of-worldwar/issues/1913).
- The menus' pig and the model viewer are drawn by the same code. The load
  screen's pig is not lit yet ([load-screen.md](load-screen.md)).
