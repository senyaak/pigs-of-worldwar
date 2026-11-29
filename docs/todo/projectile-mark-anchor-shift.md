# THE MARK'S ANCHOR: the half-width shift along world −x

Left out by senyaak/pigs-of-worldwar#269, built in senyaak/pigs-of-worldwar#352
([../facts/weapons/projectile-mark.md](../facts/weapons/projectile-mark.md)).
Before the dll projects the mark, the exe's alignment moves its anchor by half
the glyph's width in WORLD units along world −x
(`weapons/fire/mark-over-projectile.md` § Where the anchor is, before the dll
sees it): 2 for the "!", 2 to 4 for a digit. The remake anchors the mark at
the point 100 units over the projectile with no shift
(`three/projectileMarks.ts`), so it sits those few units along world +x of
where the exe puts it.

Built when the anchor takes the shift, in the remake's units, with a spec that
cites the note.
