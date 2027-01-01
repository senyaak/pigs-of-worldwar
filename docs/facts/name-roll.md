# Who a team's pigs are: the name roller

One routine, 0x482520, names every pig the game makes. `lib/game/nameRoll.ts`;
specs `unit/nameRoll.spec.ts`, `unit/campaign.spec.ts`.

- `[exe]` **A name, a voice, a face and a tongue come off one row.** A nation
  has nine rows, and row `k` is its name, identity and face `k`; Team Lard has
  twenty, each with a face, an identity and a home nation of its own
  (0x4D3040, 0x4D33A0). The names are fetext 0xA7 + 10 · nation + row, and
  0xE3 + row for Lard (0x4825EF..0x482609): `nations` in `lib/game/teams.ts`.
  `frontend/mardy-pigs.md` § The pigs.
- `[exe]` **A pig draws `rand() % 9`, or `% 20` for Lard, again and again until
  the identity is none of the other seven slots'** (0x4825AE..0x4825C3),
  whatever those slots hold (0x482557..0x482579).
- `[exe]` **A team is rolled slot 0 to 7 over what its record held before**
  (0x4826B2..0x4826CF), so the identities of the slots not yet rolled are
  refused too. Nothing clears them: a new campaign rolls over the squad of the
  last one, a launch over the last enemy, and the first of a run over a record
  of noughts, where row 0 can only come up in the last slot.
  `heldIdentities` and `launchEnemy` in `renderer/src/campaign.ts`.
- `[exe]` **A new campaign's eight are rolled** (0x42BC42), and so are **the
  enemy's at every launch** (0x41A423): `rollSquad` in `lib/game/roster.ts`, the
  computer's side of `mapSquads` in `lib/game/muster.ts`. RETRY launches nothing
  and meets the same pigs; FINAL writes six of them over
  (`army/final-army.md`).
- `[exe]` **A DRAFT is rolled like any pig** (0x482765), off Lard's rows on a
  Team Lard team; then DRAFT and its number are written over the name
  (0x4827C9..0x4827E0). The pigs gone for good whose slots are still empty hold
  their identities back. The first drafts after FINAL are rolled before the team
  turns into Team Lard (0x426FB1, 0x427048), off the old nation's rows.
  `regroup` in `lib/game/roster.ts`.
- `[gap]` **MULTI-PLAYER's sides do not share those records here.** The exe rolls
  its four teams into the same ones, the player's and the enemy's first, as
  MULTI-PLAYER opens, at DONE and on each side's screen (0x42CF8D, 0x42C070,
  0x42A0B9); the remake rolls its sides over empty slots (`newSides` in
  `lib/game/multiPlayerSetup.ts`), and the next campaign does not hear of them.
  Only which names can come up in which slot differs.
- A battle the console opens has no campaign: its side 0 is the nation's first
  names in order, the remake's own, and its enemy is rolled as it opens.
