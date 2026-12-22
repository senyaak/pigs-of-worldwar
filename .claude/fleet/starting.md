# Starting the fleet

**Before the start**, the owner's session that prepares it pushes the base
branches, creates the labels ([lifecycle.md](lifecycle.md) § Labels), and
makes the slots: one working directory per worker, named `<name>-fleet-<n>`
so the [guard](guard.md) knows a fleet session, each with permissions that
pre-allow every command a role runs, and with
`"CLAUDE_CODE_AUTO_COMPACT_WINDOW": "400000"` under `env` in its
`.claude/settings.local.json`, which holds the session's own context to 400,000
tokens. How this project makes them:
`project.md` § Slots.

**Then one Claude Code session per worker**, each opened in its own slot.
Every session first brings its slot to the base, and does so again between
tasks ([workflow.md](workflow.md) § Start from the base):

1. **Planner**, first, and wait for its issues:
   `You are the fleet planner. Follow .claude/agents/planner.md. Create the first batch of at most 15 issues.`
2. **Architect**, one session in a slot, where the project has the kind `spec`:
   the workers' prompt with `architect` as the role; it also files the issues the subagent drafts (`.claude/fleet/workflow.md` § Dispatcher and subagent 5).
3. **Workers**, one session per slot:
   `You are fleet <role> #<n>. Loop until no ready issue of your kind or changes-requested PR remains: claim one as in .claude/fleet/workflow.md § Claim, then spawn the '<role>' subagent with the issue number and branch to do the work, check its report, take the next. Keep this conversation small.`
4. **Reviewers**, two sessions, each in a slot of its own (they run checks):
   `You are fleet reviewer #<n>. Follow .claude/agents/reviewer.md. Loop over open fleet PRs until none is reviewable: claim one, then spawn the 'reviewer' subagent with its number and head sha to review it, check its report, take the next. Then report.`
5. **Merger**, exactly one session, in a slot of its own (the owner's checkout is the owner's, and the guard knows a slot):
   `You are the fleet merger. Follow .claude/agents/reviewer.md § Merger. Loop until told STOP.`

One subagent per issue or PR gives every task a fresh context and a cost of
its own ([workflow.md](workflow.md) § Work mark): the session stays a
thin dispatcher instead of dragging earlier tasks' history into the next.
When a worker stops because its queue is empty, nudge it later with
`continue`.

**Which model.** A subagent runs on its role's model ([workflow.md](workflow.md)
§ Models), so the planner's session and every session that hands out work can be
opened on Sonnet. To have another model, the owner adds it to the prompt or
says it at any time: `Use Opus for every subagent.`

**How many.** Three to five workers per repo is the useful range. Past that,
the reviewers and the one merger are the limit, not the workers, and
parallel work in one repo starts to collide.

## A slot in the owner's checkout

Some work runs only where the owner works: an open editor, a running app,
assets a slot does not copy. That work is a kind of its own (`project.md`
§ Kinds), and its slot is the owner's checkout itself (`project.md` § Slots):

1. **One worker at a time.** Every issue of the kind carries one
   `area:<part>` label, so a second worker never claims one while another is
   in progress ([workflow.md](workflow.md) § Claim).
2. **No copy, no second instance.** The worker uses what is open; it works on
   its own branch and goes back to the base when its PR is open. The owner
   leaves the checkout to it while it runs.
3. **The guard still knows it.** The work runs in the role's subagent, which
   the [guard](guard.md) knows by its type. The dispatching session is known
   only when started with the variable set at launch, `FLEET_SLOT=<n> claude`;
   set in the checkout's settings, it would make the owner's own sessions
   fleet sessions too.
4. **The owner looks only at what only the owner can judge**: the merger
   labels such an issue `needs-play` ([lifecycle.md](lifecycle.md) § An
   issue's way).
