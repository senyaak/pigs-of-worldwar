# The exe's defects the remake fixes

The remake is the PC exe one to one ([../fleet/project.md](../fleet/project.md)
§ Sources), with one kind of exception: a defect of the exe itself, where the
exe's own code is written to do a thing and a mistake in it stops it. Such a
defect is fixed, and only on the owner's ruling. Every fix:

- is tagged `[exe-fix]` wherever the behaviour is stated, and listed here;
- cites the disasm note that proves the defect and the address of the mistake;
- is the narrowest change that lets the exe's own code do what it was written
  to do. Everything around it stays the exe's;
- takes every value it needs from the exe too, not from the owner: a field
  the fix reaches before the exe writes it gets the value its readers and
  writers name, read from every one of them (the owner's ruling of
  2026-12-04, first applied by senyaak/pigs-disasm#277 for #437's two early
  reads).

An `[exe-fix]` is not a departure and not an open question: it is not
"corrected" back to the exe, and it is not widened into a redesign.

## The fixes

- **The computer walks.** `[exe-fix]` On the PC release a computer pig never
  walks on its own: every walk goes through the clamp 0x44A170, which keeps
  the goal inside the map, and then through the path search's bounds test
  0x461AD8..0x461B0F, which refuses every goal inside the map, so the search
  never runs, the walk 0x444920 fails on its first step, and the pig fires
  from where it stands or drops its plan (`ai/walk.md` § The refusal;
  `ai/walk-goals.py`: all 3028 opening walks of the 61 maps refused). The
  rest of the walk is whole in the exe. The remake builds that walk with the
  test the right way round. The owner's ruling, 2026-12-01: «Чини».
  Built in `lib/game/pathSearch.ts` (`passesBounds`, marked
  `// exe-fix: ai/walk.md § The refusal, 0x461AD8..0x461B0F`), pinned by
  `unit/pathSearch.spec.ts`; the walk it lets run is
  [computer-walk.md](computer-walk.md).

  The walk it lets run reads two fields the exe never writes before it reads
  them: on the PC its walk is refused first, so nothing shows. Each gets the
  value its reader and its writers name (senyaak/pigs-disasm#277,
  `ai/walk-state.md` § What the two early reads expect):
  - `[ai+0x116]`, the bearing the side last aimed on, before the side's
    first aim of the battle: the bearing from the pig to its target in the
    solver's measure, what the aim stores once it runs, without its error
    (0x448598; `lib/game/shotWalk.ts`, `shotPoint`);
  - `[pig+0x80]`, the pig this one last dealt with, before its first write:
    0, the exe's own "no one" (0x447C3C; `lib/game/walkMemory.ts`,
    `dealtBy`).

  Pinned by `unit/shotWalk.spec.ts` and `unit/grunt.spec.ts`.
