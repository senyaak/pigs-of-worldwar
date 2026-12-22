---
base: <base branch, e.g. master>
# specs: docs/spec            (optional: where the behaviour specs are)
# specTodos: test/spec        (optional: where spec.mjs lists unbuilt scenarios as it.todo)
# specRunner: vitest          (optional: vitest, node or globals)
---

# This project

What the shared rules in `.claude/rules/` leave to the project. They cite it as
`project.md § <section>`. This file is the project's own: the installer writes
it once from `.claude/fleet/base-template.md` and never touches it again.

## Build rules

The project's hard rules for code: its architecture in a few lines, its failure
reporters, what is never done here.

## Verify

Every check to run before a commit, as commands; which of them CI already runs;
the test harness and the queue, if there is one.
