// THE CAMPAIGN IN PLAY — the one save the renderer is living in, and every
// change it goes through between the menu and a mission.
//
// The rules are `lib/game/save.ts` and `lib/game/roster.ts`; this module is
// the STATE — what the campaign is right now, and the one mission result that
// is waiting to be accepted or thrown away. `main.ts` stays the composition
// root: it decides which screen to show, this decides what is true when it
// asks.
//
// **Only `saveTo` writes a file**, and only SAVE ARMY calls it: the exe's one
// writer of a team is that screen's action (0x42C399), so a campaign left
// without it is as it was last saved, or gone. A campaign belongs to no slot
// (`lib/game/saveSlots.ts` has the eight): the player picks one each time.
//
// **A won mission's result waits on the debrief's key, the exe's own way**:
// SPACE (CONTINUE) runs the award and the step (0x484EC5..0x484F3D,
// `debrief/close-keys.md`), and ESC (RETRY) copies back the record START
// MISSION backed up and plays the level again (0x484F5A..0x484F63 → 0x482B95
// → 0x450950, START MISSION's backup at 0x42C106). So `finishMission` runs
// into `pending`, CONTINUE puts it in the campaign's place through
// `acceptMission`, and RETRY throws it away — and nothing else: there is no
// replay of a finished mission and no record to bank one against
// (`frontend/cheat-mission-select.md`). A LOST mission's result, what EDIT
// SQUAD keeps, waits there the same way (`missionLostResult`).

import {
  answerTraining as answered,
  finishMission,
  medalsWon,
  missionReward,
  newGame,
  parse,
  serialise,
  type SaveGame,
  type SavedArmy,
  type TrainingAnswer
} from '../../lib/game/save'
import { drawEnemies } from '../../lib/game/enemies'
import { BLANK_RECORD, rollTeam, type HeldIdentities, type NameRow } from '../../lib/game/nameRoll'
import type { Random } from '../../lib/game/random'
import { credit, fallenCount, voiced, writeBack, type Pig } from '../../lib/game/roster'
import type { Pig as BattlePig } from '../../lib/game/game'
import { markFront } from '../../lib/game/lossMark'
import type { VoiceRotations } from '../../lib/game/voiceRotations'
import { fieldedAt } from '../../lib/game/missions'
import { SLOTS, type SaveName } from '../../lib/game/saveSlots'
import { armySettings } from '../../lib/game/armySettings'
import { loadBindings } from '../../lib/game/controlBindings'
import { armySound, loadArmySound, takeEngineSound } from './audio/armySound'
import { bindings } from './input/bindings'
import { reportFailure } from './failures/report'

let save: SaveGame | null = null
let pending: SaveGame | null = null

/**
 * The computer's record: the eight the last launch rolled into it, or null
 * before any. It is the process's and not a campaign's, as the exe's record 1
 * is (0x51F3D0): each launch rolls over what the one before left.
 */
let enemyRecord: readonly NameRow[] | null = null

/** The campaign as it stands, or null outside one. */
export const current = (): SaveGame | null => save

/** The identities the player's record holds, which a new team is rolled over:
 * the last campaign's squad, or a blank record's (lib/game/nameRoll.ts). */
export const heldIdentities = (): HeldIdentities => (save ? save.squad.map((pig) => pig.identity) : BLANK_RECORD)

/** A LAUNCH builds the enemy's record anew out of `nation`'s rows
 * (0x41A3FE..0x41A423, `army/final-army.md` § 1). */
export function launchEnemy(nation: SaveGame['nation'], random: Random): void {
  enemyRecord = rollTeam(nation, enemyRecord ? enemyRecord.map((row) => row.identity) : BLANK_RECORD, random)
}

/** The enemy as the last launch rolled it: RETRY, which launches nothing, meets
 * the same one (`army/final-army.md` § RETRY). */
export const enemySquad = (): readonly NameRow[] | null => enemyRecord

/** The result waiting on the debrief, or null when nothing is. */
export const afterMission = (): SaveGame | null => pending

/**
 * SAVE ARMY: the campaign goes into `slot` with the army's sound and keys,
 * over whatever the slot held and with no question asked (0x42C399). The exe
 * never looks at whether the write went through (0x450490) and neither does
 * the screen, which goes back to the squad either way; here the player is told
 * as well.
 */
export async function saveTo(slot: SaveName): Promise<void> {
  if (!save) {
    console.warn(`nothing to save into ${slot}: there is no campaign`)
    return
  }
  const army = serialise({ ...save, savedAt: new Date().toISOString() }, armySettings(armySound, bindings))
  const wrote = await window.api.writeSave(slot, army)
  if (!wrote.ok) reportFailure('saving the army, so it is not kept', wrote.error)
}

/** A slot and the army in it. */
export interface ArmyInSlot {
  slot: SaveName
  save: SavedArmy
}

/** Every slot that holds a readable army: what LOAD GAME and SAVE ARMY show. */
export async function listCampaigns(): Promise<ArmyInSlot[]> {
  const listed = await window.api.listSaves()
  if (!listed.ok) {
    reportFailure('listing the saves', listed.error)
    return []
  }
  return listed.saves
    .filter((file) => SLOTS.includes(file.name))
    .map((file) => ({ slot: file.name, save: parse(file.text) }))
    .filter((entry): entry is ArmyInSlot => entry.save !== null)
}

/** Start a fresh campaign. A new team takes the sound the engine stands at
 * (0x4822C6..0x48231B), and the bindings in force stay. */
export function begin(name: string, nation: number, squad: Pig[]): SaveGame {
  // The whole campaign's enemies are decided HERE, the original's own way —
  // rolled at the team's birth, balanced, FINAL always Team Lard.
  save = newGame(name, nation, squad, new Date().toISOString(), drawEnemies(nation, Math.random))
  pending = null
  takeEngineSound()
  return save
}

