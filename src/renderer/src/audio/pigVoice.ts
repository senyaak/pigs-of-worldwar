// What a pig SAYS.
//
// Not the sergeant (audio/speech.ts) — the pigs' own barks, and like the
// sergeant's they are loose WAVs rather than a bank. `0x43af70` builds the
// path out of five pieces (0x4c2aac "speech", 0x4c2aa0 "\sku1\pig", a "0" pad
// below ten, the number, and a separator), and the install agrees exactly:
//
//     Speech/Sku1/Pig{NN}/{NN}{LANG}{CC}{VV}.wav
//
// with **NN the PIG's OWN** voice — read 2026-08-24 and corrected: the record
// `[pig+0x3CC]` points at is not a squad's but the pig's own 64-byte ROSTER
// SLOT (all four spawn sites hand the constructor `&team.slot[n]`), so
// `[pig+0x1e8] = [slot+2]` is the pig's IDENTITY and `[pig+0x1e9] =
// [slot+3]` its LANGUAGE. The one writer is the identity roller 0x482520:
// the voice is the NAME-TABLE ROW's own identity — name k always speaks
// Pig{k+1} — and the language is `Team::SkinOf(nation)`
// (lib/game/nations.ts, `SKIN_SPEECH`). The whole chain is `speech/pigs.md`.
//
// Nine voices ship, six languages apiece (the rows of 0x4c2988: EN AM FR GE
// RU JA TL, of which TL ships nothing), five categories of six lines.
//
// **And every rotation is PER PIG**, not per side — three counters in three
// bytes of that one slot — which is why two pigs of a side say consecutive
// lines rather than the same one. The exe carries them between missions, the
// save being the team record dumped whole, and so does the campaign here: the
// battle hands each of its own pigs' rotations in, and reads them back out at
// the end for the save (lib/game/voiceRotations.ts, lib/game/roster.ts).
//
// ## Which line, and the counter that picks it
//
// The caller passes a LINE NUMBER and the builder turns it into a category
// and a variant (0x43b215, speech/pigs.md § Which line): a line above 6 moves
// to the next category and counts from 1 again, the category then goes up by
// one more, and a category past 5 wraps round to 1 —
//
// so with the firing call's `category = 1` a line of 1..12 lands on category
// **02** for the first six and **03** for the second. Twelve barks, and the
// caller walks them in strict rotation rather than at random: the squad
// record's own byte 5 counts 0..11 and wraps (0x4694a1), and the gun arm of
// `Pig::Fire` passes `counter + 1` (0x46946d).
//
// The remake keeps the rotations per PIG, by the battle's `PigId`, the way
// the exe keeps them on each pig's own slot.
//
// ## Where it is heard from
//
// A pig's line is heard from the pig: faded by its distance from the camera
// and panned by its bearing as it starts, and again at every battle step while
// it plays, at the recording's own speed — `speech/pig-line-placing.md`,
// placed by audio/linePlace.ts.

import { battleSteps } from './battleSteps'
import { playHoldable } from './holdable'
import type { Holdable } from './holdable'
import { createLineOut, linePlaced } from './linePlace'
import type { LineOut } from './linePlace'
import { context, speechOut, wakeAudio } from './mixer'
import type { Aside } from './placing'
import { SKIN_SPEECH } from '../../../lib/game/nations'
import { Rotation, freshRotations, nextLine } from '../../../lib/game/voiceRotations'
import type { VoiceRotations } from '../../../lib/game/voiceRotations'
import type { PigId } from '../../../lib/game/events'
import { reportFailure } from '../failures/report'
import { createPigLines } from './pigLines'
import type { PigLine, PigLineGates } from './pigLines'

/**
 * How loud a pig line is played, on the exe's scale where 100 is nominal: the
 * builder's sixth argument (`speech/pig-line-placing.md`), kept on the line's
 * slot as its base volume (0x43D462) and faded from it by the distance at
 * every step (audio/linePlace.ts). All four callers pass 100 (0x469439,
 * 0x469491, 0x46F936, 0x47252A)…
 */
