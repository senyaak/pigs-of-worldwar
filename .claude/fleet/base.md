# The base — index

What every project of the owner's shares, with autonomous agents or without:
the working rules, the guards, the spec tools. This folder and
`.claude/rules/` are a **copy of a version of `senyaak/claude-fleet`**, pinned
in `fleet.lock.json` and never edited here ([updating.md](updating.md)). The
project's own part is [docs/fleet/project.md](../../docs/fleet/project.md).

## Rules

- [../rules/README.md](../rules/README.md) — the working rules, each loaded when it is needed

## Guards

- [guard.md](guard.md) — what the hooks refuse or ask about: commits, cut test runs, long waits in a subagent, secrets, locked specs; the version check

## Commands

- [doctor.mjs](doctor.mjs) — `fleet.mjs doctor [--fix]`: what the project still has to do
- [fleet.mjs](fleet.mjs) — `check`, `update`, `verify`, `doctor`: the copy as a pinned dependency
- [links.mjs](links.mjs) — every relative markdown link lands; CI runs it (`../rules/docs.md`)
- [spec.mjs](spec.mjs) — `sync`, `check`: scenarios, their codes and the tests that cite them (`../rules/specs.md`)

## The copy itself

- [base-template.md](base-template.md) — what `docs/fleet/project.md` holds in a project with the base alone
- [updating.md](updating.md) — taking a new version, moving to the fleet profile, and where a change to the rules is made
