# Roadmap: rc1, mods, rc2

The owner's order of work, 2026-12-04.

1. **rc1 is the PC exe one to one.** Everything is built from the exe, scope
   included ([fleet/project.md](fleet/project.md) § Sources). The exe's own
   defects are part of it: each is built as the exe has it, and listed in
   [facts/exe-fixes.md](facts/exe-fixes.md) for later. The core carries no
   fix of the exe.
2. **Then modding.** The core learns to load changes on top of itself: mods,
   and patches. The menus' mouse comes back then, as a mod: until rc1 the
   menus are keyboard and pad, as the exe's are (the owner, 2026-12-13).
   Everything else the owner asked for and the exe does not do comes back the
   same way: [wishes.md](wishes.md) lists it.
3. **rc2 fixes the exe's defects as patches over the core**, one patch per
   entry of [facts/exe-fixes.md](facts/exe-fixes.md), and carries the owner's
   own changes to the game, made after he plays rc1. The core underneath stays
   the exe's.

Until a patch can be loaded as a mod, a fix that is already written lives in
the code switched off: the core runs without it, and a spec that needs it
switches it on.
