# Running tests

- Auto-fix first (`eslint --fix`, `cargo clippy --fix` on what changed), then
  type-check and test: what is left is real.
- Run the tests of what was touched, at once; the whole suite only for a
  shared change or a release. In a session with the owner, nothing runs
  unasked beyond the test of what the change touches.
- Write a run's output to a file and read the file: a tail hides the error
  that matters. The [guard](../fleet/guard.md) refuses the cut.
- On a machine shared by several sessions, one heavy run at a time, started in
  the background and in the queue every run waits in. A subagent looks at it at
  least every four minutes, queued or not ([guard.md](../fleet/guard.md)).
- **Three minutes for a test**, set in the runner, without its time in the
  queue: a longer one is broken, find out why. Every test logs its end.
- `project.md` § Verify names the project's commands, its harness and its
  queue.
