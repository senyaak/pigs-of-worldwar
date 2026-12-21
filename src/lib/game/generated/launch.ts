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
// parameters).
//
// Pure: a code or the rows in, the level out.

import { CustomRow } from './customLevel'
import type { CustomStates } from './customLevel'
import { customParameters } from './customLevel'
import type { FrontendRandom } from './frontendRandom'
import { GROUND_SET_MAPS, SecondHash, levelFromCode, seedFromCode } from './levelCode'
import type { LevelParameters } from './levelCode'

/** `[0x520744]`: where the level comes from. */
export enum LevelSource {
  Listed = 0,
  Code = 1,
  Custom = 2
}

/** A generated level as the launch leaves it. */
export interface GeneratedLevel {
  source: LevelSource.Code | LevelSource.Custom
  /** The set's map, GENSNOW..GENLAVA. */
  map: string
  parameters: LevelParameters
  /** `[0x52076C]`, the PICK-UPS row's state: five crates a step (0x4534C4). */
  pickUps: number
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
    seed: seedFromCode(code, SecondHash.AfterCustom),
    code
  }
}
