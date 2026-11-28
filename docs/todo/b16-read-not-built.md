# B16. READ AND NOT BUILT — a family that changed shape — 2026-08-31

All of it came out of the same session as B14/B15. Each is READ; none is guessed;
none is built.

**40 ARTILLERY CLUSTER is not the job it looked like.** `weapons/cluster.md`
was read whole this session and its skim corrected three times over. The one
that matters for planning: **the artillery cluster's five children are the
MINE-LAYING projectile** (id 426, kind 38, the one skills 35/36 use) — so the
skill is a 25-point blast plus a five-mine minefield, not a second bomblet
scatter. Building it means laying mines from the air, which is `mines.ts` work,
not another twenty lines in `lobs.ts`.

**The question that used to sit here is ANSWERED and is not a question**
(2026-08-31): a minefield the enemy did not place is exactly what the original
drops, so that is what this drops. "Очевидно что как в оригинале — как можно по
другому?" Nothing to weigh next time it comes up. `[play]`

**What it is actually blocked on is the ARTILLERY, which does not exist here at
all.** No pig can hold skill 40: the whole family 39–44 (`artrang`, `cluster`,
`artgas`, `artrain`, `art1000`, `artshoc`) is absent from `CLASS_KIT`
(lib/game/kits.ts), and nothing in `lib/game/` delivers a called-in shell —
there is no off-map arrival, no aiming for one, no shell. The poison note above
already says as much for its sibling ("Skill 41 GAS SHELL … lands with the
artillery, whenever that is"). So the cluster's five mines are twenty lines
sitting behind a subsystem, and the subsystem is the job. Every number for the
shell itself is in `cluster.md`.

**CORRECTED 2026-09-15 — the subsystem is the BIG_GUN, and it is the
pillbox's design, not a new one.** `weapons/artillery.md` in the disasm repo,
read whole. There is no off-map arrival and no bombardier: skills 39..44 are
the six shells a BIG_GUN building carries in its own magazine (`[bld+0x84]`,
six 12-byte slots — 39 LONG RANGE SHELL ×3 and one each of 40 MINE SHELL, 41
GAS SHELL, 42 FIRE RAIN SHELL, 43 1000 LBS SHELL, 44 SHOCK SHELL), the
inventory menu lists the gun's magazine ahead of the pig's kit while it sits
inside (skill 61), the shot decrements the GUN's slot, the aim is the barrel's
`[bld+0xE2]` (level to 45° up, with the ordinary power gauge), and the shell
leaves from the barrel's tip, 819 units down BIGBAR's local x. Eighteen guns
stand on twelve shipped maps (ARTGUN 4, BHILL/GUNS/ICE/KEEP/MEDIX 2, one on
each generator template). So the build is: the building's magazine and the
menu merge, the barrel as the muzzle, and six lob rows — the `mines.ts` work
for 40 and the gas stream for 41 are already read, and 42 is the fire-rain
droplet `fire.md` has had since 2026-08-24. No class ever holds these skills
and no shipped crate carries them; `CLASS_KIT` is right to leave them out.

The AIRBURST pair is closer to buildable and bigger than it read: both are
**CONTACT, not timed** (the constructor's state machine, 0x43200C — the fuse of
125 in their rows has no reader), 31 scatters five 20-point sub-shells off a
40-point blast, and 32 fires **two whole airburst shells 180° apart** off its
own 50-point one — 330 on one body, twelve detonations. Every number is in
`cluster.md`; what is NOT decoded there is effect parameter rows 1, 3 and 14.