export const LINE_VOLUME = 100
/**
 * …but for the TURN's opening line of a pig inside a vehicle or a building,
 * `[pig+0x2EC]` 3 or 4, which passes 50 (0x4724FE, 0x47255B; `speech/pigs.md`,
 * `anim/idle.md`). Which it is is audio/pigNoise.ts's to say, beside the
 * poisoned pig's P_SICK that the same test makes quieter.
 */
export const SHELTERED_TURN_VOLUME = 50

/** What a pig speaks where nothing says otherwise — the British row. */
const DEFAULT_LANGUAGE = SKIN_SPEECH[0]
/** Six variants a category, five categories — the shipped layout. */
const VARIANTS = 6

/**
 * The category `Pig::Fire` passes for a gun's twelve lines, one a shot, in
 * order (`Rotation.Fire`): `category = 1` is what puts them in files 02 and
 * 03 (0x46946d). The MELEE arm makes the identical call on the identical
 * counter (0x469444), so a swing's battle cry is the next line of the same
 * twelve — one rotation for both (lib/game/attack.ts).
 */
const FIRE_CATEGORY = 1

/**
 * The line numbers `Pig::React(7)` walks at the TOP OF A TURN — and this arm
 * passes **category 0**, which is not a category at all but the builder's own
 * signal to pick the line off the pig's HEALTH (0x43b1e3, speech/pigs.md
 * § Which line): above 0xC80 it keeps the line, above 0x500 it takes the
 * line two on, and otherwise the line four on —
 *
 * and `category++` afterwards makes every one of them file **01** — the
 * category nothing had been placed in. The exe stores health in 128ths of a
 * point (lib/game/health.ts), so 0xC80 is **25** whole points and 0x500 is
 * **10**: an absolute pair of thresholds, not a fraction of the class's own
 * ceiling.
 *
 * The line inside a band is a rotation like the firing one, but over **two**
 * rather than twelve (`Rotation.Turn`): the counter is the slot's byte 4 and
 * it wraps above 1 (0x472589). So a healthy pig alternates 01 and 02, a hurt
 * one 03 and 04, and one nearly out of it 05 and 06.
 */
const TURN_CATEGORY = 0
/** Whole points, the exe's 0xC80 and 0x500 out of 128ths (0x43b1e3). */
export const TURN_HEALTHY = 25
export const TURN_HURT = 10

/**
 * The line numbers a pig DIES on — files **04** and **05**, the two
 * categories the notes had left unplaced. Read at the state 6 → 7 edge
 * (0x46f947, right after the dying clip is picked): `0x43AF70(pig, 3,
 * [slot+6]+1, …)` — category 3, twelve lines, walked in strict rotation on
 * the slot's OWN byte 6 (wraps past 11 at 0x46f95c, `Rotation.Death`), the
 * third counter beside the shot's and the turn's. A DROWNED pig plays
 * `P_DROWN` instead and a gassed one `P_SICK` (0x46F920) — the phrase is the
 * dry, unpoisoned death's, and which it is is audio/pigNoise.ts's to say.
 */
const DEATH_CATEGORY = 3

/** How many voices ship: Speech/Sku1/Pig01..Pig09. */
export const VOICES = 9

/**
 * A pig's IDENTITY into the folder number — the exe's own `Pig{k+1}` for
 * name row k (0x48263f writes `[row+8]` and the shipped rows are
 * `{k,k,k,nation}`). Wrapped, because a DRAFT pig has no name row and falls
 * back on its slot (lib/game/muster.ts).
 */
export const voiceFor = (identity: number): number => (Math.max(0, identity) % VOICES) + 1

/** One line asked for and not refused: its file, its volume, and how it was
 * last placed (audio/linePlace.ts). */
export interface PigSaid {
  file: string
  volume: number
  /** Its volume after the falloff, 0..100, before the speech mixer. */
  heard: number
  /** −100..100, the right speaker positive. */
  pan: number
}

