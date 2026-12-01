# THE SHADOW UNDER A PIG, A PICKUP OR A PROJECTILE

Left open by senyaak/pigs-of-worldwar#289, which built a laid mine's
`WE_APMIN` model ([../facts/terrain.md](../facts/terrain.md)). The exe lays a
shadow under the laid mine while it is not sinking
(`weapons/laid-mine-draw.md`, 0x45E343..0x45E38C), and the same routine,
0x44EBA0, draws it under a pig (`Pig::Draw` 0x440A20) and a pickup: expltims
entry 15, `Shad_org`, cut at tile edges and laid with `PlacePolyInWorld`
(`library/notes.md`, the 2D/HUD frame table). The remake draws no shadow under
anything.

Not read yet: what size each caller passes, how the cut at tile edges and
the placing on the ground go, and how it is blended. The reading comes before
the build, which then gives all three of them their shadow at once.
