---
owner: senyaak
base: master
repos: [senyaak/pigs-of-worldwar, senyaak/pigs-disasm]
kinds: [read, build, test, bug]
models: opus
queued: [playwright test --project=e2e => npm run e2e:locked -- <specs>, playwright test e2e/* => npm run e2e:locked -- <specs>, npm run test:e2e => npm run e2e:locked -- <specs>, npm run test:all => npm run e2e:locked -- <specs>]
---

# This project's fleet

What the shared roles in `.claude/agents/` and `.claude/fleet/` need to know
about the Hogs of War remake. They cite it as `project.md § <section>`. The
shared part is a pinned version of `senyaak/claude-fleet`
([../../.claude/fleet/README.md](../../.claude/fleet/README.md)); this file is
the project's own.

Two facts shape everything below:

- **The original game is only on this machine.** The exe the readers
  disassemble and the installation the e2e suite runs against cannot go to a
  cloud session, so every session is LOCAL, and CI can only run the half of
  the suite that needs no game.
- **The remake is public and the reading is private.** Whatever is read out
  of the exe is discussed and written on the private side.

## Owner

`senyaak`. Only that account's issues, PRs, comments and labels count.

## Repos

| | `senyaak/pigs-disasm` (private) | `senyaak/pigs-of-worldwar` (public) |
| - | - | - |
| issues | `read`, `needs-owner` | `build`, `test`, `bug`, `fleet-process` |
| pull requests | notes | code, docs |
| may contain | anything read out of the exe: listings, pseudocode, the reasoning | behaviour in words, the numbers the code needs, citations (a disasm path and an address), at most one instruction quoted as evidence |

- A `needs-owner` question goes in `senyaak/pigs-disasm`, from its template
  `.github/ISSUE_TEMPLATE/needs-owner.md`. A question about how the original
  behaves is never one: it is a `read` (§ Sources).
- A dependency across the two is written in full, `senyaak/pigs-disasm#12`,
  so it links. Work that spans both has one PR in each, the code PR saying
  `Pairs with senyaak/pigs-disasm#<n>`.
- **Nothing read out of the exe goes to the public repo** beyond the right
  column: not in code, docs, PR bodies, reviews, comments or commit messages.
  A listing or pseudocode in a public PR is a defect. `npm run listings`
  (`scripts/listings.mjs`) fails on one in a comment under `src/`, `e2e/`
  and `unit/`: two or more consecutive comment lines that begin with an
  exe address, or a fenced block holding such a line. None is allowed:
  pseudocode with no address, which the guard cannot see, is under the same
  rule, and is written as words and citations too.

## Kinds

| kind | taken by | repo |
| - | - | - |
| `read` — the exe is read and a note written; no remake code | `reader`, this project's own role ([../../.claude/agents/reader.md](../../.claude/agents/reader.md)) | `senyaak/pigs-disasm` |
| `build` — remake code from notes that already exist | `developer` | `senyaak/pigs-of-worldwar` |
| `test` — specs only | `developer` | `senyaak/pigs-of-worldwar` |
| `bug` — a reported misbehaviour, diagnosed before it is fixed | `developer` | `senyaak/pigs-of-worldwar` |

**There is no `spec` kind here until rc1**, so no architect: the exe is the
spec, and its notes in the disasm repo say how each mechanism works. The planner
writes an issue's requirements from them.

Issue titles are `[<area>] <what>` — `[weapons] 31 AIRBURST`, `[read] who
sends the ambient airship`. In an issue, "what the user sees" is what the
PLAYER sees.

**A `read` issue is a routine, not a question.** It names the routine (or a
few that work together) by address, with the questions that led there as its
acceptance; the reader reads the routine whole
([reader.md](../../.claude/agents/reader.md) § Reading). A question about a
routine already read whole is answered from its note, not filed again.

## Sources

**The original is the spec, and every behaviour cites where it was read.**

- `[exe]` — a disasm note and an exe address: `weapons/gas.md`, 0x432d83.
  Bare paths of that form are in the disasm repo, never in this tree.
- `[measured]` — the script that measured the game's files.
- `[play]` — play's own words, quoted in a `docs/facts/` file or a
  `needs-owner` issue.

What the exe gives is what the PLAYER SEES; how the remake produces it is the
developer's to design, inside the code's domains
([../facts/code-layout.md](../facts/code-layout.md)).

**Search the disasm notes first** — grep the whole disasm repo for the
address, the skill, the name — before reading the exe, and before saying
anything is not there. **"I could not find it" is never "it is not there"**
([../../CLAUDE.md](../../CLAUDE.md)).

**A missing source** is established by reading the exe with `python
tools/xdis.py` in the disasm worktree, under the reader's rules
([reader.md](../../.claude/agents/reader.md) § Reading and § Writing the
note): a small read (one routine, a table, an arm or two) as a disasm PR
beside the code PR, on the same branch name; a bigger one as a `read` issue
the build depends on.

**In code and specs**: a spec asserting an exe number says where it was read,
in a comment beside the assertion — `// exe: weapons/gas.md, 0x432d83 — the
pop at half volume`. A `[CHECK — remake]` invention is not allowed in new
work; an existing `[deliberate]` or `[CHECK — remake]` built on is re-read
first, because most of them turned out to be misreadings.

**Until rc1, the exe answers everything.** The remake is built from the exe
first, all of it; rc1 is cut when that is done, and only then does the owner
play it and say where it departs ([../roadmap.md](../roadmap.md): rc1, then
modding, then rc2's patches). Until then, in fleet work:

- A question about how the original behaves, looks or sounds is a `read`
  issue, never a `needs-owner` one. A reading that is hard or ambiguous gets
  more reading, not the owner's memory.
- Where the exe contradicts a `[play]` ruling, the exe wins: the build follows
  it and the `[play]` line is replaced by the reading. A screenshot or a
  memory may be of another platform, such as the PS1; the PC exe is the spec.
- **What the owner asked for is never lost.** A PR that removes or switches
  off such a thing adds its line to [../wishes.md](../wishes.md), the list of
  mods for after rc1. A new wish the exe has nothing for is a line there too,
  not an rc1 issue.
- "Follow the exe or keep ours?" is never a question: follow the exe.
- Scope is the exe's too. What the exe does is built the way it does it, and
  what it does not do is not built. A remake departure already on master — a
  play-only factor (as `WALK_SCALE` was, until #388 removed it), an input or
  a screen the exe lacks — is removed; a feature the exe has, such as a pad's
  analog steering, is built. Neither is put to the owner.
- The enemy AI is read from the exe like the rest: [../ai.md](../ai.md)'s
  "our own brain" waits until after rc1.
- A defect of the exe itself — its own code written to do a thing and a
  mistake stopping it — is built as the exe has it, in the core and in rc1,
  and listed in [../facts/exe-fixes.md](../facts/exe-fixes.md). It is fixed
  after rc1, as a patch over the core, never in the core
  ([../roadmap.md](../roadmap.md)). A defect is not put to the owner.
- A fix that is already written stays in the code switched off, the first
  patch: the core runs without it.
- `needs-owner` is left for what no source holds: what the remake does where
  the original has nothing.

This replaces, for fleet work until rc1, the line in
[../../CLAUDE.md](../../CLAUDE.md) that play's memory beats an ambiguous
reading.

**Reachable before it is worked.** Before a skill or feature is read or built,
show that a player can meet it in the shipped game, and cite where in the
issue's `## Source`:

- a skill: a class kit holds it (`lib/game/kits.ts`), a crate on one of the 61
  shipped maps gives it, or a drop table does;
- a feature: a map, a script or a menu reaches it.

A subject nothing yet shows reachable waits on that measurement (`blocked`). A
subject the measurement finds nowhere is not worked: the planner lists it for
the owner at the end of the run, and the fleet does not close it.

## Decisions

An owner answer becomes a `[play]` statement in the `docs/facts/` file that
owns the subject, with the owner's words quoted. The issue is private, so it
is cited by number only, and no exe reading goes into the public file.

## Work list

[../todo.md](../todo.md) and one file per item under [../todo/](../todo/).
The issue links the item's file. Finishing an item deletes its file and its
index line in the same change; finishing part of it rewrites the file to what
is still open and updates the index line. An item cut into several issues
loses its file with the last of them.

The files under `docs/todo/play/` are the owner's to walk; they are never
issues.

## Order of work

**Only rc1, until it is cut** (the owner, 22 Dec 2026: "right now we have only 1
task: FINISH rc1"). This goes before every other rule on what to take:

- An issue is filed as `ready` and taken only when it brings the game closer to
  the exe: something the exe does and the remake does not, or does differently.
- Speed, refactors, splitting docs or modules, tidier or stricter tests, test
  tooling, checks and guards wait. Such an issue carries `after-rc1` and never
  `ready`.
- A red test is rc1 work when it may show a defect of the game. One that is red
  because of the test itself is `after-rc1`.

The owner's order, until the owner changes it:

0. The housekeeping item
   [disasm-notes-cleanup.md](../todo/disasm-notes-cleanup.md), because a
   reader in a note past 500 lines collides with every other reader in it. It
   may run alongside the proving ground's reads and builds.
1. The proving ground ([proving-ground.md](../facts/proving-ground.md)) — it is
   where everything after it gets tested.
2. What the campaign meets, in campaign order: a weapon, building or vehicle a
   player can reach on an early map comes before one reached late.
3. Then skirmish, then what the campaign never shows.

Within that, reads before the builds that need them.

## Hot files

- **Indexes, one entry per line, sorted:** [../todo.md](../todo.md), the
  indexes under [../facts/](../facts/README.md) and
  [../history/](../history/README.md), and the disasm repo's `README.md`.
- **The frame orders:** the engine's battle loop (`lib/game/battle.ts`), the
  scene's (`three/battle.ts`), the battle view (`ui/battle.ts`) and the
  dashboard (`ui/hud.ts`) each keep only their ORDER and wiring; the work is
  in the folder beside each. A change adds or edits a module there and
  touches the order by one line, so two issues editing the same order file
  are chained.

## Build rules

- **Engine rules go in `lib/game`, pure and headless**, tested in `unit/`; the
  domains are checked by `npm run boundaries`.
- **Never `Math.random` in `lib/game`**: the battle's seeded stream.
- **A spec opens the app only for what is drawn**: a change of the picture gets
  one short paint check on the canvas, not on a debug read. Behaviour and keys
  are tested with no window ([../testing.md](../testing.md) § A window only for
  the picture).
- **Until rc1 the menus are keyboard and pad**, as the exe's are: no new mouse
  work, and no question of how the mouse should do something. The pointer
  already written is switched off and comes back as a mod after rc1
  ([../roadmap.md](../roadmap.md)).
- **Failure reporters** (`.claude/rules/failures.md`,
  [../facts/failures.md](../facts/failures.md)): the renderer's is
  `reportFailure` in `src/renderer/src/failures/report.ts`, the main process's
  is `reportFailure` in `src/main/failures.ts`. `lib/` has no reporter and no
  I/O: a catch in it throws, returns the error as a value, or is marked. The
  AI's process has no catch yet. `Refusal` and `UnknownFailure` are in
  `src/lib/failures.ts`.
- `CHANGELOG.md` is written when a version is cut ([../release.md](../release.md)),
  never by a PR.

## Skills

The repo enables the plugin `senyaak-skills` (`.claude/settings.json`; its
source is `senyaak/claude-skills`). A skill is loaded with the Skill tool, by
its full name:

- `senyaak-skills:ui-testing` — before an e2e or UI spec is written, fixed or
  reviewed ([../testing.md](../testing.md)).
- `senyaak-skills:spec-writing` — when behaviour is written as numbered
  requirements with WHEN/THEN scenarios, an issue's `R<n>` lines included, for
  what the role's own format leaves open.
- `senyaak-skills:game-feel` — not before rc1. It is no source: the exe decides
  feel, numbers and timing (§ Sources).

**A rule of this repo wins over a skill**: this file, `CLAUDE.md`,
`.claude/rules/`, the role files and the docs.

## Docs

1. A fact the change establishes goes into the `docs/facts/` file that owns
   its subject, tagged with how it is known and where; a new subject is a new
   facts file plus one line in [../facts/README.md](../facts/README.md).
2. The issue's work-list file is deleted or rewritten (§ Work list).
3. Nothing is appended to `docs/history/`. The PR body is the record.
4. The doc rule, `.claude/rules/docs.md`: one subject per file, or an index.

## Verify

Each to its own log, then read the log:

```bash
npm run verify > _tmp/verify.log 2>&1
npm run test:unit > _tmp/unit.log 2>&1
npm run build > _tmp/build.log 2>&1
npm run e2e:locked -- <each e2e spec the change touches or adds> > _tmp/e2e.log 2>&1
```

The last line is left out when the change draws nothing new and touches no e2e
spec.

- **`verify` is the six quick checks side by side** (`scripts/verify.mjs`):
  `boundaries`, `catches`, `listings`, `links`, `typecheck` and `waits`, each
  also a script of its own.
- **`git push` runs `verify` by itself** (`.githooks/pre-push`), over the last
  commit it would publish and not over the working tree, and `listings` over
  every commit it would publish. When one fails nothing is pushed: fix it,
  commit, push again. A listing is different: a commit on top leaves it in the
  history, so the unpublished commit that brought it is redone without it.
  `npm install` and `npm ci` switch the hook on for the clone and every
  worktree of it.
- **No auto-fix step here**: the repo has no eslint config, so the
  `eslint --fix` of `.claude/rules/running-tests.md` is skipped and the
  checks above start with `verify`.
- **e2e runs one at a time on the whole machine**: `npm run e2e:locked`
  takes a lock in the game folder that every slot shares and waits inside
  Node while another slot holds it. **The line is first come, first served**,
  and the waiting line of the log says the run's place in it; a waiter that is
  gone holds nobody up, and a slot whose branch still has the script from
  before #1542 waits for the same lock but keeps no order.
  Run it with `run_in_background`. A session reads its log when notified; a
  subagent looks at the log at least every four minutes, in the line too
  (`.claude/fleet/guard.md` § Waiting in a subagent). Never
  `npx playwright test --project=e2e` directly.
  Every argument after `--` reaches Playwright whole, with no shell between
  (`scripts/playwright.mjs`), so `-g "a|b"` or a title with spaces works.
  Playwright does not build, so the build line comes first. The e2e run needs
  the installed game, which is `..` from the worktree.
- **Any e2e spec runs alone.** `e2e/setup.ts` tells the app where the game is
  before every run, so `e2e/000/foundation.spec.ts` is not put in front of
  other specs: it runs when the app's start, the welcome screen or the archive
  list changed.
- **A test has three minutes at most**, and 30 seconds unless it sets more
  (`playwright.config.ts`). Long on purpose, each with its own limit in the
  spec:
  - `e2e/002/campaign-lap.spec.ts`: 5 minutes for R1 R2, 4 for R6;
  - `e2e/002/first-award.spec.ts` and `e2e/002/skip-ladder.spec.ts`: 4 minutes;
  - `e2e/harness.spec.ts`, the planted failures: 3.5 minutes;
  - `e2e/002/machine-soak.spec.ts`: 5.5 minutes for each map and seed;
  - `e2e/002/load-blocks.spec.ts`: 30 seconds a load, so past three minutes only
    with a `POW_LOADS` over 6.
- **One run with a window for each check**: the developer runs all the e2e specs
  of the change in one command at the end of the work, the reviewer once a
  round. After that only a test that failed runs again. The one run beside it
  is the red one, when what is broken on purpose is the picture; behaviour and
  keys are seen red with no window.
- **A spec file that calls `launchApp` itself does not run**, unless the change
  is to that file's own subject ([../testing.md](../testing.md) § A window only
  for the picture).
- **Each spec runs once to be seen red and once green at the end**, by the
  developer and again by the reviewer: no `--repeat-each`, no rerun "to be sure",
  no wider set of neighbouring specs, unless the issue is about a test that fails
  now and then. The reviewer's breaks (`.claude/agents/reviewer.md` § Check 4) of
  several requirements that one e2e file guards go into one red run, each seen in
  its own test.
- **`e2e/002/load-blocks.spec.ts` runs only when a change adds to or changes a
  battle's load**, once, at its own three loads a map. A longer series
  (`POW_LOADS`) is only for an issue that asks for a measurement.
- **The unit suite never runs beside an e2e run in the same slot**:
  `e2e/scratch.ts` clears `_tmp/saves` and `_tmp/profile` at the start and
  end of every Playwright run, so a unit run beside it fails on the profile.
- **The harness** (`.claude/rules/testing.md`): `e2e/reports.ts` watches
  every launch, and the first report a spec did not name at launch — a
  renderer `console.error` or uncaught error, or a main-process `[failure]`
  line — ends the test at once with that report as the reason
  ([../testing.md](../testing.md) § Fail fast). Gestures are not actions yet:
  a spec waits on what it can observe
  ([failures-and-actions.md](../todo/failures-and-actions.md)). **The queue**
  is `npm run e2e:locked`.
- **The guard over the catches** is `npm run catches` (`scripts/catches.mjs`):
  it names every catch in `src/` that neither hands on, reports nor is marked,
  and fails when the count of `new UnknownFailure` is not its `CEILING`.
- **The guard over exe listings** is `npm run listings`
  (`scripts/listings.mjs`, § Repos): it names every listing in a comment
  and fails on any.
- **The guard over timed waits** is `npm run waits` (`scripts/waits.mjs`): it
  names every spec that sleeps and is not in `scripts/waits.txt`, and every file
  there that no longer does ([../testing.md](../testing.md) § Fail fast).
- CI runs typecheck, boundaries, catches, listings, waits, build, the unit suite,
  the link check and `fleet.mjs verify`; the e2e suite only runs locally.
- A disasm PR: `node tools/links.mjs .` in the disasm worktree.

## Review

**A `read` PR (the disasm repo)**, in this order:

1. **Re-read every address yourself BEFORE reading the note.** Take the PR
   body's `## Addresses read` list, run `python tools/xdis.py` on each, and
   write your own one-line reading of each into your review draft. Only then
   read the note and compare.
2. **The arms are read whole.** For the claims the issue turns on, follow each
   arm from its first instruction to its last and every jump target in a
   switch. A claim decoded from the middle of a routine is a defect.
3. **Negatives are searches, not verdicts.** "Nothing calls it" must list the
   `callers` and `refs` run; "no map places one" must name the script over all
   61 POGs.
4. **The doc rule**: one subject per file, a new file indexed at its sorted
   place, a correction that replaced the wrong text, `node tools/links.mjs .`
   passing.
5. **The issue is answered**: every acceptance question with an address, or
   `Part of` and what is left.
6. **The routine is read whole**: every arm and caller of each routine the
   issue lands in is in the note, or filed as a new `read` issue because it
   leads into another large system.
7. **What the player sees** is stated, in plain words.

**A code PR**, besides the shared checks: re-read the exe numbers the specs
assert with `tools/xdis.py` in the disasm worktree, and keep that re-reading
out of the public review — there, write which citations were checked and
whether they agree; a disagreement names the note and address, with the
detail in a comment on the disasm side.

**`## Play`, on a code PR**, is looked at by the developer and again by the
reviewer, never left to the owner. When the change draws something: drive the
scene in the e2e harness, take a screenshot of it in the same run as the specs
and open it ([../testing.md](../testing.md) § A debug read is not a paint
check). When it does not, no window is opened: `## Play` says in words what the
player notices, and which spec without a window shows it. The original is not run; the exe's reading is what the
picture is held to.

## Merge

- The base is `master` in both repos.
- CI on a code PR: `ci.yml` (boundaries, catches, listings, waits, typecheck,
  build, unit) and `docs.yml` (links, fleet verify). On a disasm PR: its `links.yml`.
- A paired disasm PR merges before its code PR.

## Slots

```bash
scripts/fleet-slots.sh <count>
```

makes `pow-fleet-<n>` and `pigs-disasm-fleet-<n>` in the game folder beside
the main checkouts, detached at `origin/master`, with `node_modules`, and
rewrites each slot's `.claude/settings.local.json`: the game folder as a
working directory (the disasm worktree, the exe and the e2e lock are in it),
a broad Bash allow list, `FLEET_SLOT` for the guard, and the limit of the
session's context. Safe to run again;
a slot that already exists is left alone. A slot brought to the base
(`.claude/fleet/workflow.md` § Start from the base) runs `npm ci` in the code
worktree when the move changed `package-lock.json`.

**The plugin of § Skills is installed once per clone**, because
`.claude/settings.json` enables it and does not download it. In a terminal, in
the clone's folder:

```bash
claude plugin marketplace add senyaak/claude-skills   # once per machine
claude plugin install senyaak-skills@senyaak-skills --scope project
```

The script runs the second line in each slot it makes. When it cannot, because
`claude` is not on the PATH or the install failed, it still makes every slot,
ends by naming the slots the install is left for, and exits with 1. A slot that
already exists is left alone here too: run the line in it by hand. A machine
where the plugin is installed at user scope has it in every clone already.

**Eight slots.** Slots 1–3, 7 and 8 are for readers and developers, 4 and 5 for the two
reviewers, 6 for the one merger, so it stays out of the owner's checkout and
the guard holds it to the fleet's rules. The planner needs no slot and runs in
the main checkout. A worker session is opened in its slot's code worktree; a
reader works in the disasm worktree beside it.

## Traps

- `git show <rev>:<path>` has its argument mangled by Git Bash's path
  conversion; prefix it with `MSYS_NO_PATHCONV=1`.
- PowerShell mangles UTF-8 on this machine; Bash only.
- A one-off measurement over the game's files is a script under `_tmp/`, never
  committed: Python for raw bytes, or a throwaway Playwright config under
  `_tmp/measure/` to use the repo's own TypeScript readers.
- Lessons this project paid for itself: [LESSONS.md](LESSONS.md).