/** Where `pig` is by the camera's compass now, or null when nothing can say
 * (audio/placing.ts, `asideOf`). */
export type WhereIs = (pig: PigId) => Aside | null

/** `fire`, `turn` and `death` settle once the line has started or been given
 * up — refused, cut while it loaded — and not at its end. */
export interface PigVoice {
  /** Say this pig's next firing line — a shot's or a swing's, the one
   * rotation. `pig` is who says it, `voice` its own 1..9 (the battle carries
   * it, lib/game/game.ts) and `language` its side's row. */
  fire(pig: PigId, voice: number, language?: string): Promise<void>
  /**
   * …and the line at the TOP OF A TURN, which the pig's own health picks.
   *
   * **Only a HUMAN's pig says one.** The exe's own arm splits on the side's
   * kind before it gets here (`cmp eax,2` at 0x4724e5; `army/team-kind.md`):
   * the computer's pig gets a plain hum instead, which is the bank's business
   * rather than the voice's (audio/battleSound.ts).
   *
   * `volume` is `LINE_VOLUME`, or `SHELTERED_TURN_VOLUME` for a pig inside a
   * vehicle or a building (audio/pigNoise.ts, `turnNoise`).
   */
  turn(pig: PigId, voice: number, health: number, volume: number, language?: string): Promise<void>
  /** …and the DEATH line, spoken as the dying clip starts (the `dying`
   * event, lib/game/corpses.ts) — never at the blow, and never for a
   * drowned or a poisoned pig, whose noise is the gurgle or P_SICK
   * (audio/pigNoise.ts). */
  death(pig: PigId, voice: number, language?: string): Promise<void>
  /** Where `pig` stands in its three lines now — what the campaign saves
   * when the mission is won (lib/game/voiceRotations.ts). */
  rotations(pig: PigId): VoiceRotations
  /** Every file played, in order: the only way a spec can hear this. */
  spoken(): string[]
  /** …and each with the volume it was asked at, and as it was last placed. */
  said(): PigSaid[]
  /** The battle has got to this step of the engine's: the line up is placed
   * again from where its pig and the camera stand, once a battle step (the
   * manager's update 0x43C2C0 → 0x43D250, 0x43C2FE..0x43C329). */
  update(engineSteps: number): void
  /** Whether a line is still going. The SHOT waits for it (lib/game/shot.ts). */
  saying(): boolean
  /** The pig with a line of its own still going, at most one — the exe's
   * speech handle `[pig+0x24]`, held from the line's start (0x43C059) to its
   * end or its cut (0x43DE26), which is what flaps a pig's lips
   * (lib/game/face/roll.ts). */
  speakers(): ReadonlySet<PigId>
  /** SPEECH turned off in the pause: the pig line up is cut short
   * (0x43C270([mgr+0x148]) at 0x492406), and a shot it held goes — a line the
   * pause holds among them, which nothing brings back. */
  speechOff(): void
  /** The pause opens: the line up stops dead, its place kept, and one still
   * loading waits (0x43CFC0(1) at 0x43A69F; audio/holdable.ts). It stays up,
   * so a shot it holds waits on. */
  hold(): void
  /** The pause closes: the held line carries on from the syllable it stopped
   * at (0x43CFC0(0) at 0x43A754). */
  resume(): void
  dispose(): void
}

/**
 * A line number into a file name, the builder's own arithmetic (0x43b215).
 */
export function voiceFile(
  voice: number,
  line: number,
  category = FIRE_CATEGORY,
  language: string = DEFAULT_LANGUAGE
): string {
  let step = line
  let group = category
  if (step > VARIANTS) {
    group++
    step -= VARIANTS
  }
  group++
  if (group > 5) group = 1
  const nn = String(voice).padStart(2, '0')
  const cc = String(group).padStart(2, '0')
  const vv = String(step).padStart(2, '0')
  return `Speech/Sku1/Pig${nn}/${nn}${language}${cc}${vv}.wav`
}

