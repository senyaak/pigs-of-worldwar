// What the launch makes of a generated level: the map it loads, the
// parameters the generator draws from and the seed it starts at.
//
// `[exe]` `frontend/level-code.md` § Record 29's six items, § From a code, and
// `frontend/custom-generated-level.md` § The launch: the level source
// `[0x520744]` is 1 after RANDOM or CODE, 2 after CUSTOM's GENERATE; the launch
// (0x41A4BC..0x41A4F3) takes 1 through 0x41A710 (the parameters out of the
// code) and 2 through 0x41A7D0 (the rows, then a fresh code on one machine,
// 0x41A89E), names the map `0x35 + [0x520748]` and hashes the code again for
// the generator's stream (0x41A507) from what the routine before left in `ecx`.
// A code level keeps CUSTOM's PICK-UPS row, which no code sets (§ The
// parameters). It writes the code's set over the THEME row (0x41A756), the one
// state of the rows a launch changes.
//
// In a network game every machine launches from the host's start block
// (`frontend/network-lobby.md` § The start), so the level is the same on each:
// a code's from the code, and a custom one from the rows, its hills the first
// draws after the block's seed (`srand` 0x42EB52 at the host, 0x42EC08 at a
// joiner) and its code the host's, no fresh one (0x41A878..0x41A89C). In the exe
// a leaving PLAYER screen can draw before those hills on one machine: not built
// yet, #1786 (`docs/facts/generated-level.md`).
//
// Pure: a code or the rows in, the level out.

import { CustomRow } from './customLevel'
import type { CustomStates } from './customLevel'
import { customParameters } from './customLevel'
import { CrtRand } from './crtRand'
import type { FrontendRandom } from './frontendRandom'
import { GROUND_SET_MAPS, SecondHash, levelFromCode, seedFromCode } from './levelCode'
import type { LevelParameters } from './levelCode'

/** `[0x520744]`: where the level comes from. */
export enum LevelSource {
  Listed = 0,
  Code = 1,
  Custom = 2
}

/** What the host's start says of the level (the block's `[0x520744]`,
 * `[0x520770]` and the rows' states, 0x42EB57..0x42EBAC): with everything a
 * generated one is made from, and the rows whatever the source is, as a joiner
 * takes them for its own (0x42EC0D..0x42EC5C). THEME stands here as the host's
 * row before the launch; after a code's level each machine's row is the code's
 * set, which its own launch writes (0x41A756, `GeneratedLevel.states`). */
export interface StartLevel {
  source: LevelSource
  /** The code chosen or typed, or the one CUSTOM LEVEL OPTIONS made as it was
   * entered (0x42D2DC); empty for a listed level. */
  code: GeneratedLevel['code']
  states: CustomStates
}

/** A generated level as the launch leaves it. */
export interface GeneratedLevel {
  source: LevelSource.Code | LevelSource.Custom
  /** The set's map, GENSNOW..GENLAVA. */
  map: string
  parameters: LevelParameters
  /** `[0x52076C]`, the PICK-UPS row's state: five crates a step (0x4534C4). */
  pickUps: number
  /** CUSTOM LEVEL OPTIONS' rows as the launch leaves them: THEME's state is the
   * ground set itself, `[0x520748]`, so after a code's level it is the code's
   * set (0x41A756); no other row is written. */
  states: CustomStates
  /** The generator's stream after the second hash (0x41A507). */
  seed: number
  /** The code the level was made from. */
  code: string
}

/** A level from a code, RANDOM's or one typed: 0x41A710, then the hash from 3. */
export function launchFromCode(code: string, states: CustomStates): GeneratedLevel {
  const { parameters, seed } = levelFromCode(code)
  return {
    source: LevelSource.Code,
    map: GROUND_SET_MAPS[parameters.groundSet],
    parameters,
    pickUps: states[CustomRow.PickUps],
    states: states.map((state, row) => (row === CustomRow.Theme ? parameters.groundSet : state)),
    seed,
    code
  }
}

/**
 * A custom level on one machine: 0x41A7D0's parameters from the rows (its
 * hills drawn from the stream as it stands), then a fresh code (0x41A89E), and
 * the hash from the 26 that code leaves in `ecx`. The same rows give the same
 * parameters and a new ground each launch.
 */
export function launchFromCustom(states: CustomStates, random: FrontendRandom): GeneratedLevel {
  const parameters = customParameters(states, random.stream)
  const code = random.freshCode()
  return {
    source: LevelSource.Custom,
    map: GROUND_SET_MAPS[parameters.groundSet],
    parameters,
    pickUps: states[CustomRow.PickUps],
    states,
    seed: seedFromCode(code, SecondHash.AfterCustom),
    code
  }
}

/**
 * The generated level every machine of a network game launches from the host's
 * start, or null for a listed one. A custom level's hash starts from its large
 * objects' parameter, the last value 0x41A7D0 leaves in `ecx` when it makes no
 * code (0x41A86A, 0x41A878..0x41A88B).
 */
export function launchFromStart(level: StartLevel, seed: number): GeneratedLevel | null {
  const { source, code, states } = level
  if (source === LevelSource.Listed) return null
  if (source === LevelSource.Code) return launchFromCode(code, states)
  const parameters = customParameters(states, new CrtRand(seed))
  return {
    source,
    map: GROUND_SET_MAPS[parameters.groundSet],
    parameters,
    pickUps: states[CustomRow.PickUps],
    states,
    seed: seedFromCode(code, parameters.large),
    code
  }
}
