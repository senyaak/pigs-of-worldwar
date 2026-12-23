---
paths:
  - "docs/spec/**"
  - "docs/specs/**"
---

# Specs: what the system must do

A spec is written with the owner, one area at a time; how the talk with the
owner goes is the `spec-writing` skill of the `senyaak-skills` plugin.

## Layout

- One **area** per folder under `docs/spec/`, its `README.md` the index; one
  **spec file** per subject in it. Past about 30 requirements a file is two.
- The line under a file's title is its status: `> **Incomplete.** <what is
  missing>` or `> **Locked** <date>.` Only the owner locks a file, and a change
  to a locked one is asked about first (the [guard](../fleet/guard.md) asks).
- What an agent wrote and nobody has checked is `<name>_draft.md`. It binds
  nobody and its scenarios get no code. It loses the suffix when the owner has
  gone through it, or has said to go on without that; in a fleet the reviewer's
  approval of the PR is that check, so the PR brings it without the suffix.
- A scenario no test cites is not built yet; it is in force all the same.

## How it works

A file about a mechanism opens, before R1, with `## How it works`: its parts by
what they do, the order of steps, the states and what moves between them, and
what happens when a step is refused or fails. It names no source file and no
test, and says nothing a requirement contradicts.

## A requirement and its scenarios

```markdown
## R1. A refused cast costs nothing

The engine MUST check the targets before any cost is paid.

- **S1.** `#k7f3q` WHEN one of two targets is refused THEN no cost is spent.
```

- A requirement is `## R<n>. <claim>`, then one to three sentences with MUST /
  MUST NOT / MAY. It says what is seen from outside, never how the code does it,
  and names no source file and no test.
- A scenario is `**S<n>.** WHEN … THEN …`, one behaviour, concrete enough to be
  a test; a branch of it is `**S<n>.<m>.**`, indented under it.
- Numbers start at 1 and have no gaps. The file is a clean copy: no "moved to",
  no "was", no unused number.
- What is not settled goes under `## Open`, one line each.

## The code and the place

- The **code** (`#k7f3q`) is the scenario's own and never changes; `sync` gives
  it. It is never written, copied or reused by hand.
- The **place** (`cast/targets:r1s1`, or `cast:r1s1` for the file named as its
  area) says where the scenario stands now, and moves with it.
- A test cites both, in its name: `cast/targets:r1s1#k7f3q`. One written before
  the scenario has its code cites the place alone, and `sync` adds the code.
- Clearer words for the same behaviour keep the code. Another behaviour is
  another scenario: the old one goes, code and all, and the new one gets its own.
- The link goes one way, from the test to the scenario.

## The commands

- After every edit of a spec: `node .claude/fleet/spec.mjs sync`. It gives new
  scenarios their codes, puts the right place into every citation, and lists
  the scenarios no test cites as `it.todo` (`specTodos` in the front matter of
  `docs/fleet/project.md`).
- `node .claude/fleet/spec.mjs check` reports what is broken and which
  scenarios have a test; CI runs it. Its warning that a scenario's words
  changed and its tests did not is answered: the test still says the same, or
  it is changed.

## When behaviour changes

- The spec of an area is read before the area is changed, and changes in the
  same commit or PR as the behaviour, or before it. A scenario that will take
  the place of a tested one stands beside it until it is built, its text ending
  `(replaces #<code>)`. A plan lists it as `## Spec changes`:
  which requirements are added, changed, removed.
- Where the code and the spec differ, neither wins by itself: it is a bug or a
  question for the owner. The owner's word wins over both.
