# B18. THE LEVEL-2 CLASSES ARE FINISHED — built 2026-09-01, and what is still dead beside them

Play: "давай второй уровень классов доделаем? медик уже вроде как более менее
работает — осталось ещё 3". Counted against `CLASS_KIT` and `attack.ts`'s
ladder, the three were **BOMBARDIER, ENGINEER and SNIPER**, and between them
they wanted exactly **two** skills: **28 MORTAR** and **51 SUICIDE**. The
MEDIC's own pair landed 2026-08-28 and everything else in those four kits was
already built. Both are in now — read first (`weapons/cluster.md`,
`weapons/suicide.md`, `weapons/level2.py` in the disasm repo), then built;
`docs/history/weapons.md` has the session.

**The failure mode they had is worth naming, because one skill still has
it.** A skill with no row in any of the four tables falls through `attack.ts`
to the melee default, which answers `false` for anything without a blade — so
the fire key did NOTHING, spent no round, ended no turn and said nothing. It
was reachable in play: the mortar is in two shipped kits. Nothing in the four
kits is like that any more.

**50 JETPACK** (kits 4, 14, 15, 16) answers now — the ride, the landing and
the canopy are in the engine, and the screen shows the ride in camera mode
0x0A, the pack worn and let go, its exhaust, the let-go puff and the burst's
row 1 ([../facts/weapons/jetpack.md](../facts/weapons/jetpack.md)). What is left
of it is camera mode 2 on the burst — the blast view SUICIDE takes is built
([../facts/camera.md](../facts/camera.md)), the burst's own call of it
(`weapons/jetpack.md`, 0x434E73..0x434EDE) is not (senyaak/pigs-of-worldwar#990)
— and its sounds: E_1000P
on the burst, L_ROC at the take-off and P_CHUTE on the canopy
(senyaak/pigs-of-worldwar#300). The
pack bursts on a box, a building, a vehicle, a crate or a pig in its way now; a blast
setting it off waits on a read (senyaak/pigs-disasm#126), and so does what an
unarmed pack does on meeting a body (senyaak/pigs-disasm#125).

The four burst guns, 8 RIFLE BURST, 9 MACHINE GUN, 10 HEAVY M-GUN and 14 FLAME
THROWER, loose their bursts now
([../facts/weapons/bursts.md](../facts/weapons/bursts.md)), and the gun bench
pins them (`e2e/000/proving-bench-guns.spec.ts`). `18 TRANQUILLISER DART`
freezes the pig it hits now
([../facts/weapons/gas.md](../facts/weapons/gas.md) § 24 FREEZE).

**One thing this left open on purpose.** SUICIDE's camera mode 2 is built
now (senyaak/pigs-of-worldwar#54, [../facts/camera.md](../facts/camera.md));
the AI never picks skill 51: it is kind 0x2000's, which the remake prices as the exe's scorer
does (`lib/game/specialPrice.ts`) but does not ask until SUICIDE's arm
(senyaak/pigs-of-worldwar#976), the walk to the target, is built; on the PC
that walk is refused, so the exe's
computer never blows itself up either (`weapons/suicide.md`).