/**
 * `seeded` is where each pig stands in its lines as the battle opens — the
 * campaign's own pigs off the save; a pig it does not name starts fresh, as
 * `Pig::Init` leaves a slot (lib/game/voiceRotations.ts).
 *
 * `gates` say whether the sergeant or the training instructor is talking and
 * whether SPEECH is on: no pig line starts under him or with SPEECH off
 * (audio/pigLines.ts).
 *
 * `where` says where a pig is by the camera's compass, which places its line
 * (audio/linePlace.ts).
 */
export function createPigVoice(
  seeded: ReadonlyMap<PigId, VoiceRotations>,
  gates: PigLineGates,
  where: WhereIs
): PigVoice {
  const buffers = new Map<string, AudioBuffer | null>()
  const heard: PigSaid[] = []
  /** `[slot+4..+6]`, one set a PIG: the turn's over two, the attack's and the
   * death's over twelve. Three counters, because the exe keeps them in three
   * bytes: a shot must not step a turn's line on. */
  const rotations = new Map<PigId, VoiceRotations>(
    [...seeded].map(([pig, at]) => [pig, { ...at }])
  )
  const rotationsOf = (pig: PigId): VoiceRotations => rotations.get(pig) ?? freshRotations()
  /** The line `pig`'s `which` rotation names now, and the rotation stepped. */
  const step = (pig: PigId, which: Rotation): number => {
    const next = nextLine(rotationsOf(pig), which)
    rotations.set(pig, next.rotations)
    return next.line
  }
  let disposed = false

  /**
   * The ONE pig line up — what the SHOT waits for and whose lips move. Play:
   * "надо ждать пока свинья договорит фразу, только потом стрелять." Held
   * until the file ends rather than timed, because the file's own length is
   * the answer and it is different for every line (0.2 s to 5.7 s over the
   * shipped set).
   *
   * It is up the moment the line is ASKED for, not when the buffer is ready:
   * a file still loading is a pig about to speak, and letting the shot
   * through in that window is the very race this closes.
   *
   * One at a time, as the exe's manager has it: a new pig line cuts the one
   * up, and none starts under the sergeant's or with SPEECH off
   * (audio/pigLines.ts).
   */
  const lines = createPigLines(gates)
  /** What is sounding for each line that got going. */
  const sounding = new Map<PigLine, Holdable>()
  /** The pause holds the line up, and one whose file lands meanwhile waits. */
  let held = false
  /** The line up, what the debug read says of it, and its way to the
   * speakers once it sounds: what the steps place again. */
  let placing: { line: PigLine; said: PigSaid; out: LineOut | null } | null = null
  /** The battle step the line was last placed at. */
  let placedStep = 0
  /** Place the line up again, from where its pig is now. A pig nothing can
   * place leaves its line where it last was. */
  const replace = (): void => {
    if (placing === null || !lines.current(placing.line)) return
    const at = where(placing.line.pig)
    if (at === null) return
    const placed = linePlaced(placing.said.volume, at, false)
    placing.said.heard = placed.heard
    placing.said.pan = placed.pan
    if (placing.out !== null) placing.out.set(placed)
  }
  /** Cut `line` short: stopped if it got going, never started if not. */
  const cut = (line: PigLine): void => {
    const going = sounding.get(line)
    sounding.delete(line)
    if (going) going.stop()
  }

  const start = (path: string, line: PigLine): void => {
    // Cut while its file loaded: a newer line has the manager now.
    if (!lines.current(line)) return
    const ctx = context()
    const buffer = buffers.get(path)
    const out = speechOut()
    if (!ctx || !buffer || !out || disposed || placing === null || placing.line !== line) {
      lines.end(line)
      return
    }
    // Chromium keeps the context suspended until the page has been clicked.
    wakeAudio()
    // Placed as the line was asked for, or since by a step (audio/linePlace.ts).
    const placed = createLineOut(ctx, out)
    placed.set(placing.said)
    placing.out = placed
    const ended = (): void => {
      sounding.delete(line)
      lines.end(line)
    }
    // At the recording's own rate: 0x43D180 is given 100 (0x43B455), and no
    // pitch reaches the line.
    sounding.set(line, playHoldable(ctx, buffer, placed.input, ended, held))
  }

  const load = async (path: string): Promise<void> => {
    if (buffers.has(path)) return
    const file = await window.api.loadSound(path)
    if (!file.ok) {
      reportFailure('loading a pig voice', file.error)
      buffers.set(path, null)
      return
    }
    const ctx = context()
    if (!ctx || disposed) return
    try {
      // decodeAudioData detaches the buffer it is given, so it gets a copy.
      const bytes = new Uint8Array(file.data)
      buffers.set(path, await ctx.decodeAudioData(bytes.buffer as ArrayBuffer))
    } catch (error) {
      reportFailure(`decoding the pig voice ${path}`, error)
      buffers.set(path, null)
    }
  }

  /**
   * Ask for one file: refused under the sergeant's line or with SPEECH off,
   * and otherwise the current line from the ASK, cutting the pig line before
   * it, loaded if new.
   * The caller has stepped the rotation already, refused or not: none of the
   * exe's four callers reads what 0x43AF70 returns (`speech/line-handle.md`,
   * 0x469449, 0x4694A1, 0x46F94C, 0x472570).
   */
  const speak = (path: string, pig: PigId, volume: number): Promise<void> => {
    const asked = lines.ask(pig)
    if (!asked) return Promise.resolve()
    if (asked.cut) cut(asked.cut)
    const { line } = asked
    // Placed as it starts, the camera as it stands now (0x43BD70,
    // 0x43BF20..0x43C1F1). A pig nothing can place is not heard until a step
    // can.
    const at = where(pig)
    if (at === null) console.warn(`pig ${pig}'s line ${path} was said from nowhere`)
    const placed = at === null ? { heard: 0, pan: 0 } : linePlaced(volume, at, true)
    const said: PigSaid = { file: path, volume, ...placed }
    heard.push(said)
    placing = { line, said, out: null }
    if (!buffers.has(path)) return load(path).then(() => start(path, line))
    start(path, line)
    return Promise.resolve()
  }

  return {
    fire(pig, voice, language = DEFAULT_LANGUAGE) {
      if (disposed) return Promise.resolve()
      return speak(voiceFile(voice, step(pig, Rotation.Fire), FIRE_CATEGORY, language), pig, LINE_VOLUME)
    },
    turn(pig, voice, health, volume, language = DEFAULT_LANGUAGE) {
      if (disposed) return Promise.resolve()
      const band = health > TURN_HEALTHY ? 0 : health > TURN_HURT ? 2 : 4
      return speak(voiceFile(voice, step(pig, Rotation.Turn) + band, TURN_CATEGORY, language), pig, volume)
    },
    death(pig, voice, language = DEFAULT_LANGUAGE) {
      if (disposed) return Promise.resolve()
      return speak(voiceFile(voice, step(pig, Rotation.Death), DEATH_CATEGORY, language), pig, LINE_VOLUME)
    },
    rotations: (pig) => ({ ...rotationsOf(pig) }),
    spoken: () => heard.map((said) => said.file),
    said: () => heard.map((said) => ({ ...said })),
    update(engineSteps) {
      const to = battleSteps(engineSteps)
      if (to === placedStep) return
      placedStep = to
      replace()
    },
    saying: () => lines.speaker() !== null,
    speakers: () => {
      const pig = lines.speaker()
      return new Set(pig === null ? [] : [pig])
    },
    speechOff() {
      held = false
      const up = lines.cut()
      if (up) cut(up)
    },
    hold() {
      held = true
      for (const going of sounding.values()) going.hold()
    },
    resume() {
      held = false
      for (const going of sounding.values()) going.resume()
    },
    dispose() {
      disposed = true
      placing = null
      lines.clear()
      sounding.clear()
      buffers.clear()
    }
  }
}
