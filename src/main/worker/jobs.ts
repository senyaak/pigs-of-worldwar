// The jobs the worker does, by name. Each is a `Job` (./thread.ts).

import { generatedLevelJob } from '../generatedLevel'

export const JOBS = {
  generatedLevel: generatedLevelJob
}