/** LOAD GAME chose an army: it is the campaign now, and its sound and keys come
 * with it, the keys as `loadBindings` lets them. */
export function adopt(army: SavedArmy): SaveGame {
  const { settings, ...campaign } = army
  save = campaign
  pending = null
  loadArmySound(settings.sound)
  loadBindings(bindings, settings)
  return save
}

/**
 * The mission was WON: work out what that RESULT is — the settled roster, the
 * stepped campaign, the tokens — and hold it for the debrief.
 *
 * **It is named for what it returns because it changes nothing.** `save` is
 * not touched; the result waits in `pending` until CONTINUE takes it through
 * `acceptMission`, which is the only reason RETRY has nothing to undo
 * (`docs/history/turns.md`).
 *
 * The tokens earned are the manual's own rule; the paid win stamps the
 * player's own nation over the position's enemy, and FINAL takes the campaign
 * round or stops it (`finishMission`, lib/game/save.ts).
 *
 * The squad handed in is the roster as the battle left it: `main.ts` has
 * already stamped the battle's dead onto it with `fall`, in the order they
 * went down, so the losses counted here are the mission's own. `kills` is the
 * battle's tally by slot, and `credit` puts it on the record — the mission
 * played and the kills taken, for every pig that was fielded — before the
 * roster regroups, the original's own order (`Team::EndOfMission`).
 * `tally` is side 0's medal tallies summed signed (`squadTally`,
 * lib/game/medalTally.ts), what the SPECIAL BONUS pays.
 * `rotations` is where each fielded pig left off in its voice lines, by slot,
 * and `voiced` puts it on the roster with the rest, so the next mission picks
 * up there — the exe's save carries the same three bytes a pig
 * (lib/game/voiceRotations.ts).
 */
export function missionWonResult(
  kills: readonly number[] = [],
  tally: BattlePig['medals'] = 0,
  rotations: readonly VoiceRotations[] = []
): SaveGame | null {
  if (!save) return null
  // The debrief's own count of the fallen (`fallenCount`, 0x484879).
  const losses = fallenCount(save.squad)
  // WHAT was earned, medal kind by kind: the run's own award, paid once.
  const medals = medalsWon(save.position, losses, tally)
  const won = finishMission(
    save,
    voiced(credit(save.squad, fieldedAt(save.position), kills), rotations),
    save.tokens + missionReward(save.position, medals),
    new Date().toISOString(),
    Math.random
  )
  // Winning the training ground is what sets the tutorial flag.
  pending = save.position === 0 ? { ...won, tutorial: true } : won
  return pending
}

/**
 * The mission was LOST (or ABORTED, which is the same page): work out what
 * EDIT SQUAD keeps, and hold it for the debrief — `[exe]`
 * `debrief/edit-squad.md`. Nothing undoes the battle on that key: the loss
 * page stands every front slot up and marks it (`markFront`, 0x4848CF..0x4848EF),
 * and the voice lines the battle stepped on the roster stay stepped
 * (lib/game/voiceRotations.ts). `Team::EndOfMission` and the award do not run
 * on a loss (0x484EC7), so there is no credit, no reward, no step of the
 * position and no fill: the dead are back under their own names and nobody is
 * drafted. Like `missionWonResult` it changes nothing: EDIT SQUAD takes it
 * through `acceptMission`, RETRY throws it away through `discardMission`, the
 * rollback (0x450950).
 *
 * `save.squad` carries the battle's fall marks here, which is what the page
 * draws its R.I.P.s from (ui/debriefRows.ts). The writeback runs on a loss as
 * on a win (0x47E508), so each fielded pig's slot keeps its order of death
 * (`writeBack`, lib/game/roster.ts) under the loss page's mark.
 */
export function missionLostResult(rotations: readonly VoiceRotations[] = []): SaveGame | null {
  if (!save) return null
  const written = writeBack(voiced(save.squad, rotations), fieldedAt(save.position))
  pending = { ...save, squad: markFront(written) }
  return pending
}

/** The debrief took the result — CONTINUE on a win, EDIT SQUAD on a loss: it
 * is the campaign now. */
export function acceptMission(): SaveGame | null {
  if (!pending) return save
  save = pending
  pending = null
  return save
}

/** The debrief chose RETRY: the result is thrown away and the save
 * stands as the mission found it — the battle's fall marks included, and any
 * loss mark an earlier EDIT SQUAD left, because RETRY's rollback copies back
 * the record START MISSION backed up (`debrief/edit-squad.md` § RETRY,
 * 0x450954..0x45095F). */
export const discardMission = (): void => {
  pending = null
  if (save) save = { ...save, squad: save.squad.map((pig) => ({ ...pig, fell: -1 })) }
}

/**
 * A squad edit off the pig menu — promote, rename, swap (`lib/game/promotion`)
 * — or the cheat's jump, applied to the live campaign. A refused edit (null
 * from the rule) changes nothing and returns null so the screen can say no.
 */
export function amend(edit: (save: SaveGame) => SaveGame | null): SaveGame | null {
  if (!save) return null
  const changed = edit(save)
  if (!changed) return null
  save = changed
  return save
}

/**
 * PLAY TRAINING MISSION? was answered: the campaign takes the answer before
 * the launch (`answerTraining` in lib/game/save.ts holds the rule — YES leaves
 * position 0, NO steps it to 1, the exe's own write at 0x42C37E).
 */
export function answerTraining(answer: TrainingAnswer): SaveGame | null {
  if (save) save = answered(save, answer, new Date().toISOString())
  return save
}
