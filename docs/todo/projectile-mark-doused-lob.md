# A DOUSED LOB'S MARK: does the countdown go on under the water?

Left open by senyaak/pigs-of-worldwar#269, read in senyaak/pigs-disasm#166
([../facts/weapons/projectile-mark.md](../facts/weapons/projectile-mark.md)).
The exe prints the countdown over a projectile in state 1 and asks nothing
else (`weapons/fire/mark-over-projectile.md`, 0x45E281..0x45E290); its douse
(`weapons/fire/water-douse.md`, 0x437D34..0x437D5D) sets the quiet flag and
the sink counter and takes the body out of the world, and the sink lowers it
for 25 frames (0x435F8E..0x435FF0). Whether a doused lob is still in state 1
while it sinks, so that its countdown keeps counting under the water, is not
read.

The remake's douse stops the fuse (`lib/game/lobs.ts`), so a doused lob shows
no mark. The reading decides whether that stays or the figure goes on over
the sinking lob until it is finished.
