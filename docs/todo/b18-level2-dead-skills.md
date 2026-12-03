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
the canopy are in the engine
([../facts/weapons/jetpack.md](../facts/weapons/jetpack.md)) — and what is left
of it is what the SCREEN shows: camera mode **0x0A** (5000 at 45° above and 45°
round, `three/chase.ts`) on the pig for the ride and mode 2 on the burst; the
pack drawn once it is let go, with the rocket's trail (effect 0x14), and the
parented exhaust (0x21); the launch puff (effect 6); the burst's own effect
0x52 (parameter row 1) and E_1000P; L_ROC at the take-off and P_CHUTE on the
canopy; and a paint check with the rider in view (`weapons/jetpack.md`). The
pack bursts on a box, a building, a vehicle, a crate or a pig in its way now; a blast
setting it off waits on a read (senyaak/pigs-disasm#126), and so does what an
unarmed pack does on meeting a body (senyaak/pigs-disasm#125). What a doused
pilot may do once ashore waits on two reads (senyaak/pigs-disasm#TODO-press-flag,
senyaak/pigs-disasm#TODO-second-use).

The four burst guns, 8 RIFLE BURST, 9 MACHINE GUN, 10 HEAVY M-GUN and 14 FLAME
THROWER, loose their bursts now
([../facts/weapons/bursts.md](../facts/weapons/bursts.md)), and the gun bench
pins them (`e2e/000/proving-bench-guns.spec.ts`). `18 TRANQUILLISER DART` flies
and hurts like a rifle round with no tranquillising behind it — there is no stun
status in the engine, only `poison.ts`.

**Two things this left open on purpose.** SUICIDE's camera mode **2** (7500,
level) is still not built, so blowing yourself up moves nothing but the shake —
one row of `chase.ts`'s table the day it is wanted. And the AI never picks
skill 51: `evaluate.ts` prices guns, lobs and blades, and what a machine pig
should be willing to spend itself FOR is a rule nobody has given.
