# The guard

[guard.mjs](guard.mjs) is a `PreToolUse` hook on the Bash and PowerShell tools.
It refuses a command that breaks one of the rules below before it runs, and
the refusal's reason tells the session what to do instead. A rule that lives
only in prose holds most of the time; these must hold every time.

The installer registers it in the project's `.claude/settings.json`:

```json
{ "matcher": "Bash|PowerShell",
  "hooks": [{ "type": "command", "command": "node",
              "args": ["${CLAUDE_PROJECT_DIR}/.claude/fleet/guard.mjs"], "timeout": 10 }] }
```

Exec form — `command` plus `args` — starts `node` directly, with no shell in
between, so the hook is the same on Windows and Linux: no shebang, no execute
bit, no Git Bash or `sh` quirks.

## In every session of the project

The owner's commit rules hold wherever the fleet is installed, the owner's
own sessions included:

| refused | why |
| - | - |
| `git add -A`, `--all`, `.`, `:/`, `-u` | other sessions leave work in progress in the tree; stage by name |
| `git commit`, `rebase`, `cherry-pick`, `revert`, `am`, `merge`, and a `git pull` that rebases (`--rebase`, `-r`, `-c pull.rebase=…`), without `GIT_COMMITTER_NAME="Claude …"` and `GIT_COMMITTER_EMAIL="noreply@anthropic.com"` | Claude is the committer of every commit it writes ([commits.md](../rules/commits.md)) |
| a `Co-Authored-By` trailer in `-m` or in the `-F` file | Claude is already the committer |
| `--no-verify`, `git commit -n` | the repo's own checks are fixed, not skipped |
| `gh pr merge` without `--merge`, `gh pr update-branch --rebase`, and `gh api -X PUT …/pulls/<n>/merge` (or `--method PUT`) with a `merge_method` other than `merge` | a squash or a rebase rewrites the work's commits, which keep Claude as the committer |

`git merge --ff-only`, `git merge --no-commit` (a trial merge writes no commit), `git pull --no-rebase` / `--rebase=false`, and
`--abort`/`--skip`/`--quit` are not refused by this rule.

So do two rules about runs ([guard-runs.mjs](guard-runs.mjs)), in PowerShell
too:

| refused | why |
| - | - |
| a test run piped into `tail`, `head` or `Select-Object -First/-Last`, with no `tee` before it | the cut hides the error that matters, and the run is repeated to see it; write it to a file and read the file |
| a run the project keeps for its queue | two at once make each other fail |

The project names its queued runs in the front matter of
`docs/fleet/project.md`, each with what to run instead:

```yaml
queued: [playwright test --project=e2e => npm run e2e:locked -- <specs>, playwright test e2e/* => npm run e2e:locked -- <specs>]
```

A command matches when the pattern's words stand in it in that order, with
others between them or not; `*` is anything inside one word. An entry holds no
comma. Without the key nothing is queued.

## Waiting in a subagent

In a subagent, of any kind and in any session, the guard lets no wait
end later than four minutes after its message ([guard-waits.mjs](guard-waits.mjs)):

| refused | why |
| - | - |
| one Bash call that may wait longer than four minutes: a `sleep`, a loop that sleeps, `gh run watch`, `gh pr checks --watch` or a script named `wait…`, with a `timeout` that lets it | after five minutes without a request the prompt cache is gone, and the next request pays for the whole context again, about twenty times what a look in between costs |
| a wait that would end more than four minutes after its message was written | waits of one message mostly run one after another, with no request in between |

A wait under 30 seconds and a command in the background are none. A session's own
waits are left alone: its cache lives for an hour.

How to wait: the long run goes to the background with its output in a file;
then one loop a message with an end of its own, a look at what it gave, and the
next one in the next message. This holds for a run in the queue as for one at
work: the look shows its place in the line, or the tests that ended since, and
one that failed is worked on at once. Never end the turn to be told of the end:
the cache is gone by then. What takes more than half an hour is not sat out
either: write down what is done, what is left and what it waits for, and end; a
new subagent takes over from the note.

