// THE COLD START — what plays once per launch before the frontend opens
// (`pigmap/films.md` § 1, 0x47DF14..0x47DF92).
//
// Gated on the retail switch alone, `.data` 1 and never written, so every
// launch of the shipped game plays it (`pigmap/notes.md` § The three
// globals). Five steps, in order: `infologo.bik` (0x47DF2B), `sheff.bik`
// (0x47DF41), the briefing page in mode 4 — `title\bruno1.bmp` — held 3000 ms
// (0x47DF54, 0x47DF61; `lib/game/timedHold.ts`), `fmv 01.bik` (0x47DF77) and
// `fmv 02.bik` (0x47DF8D), the one-byte file that opens as nothing.
//
// Each film is left the way every film is (`lib/game/filmRun.ts`). ESC does
// one thing more: every ESC key-down raises the skip-the-rest flag
// `[0x520848]` (0x47EB5D..0x47EB62), which the chain clears before it starts
// (0x47DF25) and tests after each of the first four steps (0x47DF3A,
// 0x47DF50, 0x47DF70, 0x47DF86): raised, the rest of the chain is skipped
// and the frontend opens (0x47DF95 → 0x426CE0(0), 0x47DFEA).

import { Film } from './filmNames'
import { BRUNO1_HOLD_MS } from './timedHold'
import type { FilmMs } from './filmRun'

/** The picture the cold start holds, a loose BMP in `Language/Tims/Title`
 * (`language\tims\title\bruno1.bmp`, 0x4CFB48, `[0x4CFB1C]` at 0x45CC00). */
export enum ColdPicture {
  Bruno1 = 'bruno1'
}

export enum ColdStepKind {
  Film = 'film',
  Picture = 'picture'
}

/** One step of the chain: a film, or a picture held. */
export type ColdStep =
  | { kind: ColdStepKind.Film; film: Film }
  | { kind: ColdStepKind.Picture; picture: ColdPicture; ms: FilmMs }

/** The chain, in the exe's order (0x47DF2B..0x47DF8D). */
export const COLD_START: readonly ColdStep[] = [
  { kind: ColdStepKind.Film, film: Film.InfoLogo },
  { kind: ColdStepKind.Film, film: Film.Sheff },
  { kind: ColdStepKind.Picture, picture: ColdPicture.Bruno1, ms: BRUNO1_HOLD_MS },
  { kind: ColdStepKind.Film, film: Film.Fmv01 },
  { kind: ColdStepKind.Film, film: Film.Fmv02 }
]

/** An index into `COLD_START`. */
export type ColdStepIndex = number

/** How many steps the skip-the-rest flag is tested after: the first four
 * (0x47DF3A, 0x47DF50, 0x47DF70, 0x47DF86). */
const TESTED_STEPS = 4

/** The step after `done`, or null when the chain is over — at its end, or
 * because ESC raised the skip-the-rest flag after a tested step. */
export function nextColdStep(done: ColdStepIndex, skipRaised: boolean): ColdStepIndex | null {
  if (done < TESTED_STEPS && skipRaised) return null
  const next = done + 1
  return next < COLD_START.length ? next : null
}

/** What a step shows by: the film's name or the picture's. */
export const coldStepName = (step: ColdStep): Film | ColdPicture =>
  step.kind === ColdStepKind.Film ? step.film : step.picture