A test that takes more than three minutes is not waited for again with a longer
limit. One that is long on purpose is named in `docs/fleet/project.md` § Verify
with its own.

```sh
for i in $(seq 45); do grep -q "^exit" _tmp/run.log && break; sleep 5; done; tail -5 _tmp/run.log
```

## Secrets and locked specs

[guard-files.mjs](guard-files.mjs) is a `PreToolUse` hook of its own on
`Read`, `Edit`, `Write`, `NotebookEdit` and `Grep`, and the guard asks it
about shell commands. In an owner session the owner is asked; in a fleet
session, where nobody answers, the call is refused:

| asked about | why |
| - | - |
| a file tool on a secret: `.env` and `.env.*` (not `.env.example`, `.sample`, `.template`, `.dist`), private keys and keystores, `credentials.json`, `secrets.*`, anything in `.secrets/`, `.ssh/`, `.aws/`, `.gnupg/` | what is read is in the session, and in its transcript, from then on |
| a shell command that prints one (`cat`, `grep`, `head`, `Get-Content`, …) | the same |
| `Edit` or `Write` on a spec file whose status says `> **Locked**` | the owner has settled it ([specs.md](../rules/specs.md)) |

When this hook fails itself, it asks too, and says that nothing was checked.

## In a fleet session

A session is a fleet session when `FLEET_SLOT` is set in its environment (a
slot's `.claude/settings.local.json` sets it under `env`, and a cloud
environment can set it too), when it runs in a slot directory
(`<name>-fleet-<n>`, or `slot-<n>/<checkout>`), or when the hook fires inside
a subagent of a fleet role (`planner`, `architect`, `developer`, `reviewer`, `merger`,
`reader`), or when it is a cloud session (`CLAUDE_CODE_REMOTE=true`) and
`docs/fleet/project.md` has `cloud: fleet` in its front matter. Without that
key a cloud session is an owner session. There, also:

| refused | why |
| - | - |
| the PowerShell tool | slots pre-allow Bash only, and PowerShell mangles UTF-8 |
| any push to `master` or `main` | only the merger moves the base, through `gh pr merge --merge` |
| any forced push: `--force`, `-f`, `--force-with-lease`, `--force-if-includes`, `+<ref>` | nothing published is rewritten: the base comes in by `git merge` |
| `--mirror`, `--all` | a session pushes its own branch by name |
| `git reset --hard`, `git clean -f` (not with `-n`), `git branch -D` (or `--delete --force`), `git checkout -- <files>` / `.` / `-f`, `git restore` but `--staged` alone (taking a side with `--ours` / `--theirs` is fine), `git switch -f` / `--discard-changes`, `git stash drop` / `clear` | they throw away work in the tree, which may be another session's, and there is nobody to ask; an own edit is undone with Edit or put aside with `git stash push -- <files>` |

## The version check

[version-check.mjs](version-check.mjs) is registered beside the guard, once,
as a `SessionStart` hook in the same exec form:

```json
{ "matcher": "startup|resume",
  "hooks": [{ "type": "command", "command": "node",
              "args": ["${CLAUDE_PROJECT_DIR}/.claude/fleet/version-check.mjs"], "timeout": 10 }] }
```

In an owner session it asks the fleet repo for its tags (`git ls-remote`, at
most 3 seconds, never prompting for a credential) and, when a newer release
than the lock's is out, prints one line into the session's context. A fleet
session, as defined above, gets nothing; so does any failure. It never
updates anything ([updating.md](updating.md)).

## What it cannot see

It reads the command text. A command assembled at run time (`eval`, a script
that runs git) passes unseen, and so does a commit made by a tool other than
git. The rules stay in the roles; the guard is the net under them, not the
whole of them.

A refusal that blocks legitimate work is a `fleet-process` report, and the fix
lands in the fleet repo with a test (`test/guard.test.mjs` there).
