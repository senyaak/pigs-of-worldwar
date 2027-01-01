// PHASE 002 (domain) — WHO SPEAKS, and IN WHAT. Pure: file names and table
// lookups, no audio context and no install.
//
// The read is `speech/pigs.md` (2026-08-24): the record a battle pig points
// at is its own 64-byte ROSTER SLOT, so the voice is the PIG'S IDENTITY —
// its row in the nation's name table, name k speaking Pig{k+1} — and the
// language is `Team::SkinOf(nation)`. Both used to be the SIDE's index, which
// is why every nation sounded English.
//
// …and WHEN a noise speaks in the voice's place: a poisoned pig's turn and
// death are P_SICK, never P_COUGH1 (`anim/faces.md`, audio/pigNoise.ts).

import { test, expect } from '@playwright/test'

import {
  createPigVoice,
  voiceFile,
  voiceFor,
  VOICES,
  LINE_VOLUME,
  SHELTERED_TURN_VOLUME
} from '../src/renderer/src/audio/pigVoice'
import type { WhereIs } from '../src/renderer/src/audio/pigVoice'
import { createPigLines } from '../src/renderer/src/audio/pigLines'
import type { PigLine, PigLineGates, PigLines } from '../src/renderer/src/audio/pigLines'
import { SKIN_SPEECH, speechOf, LARD } from '../src/lib/game/nations'
import { mapSquads } from '../src/lib/game/muster'
import type { Team } from '../src/lib/game/teams'
import type { MapObject } from '../src/lib/formats/pog'
import type { BattleEvent, PigId } from '../src/lib/game/events'
import { deathNoise, turnNoise } from '../src/renderer/src/audio/pigNoise'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { Place } from '../src/renderer/src/audio/ears'
import { Rotation, ROTATION_LINES, freshRotations, nextLine } from '../src/lib/game/voiceRotations'
import type { VoiceRotations } from '../src/lib/game/voiceRotations'
import { earsThat, noted } from './listening'

test('a NAME keeps its voice, whoever fields it', { tag: '@nodata' }, () => {
  // The identity is 0-based and the folder 1-based: row 0 speaks Pig01.
  expect(voiceFor(0)).toBe(1)
  expect(voiceFor(8)).toBe(VOICES)
  // Past the nine it wraps rather than asking for a folder that is not there.
  expect(voiceFor(VOICES)).toBe(1)
})

test('the file name is the builder\'s own arithmetic, in the side\'s tongue', { tag: '@nodata' }, () => {
  // A firing line (category 1): lines 1..6 land in file 02, 7..12 in 03 —
  // `if (line > 6) { category++; line -= 6 } category++` (0x43b215).
  expect(voiceFile(1, 1)).toBe('Speech/Sku1/Pig01/01EN0201.wav')
  expect(voiceFile(1, 7)).toBe('Speech/Sku1/Pig01/01EN0301.wav')
  // The TURN line passes category 0, which becomes file 01.
  expect(voiceFile(3, 2, 0)).toBe('Speech/Sku1/Pig03/03EN0102.wav')
  // …and the language is pasted where the exe pastes it, between the folder
  // number and the category.
  expect(voiceFile(3, 2, 0, 'RU')).toBe('Speech/Sku1/Pig03/03RU0102.wav')
  expect(voiceFile(9, 12, 3, 'JA')).toBe('Speech/Sku1/Pig09/09JA0506.wav')
})

test('a nation speaks its SKIN\'s row, and Lard falls back to English', { tag: '@nodata' }, () => {
  // Nation order is British, French, American, Russian, Japanese, German;
  // skin order is British, American, French, German, Russian, Japanese — so
  // the two disagree in the middle, and this is the disagreement.
  expect(speechOf(0)).toBe('EN')
  expect(speechOf(1)).toBe('FR')
  expect(speechOf(2)).toBe('AM')
  expect(speechOf(3)).toBe('RU')
  expect(speechOf(4)).toBe('JA')
  expect(speechOf(5)).toBe('GE')
  // TL ships no files at all and the exe never selects it: Lard pigs speak
  // their own origin's (unit/finalArmy.spec.ts). Asked for Lard itself, which
  // no pig's origin is, the remake says English.
  expect(speechOf(LARD)).toBe('EN')
  expect(SKIN_SPEECH).not.toContain('TL')
})

/** A spawn marker, the way unit/nations.spec.ts builds one: the side is a
 * flag BIT and the campaign's own is field 28. */
const marker = (side: number, player: boolean, x = 0): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = player ? 1 : 0
  return {
    name: 'GR_ME',
    id: x,
    type: 0,
    x,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: 1 << (8 + side),
    contents: null,
    fields
  } as unknown as MapObject
}

test('a squad hands each pig the voice its name ROW earns', { tag: '@nodata' }, () => {
  const teams: Team[] = [
    { name: 'TOMMYS', pigNames: ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY'] },
    { name: 'LES', pigNames: ['PIERRE', 'JACQUES', 'ANDRE', 'RENE', 'CLAUDE', 'MARCEL', 'LUC', 'YVES', 'GUY'] }
  ]
  const objects = [
    marker(0, true, 1),
    marker(0, true, 2),
    marker(5, false, 3),
    marker(5, false, 4)
  ]
  // The CAMPAIGN's own side is fielded off the roster, each pig with its
  // row's identity — so BASIL keeps BASIL's voice even though it stands in
  // slot 0 of a three-pig mission (exe: speech/pigs.md, the voice is
  // `[slot+2]` + 1).
  const squads = mapSquads(objects, teams, [0, 1], {
    name: 'MINE',
    pigs: [
      { name: 'BASIL', pigClass: 0, rotations: freshRotations(), identity: 2, origin: 0 },
      { name: 'JONES', pigClass: 0, rotations: freshRotations(), identity: 0, origin: 0 }
    ]
  })
  expect(squads[0].pigVoices).toEqual([3, 1])
  // The enemy's are rolled, and each name still brings its own voice (exe:
  // 0x482604..0x48263F, one row gives both).
  expect(squads[1].pigVoices).toEqual(squads[1].pigNames.map((name) => teams[1].pigNames.indexOf(name) + 1))
})

test('a DRAFTED pig, whose name is nobody\'s row, speaks with its identity', { tag: '@nodata' }, () => {
  const teams: Team[] = [
    { name: 'TOMMYS', pigNames: ['JONES', 'DEN', 'BASIL'] },
    { name: 'LES', pigNames: ['PIERRE', 'JACQUES'] }
  ]
  const objects = [marker(0, true, 1), marker(0, true, 2), marker(5, false, 3)]
  const squads = mapSquads(objects, teams, [0, 1], {
    name: 'MINE',
    pigs: [
      { name: 'DRAFT1', pigClass: 0, rotations: freshRotations(), identity: 1, origin: 0 },
      { name: 'BASIL', pigClass: 0, rotations: freshRotations(), identity: 2, origin: 0 }
    ]
  })
  // exe: speech/pigs.md — the voice is the slot's identity `[slot+2]` + 1,
  // which `Recruit` gives a draft like any pig (0x482765), whatever its name.
  expect(squads[0].pigVoices).toEqual([2, 3])
})

// ——— the TURN's opening, by side: a human's pig speaks, the computer's hums ———

/** Which side's turn it is: the exe splits on the side's kind, 2 the
 * computer and 0 or 1 a human (army/team-kind.md, 0x4724E2). */
enum Side {
  Human,
  Computer
}

const turn = (side: Side, poisoned: boolean, sheltered = false) =>
  turnNoise({ computer: side === Side.Computer, poisoned, sheltered })

test('#457 R1 a turn opens by its side: a human\'s pig speaks its line, the computer\'s hums P_HMMM', { tag: '@nodata' }, () => {
  // exe: anim/idle.md row 7, 0x4724E2 (`army/team-kind.md`) — kind 2 goes to
  // 0x4725BE, the computer's arm; 0 and 1, a human's, fall through to the line.
  // A human's pig says its line at 100 in the open (0x47252A)…
  expect(turn(Side.Human, false)).toEqual({ speaks: true, volume: 100 })
  // …and 50 inside a vehicle or a building (0x4724FE, 0x47255B).
  expect(turn(Side.Human, false, true)).toEqual({ speaks: true, volume: 50 })
  // exe: anim/idle.md row 7, 0x4725FB..0x4725FF — the computer's pig: sound
  // 0x45 P_HMMM at 60, pitched 90 + (rand & 15) (0x4725F6), and no line…
  const hum = { speaks: false, cue: { sound: 'P_HMMM', volume: 60, pitch: 90, jitter: 15, place: Place.Riding } }
  expect(turn(Side.Computer, false)).toEqual(hum)
  // …with no test for inside: the same hum in a vehicle or a building.
  expect(turn(Side.Computer, false, true)).toEqual(hum)
  // exe: 0x472609 into 0x472613 — the computer's poisoned pig: P_SICK at 90.
  expect(turn(Side.Computer, true)).toEqual({
    speaks: false,
    cue: { sound: 'P_SICK', volume: 90, pitch: 90, jitter: 15, place: Place.Riding }
  })
  // exe: 0x472628, 0x4725B0 — a human's poisoned pig: P_SICK at 90, 60 inside.
  expect(turn(Side.Human, true)).toEqual({
    speaks: false,
    cue: { sound: 'P_SICK', volume: 90, pitch: 90, jitter: 15, place: Place.Riding }
  })
  expect(turn(Side.Human, true, true)).toEqual({
    speaks: false,
    cue: { sound: 'P_SICK', volume: 60, pitch: 90, jitter: 15, place: Place.Riding }
  })
})

// ——— a POISONED pig: P_SICK in place of its voice, and never a cough ———

test('a poisoned pig\'s turn opens on P_SICK, the speaking arm\'s and the hum\'s', { tag: '@nodata' }, () => {
  // exe: anim/faces.md, 0x47262C — sound 0x52 P_SICK at 0x5A, pitch
  // 0x5A + (rand & 0xF), in place of the human's line, in the open…
  const sick = { speaks: false, cue: { sound: 'P_SICK', volume: 90, pitch: 90, jitter: 15, place: Place.Riding } }
  expect(turn(Side.Human, true)).toEqual(sick)
  // …and in place of the computer's hum (the 0x4725CE test lands on the same call)…
  expect(turn(Side.Computer, true)).toEqual(sick)
  // …which does not ask about a shelter: only the human's arm does (0x4724FE).
  expect(turn(Side.Computer, true, true)).toEqual(sick)
  // exe: anim/faces.md, 0x4725B4 — the human's pig inside a vehicle or a
  // building plays it at 0x3C.
  expect(turn(Side.Human, true, true)).toEqual({
    speaks: false,
    cue: { sound: 'P_SICK', volume: 60, pitch: 90, jitter: 15, place: Place.Riding }
  })
  // exe: anim/faces.md, 0x473A1B — P_COUGH1's only site is on no clip.
  for (const side of [Side.Human, Side.Computer])
    for (const poisoned of [true, false])
      for (const sheltered of [true, false]) {
        const noise = turn(side, poisoned, sheltered)
        if (!noise.speaks) expect(noise.cue.sound).not.toBe('P_COUGH1')
      }
})

// ——— a SHELTERED pig: its turn line at half volume ———

test('a pig\'s turn line plays at 50 inside a vehicle or a building, 100 in the open', { tag: '@nodata' }, () => {
  // exe: speech/pigs.md and speech/pig-line-placing.md, 0x47255B — the
  // builder's volume, argument 6, is 50 for the turn's opening line while the
  // pig is inside a vehicle or a building (`[pig+0x2EC]` 3 or 4, 0x4724FE)…
  expect(turn(Side.Human, false, true)).toEqual({ speaks: true, volume: 50 })
  expect(SHELTERED_TURN_VOLUME).toBe(50)
  // …and 100 in the open (exe: 0x47252A), as at every other caller
  // (0x469439 the swing, 0x469491 the shot, 0x46F936 the death).
  expect(turn(Side.Human, false, false)).toEqual({ speaks: true, volume: 100 })
  expect(LINE_VOLUME).toBe(100)
  // The computer's arm says no line and asks about no shelter (exe:
  // anim/idle.md, 0x4725BE..0x4725FF): P_HMMM at 60 either way.
  expect(turn(Side.Computer, false, true)).toEqual(turn(Side.Computer, false, false))
  // UNCHANGED: a poisoned pig's P_SICK, 60 inside and 90 in the open
  // (exe: anim/faces.md, 0x4725B4, 0x47262C) — the test above.
})

/** The volume a human pig's turn line is asked at, as the battle's sound
 * asks it (audio/battleSound.ts, `turnBegan`). */
const turnVolume = (sheltered: boolean): number => {
  const noise = turn(Side.Human, false, sheltered)
  if (!noise.speaks) throw new Error('an unpoisoned human pig says no line')
  return noise.volume
}

test('the voice plays the turn line at the volume it is given, and every other line at 100', { tag: '@nodata' }, async () => {
  // The line's file is loaded through the preload's `loadSound`. Here the file
  // never arrives, so nothing is decoded or played and only what was asked is
  // kept — whatever audio context an earlier spec in this worker left the
  // bank (unit/audioFocus.spec.ts leaves its stand-in for the whole worker).
  const host = globalThis as unknown as { window?: unknown }
  host.window = { api: { loadSound: () => new Promise<never>(() => {}) } }
  try {
    const voice = createPigVoice(new Map(), open, atTheCamera)
    voice.turn(7, 1, 100, turnVolume(true))
    voice.turn(8, 2, 100, turnVolume(false))
    voice.fire(7, 1)
    voice.death(8, 2)
    expect(voice.said()).toEqual([
      // exe: 0x47255B — 50 inside a vehicle or a building…
      { file: 'Speech/Sku1/Pig01/01EN0101.wav', volume: 50, heard: 50, pan: 0 },
      // …0x47252A, 100 in the open…
      { file: 'Speech/Sku1/Pig02/02EN0101.wav', volume: 100, heard: 100, pan: 0 },
      // …and 100 for the shot (0x469491) and the death (0x46F936). At the
      // camera nothing falls off (speech/pig-line-placing.md § The numbers).
      { file: 'Speech/Sku1/Pig01/01EN0201.wav', volume: 100, heard: 100, pan: 0 },
      { file: 'Speech/Sku1/Pig02/02EN0401.wav', volume: 100, heard: 100, pan: 0 }
    ])
    expect(voice.spoken()).toEqual(voice.said().map((said) => said.file))
    voice.dispose()
  } finally {
    delete host.window
  }
})

test('a poisoned pig dies on P_SICK, not its line; a drowned one only gurgles', { tag: '@nodata' }, () => {
  // Unpoisoned and dry, unchanged: the death line (exe: speech/pigs.md, 0x46F947).
  expect(deathNoise({ wet: false, poisoned: false })).toEqual({ speaks: true, volume: 100 })
  // exe: anim/faces.md, 0x46F881 → 0x46F920 — sound 0x52 at 0x64, pitch 0x64,
  // then a jump past the line's call (0x46F925 → 0x46F965).
  expect(deathNoise({ wet: false, poisoned: true })).toEqual({
    speaks: false,
    cue: { sound: 'P_SICK', volume: 100, pitch: 100, place: Place.Riding }
  })
  // exe: 0x46f854 — the drown's P_DROWN at pitch 0x5A jumps to 0x46F965 before
  // the poison is tested, so the gurgle wins (anim/faces.md's dying arm).
  const drown = { speaks: false, cue: { sound: 'P_DROWN', volume: 100, pitch: 90, place: Place.Point } }
  expect(deathNoise({ wet: true, poisoned: false })).toEqual(drown)
  expect(deathNoise({ wet: true, poisoned: true })).toEqual(drown)
})

test('the dying is HEARD: P_SICK for the poisoned body, nothing from the bank for a dry one', { tag: '@nodata' }, () => {
  const played: { name: string; gain: number; rate: number }[] = []
  const ears = earsThat((ask) => void played.push(noted(ask)))
  const audio = createBattleAudio(ears)
  const dying = (poisoned: boolean): BattleEvent => ({
    kind: 'dying',
    pig: 1,
    player: 0,
    voice: 1,
    origin: 0,
    wet: false,
    poisoned
  })
  // A dry, healthy death is the voice's business, not the bank's.
  audio.listen(dying(false))
  expect(played).toEqual([])
  // exe: anim/faces.md, 0x46F920 — P_SICK at volume 0x64, pitch 0x64.
  audio.listen(dying(true))
  expect(played).toEqual([{ name: 'P_SICK', gain: 1, rate: 1 }])
})

/** The lines one rotation names over `times` calls, from `from`. */
const walk = (from: VoiceRotations, which: Rotation, times: number): { lines: number[]; at: VoiceRotations } => {
  const lines: number[] = []
  let at = from
  for (let i = 0; i < times; i++) {
    const next = nextLine(at, which)
    lines.push(next.line)
    at = next.rotations
  }
  return { lines, at }
}

test('each rotation walks its own lines in order and wraps', { tag: '@nodata' }, () => {
  // The attack's: `[slot+5] + 1` passed (0x46946d), the byte stepped and
  // wrapped past 11 (0x4694b1) — lines 1..12, then 1 again.
  expect(walk(freshRotations(), Rotation.Fire, 13).lines).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1])
  // The death's: `[slot+6] + 1` (0x46F947), wrapped past 11 (0x46f95c).
  expect(walk(freshRotations(), Rotation.Death, 13).lines).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1])
  // The turn's: `[slot+4] + 1` (0x47256B), wrapped above 1 (0x472580..0x472589).
  expect(walk(freshRotations(), Rotation.Turn, 3).lines).toEqual([1, 2, 1])
  expect(ROTATION_LINES).toEqual({ [Rotation.Turn]: 2, [Rotation.Fire]: 12, [Rotation.Death]: 12 })
})

test('the three are three bytes: stepping one leaves the others', { tag: '@nodata' }, () => {
  const { at } = walk(freshRotations(), Rotation.Fire, 5)
  expect(at).toEqual({ [Rotation.Turn]: 0, [Rotation.Fire]: 5, [Rotation.Death]: 0 })
  // …and a pig the save says has fired five times opens the next mission on
  // its SIXTH line, not its first — the save is the slot (0x42C414).
  expect(nextLine(at, Rotation.Fire).line).toBe(6)
  expect(nextLine(at, Rotation.Turn).line).toBe(1)
})

// ——— ONE LINE AT A TIME: the manager's current line (audio/pigLines.ts) ———
//
// The line test 0x43BB10 looks at the manager's ONE current line
// `[mgr+0x148]`, whoever started it, and takes no pig (read whole,
// 0x43BB10..0x43BB7A, `speech/line-handle.md` § When no line starts). The
// pigs' builder refuses on 2 or 3 — the instructor's or the sergeant's line
// still playing — and on 1, a pig's line, it goes on and cuts it.

/** Every pig where the camera is: its line neither falls off nor pans
 * (unit/pigLinePlacing.spec.ts places them). */
const atTheCamera: WhereIs = () => ({ distance: 0, bearing: 0 })

/** No sergeant talking and SPEECH on: nothing at the head refuses. */
const open: PigLineGates = { sergeant: () => false, speechOn: () => true }

/** Ask for `pig`'s line where the spec expects it to start. */
const started = (lines: PigLines, pig: PigId): { line: PigLine; cut: PigLine | null } => {
  const asked = lines.ask(pig)
  if (asked === null) throw new Error(`pig ${pig}'s line was refused`)
  return asked
}

test('a pig that fires before its swing\'s line ends: one line, the new one', { tag: '@nodata' }, () => {
  const lines = createPigLines(open)
  // The swing's attack line starts (0x469444).
  const swing = started(lines, 7)
  expect(swing.cut).toBeNull()
  // The shot's, before the swing's has ended (0x46949C): not refused — the
  // test answers 1 for a pig's line (exe: speech/line-handle.md, 0x43BB73;
  // the head refuses only on 2 or more, 0x43AF85) — and it CUTS the line up
  // (exe: 0x43C270([mgr+0x148]) at 0x43B3A3), so two never play at once.
  const shot = started(lines, 7)
  expect(shot.cut).toBe(swing.line)
  expect(lines.current(swing.line)).toBe(false)
  expect(lines.current(shot.line)).toBe(true)
  expect(lines.speaker()).toBe(7)
  // Another pig's line is cut the same way: the test takes no pig
  // (exe: 0x43BB10 reads only the manager, `ecx`).
  const other = started(lines, 9)
  expect(other.cut).toBe(shot.line)
  expect(lines.speaker()).toBe(9)
})

test('no pig line starts while the sergeant talks, and the next one after him does', { tag: '@nodata' }, () => {
  let sergeant = true
  const lines = createPigLines({ sergeant: () => sergeant, speechOn: () => true })
  // His line up: the test answers 3 (SGEN) or 2 (the instructor), and the
  // builder returns −1 before anything else (exe: speech/line-handle.md,
  // 0x43AF85..0x43AF98).
  expect(lines.ask(7)).toBeNull()
  expect(lines.speaker()).toBeNull()
  // He has finished: the test answers 0 (`[slot+9]` clear, 0x43BB4C..0x43BB57)
  // and the next line asked for is spoken.
  sergeant = false
  expect(started(lines, 7).cut).toBeNull()
  expect(lines.speaker()).toBe(7)
})

test('when a pig\'s line has ended, the next line asked for is spoken, cutting nothing', { tag: '@nodata' }, () => {
  const lines = createPigLines(open)
  const first = started(lines, 7)
  // Played out: the handle back to −1 (exe: speech/line-handle.md, 0x43DE26).
  lines.end(first.line)
  expect(lines.speaker()).toBeNull()
  const next = started(lines, 7)
  expect(next.cut).toBeNull()
  // …and a cut line's own end, coming after the cut (its stopped source
  // still fires `onended`), leaves the line that cut it up.
  const cutter = started(lines, 9)
  lines.end(next.line)
  expect(lines.current(cutter.line)).toBe(true)
  expect(lines.speaker()).toBe(9)
})

test('a refused line is not spoken, and still steps its rotation', { tag: '@nodata' }, () => {
  // The sergeant is talking throughout: every line is refused.
  const voice = createPigVoice(new Map(), { sergeant: () => true, speechOn: () => true }, atTheCamera)
  voice.fire(7, 1)
  voice.turn(7, 1, 100, LINE_VOLUME)
  voice.death(7, 1)
  expect(voice.spoken()).toEqual([])
  expect(voice.saying()).toBe(false)
  expect(voice.speakers().size).toBe(0)
  // None of the four callers reads what 0x43AF70 returns: each steps its
  // counter all the same (exe: speech/line-handle.md, 0x4694A1, 0x472570,
  // 0x46F94C), so the pig's next line is the one after the line it missed.
  expect(voice.rotations(7)).toEqual({ [Rotation.Turn]: 1, [Rotation.Fire]: 1, [Rotation.Death]: 1 })
})

// ——— SPEECH off: the head's second refusal, and the pause's cut ———
//
// The manager's speech flag `[mgr+0x18]` is the pause's SPEECH and the
// frontend's VOICES; clear, the head of 0x43AF70 refuses the line
// (0x43AF9B..0x43AFB0, `speech/line-handle.md` § When no line starts), and
// turning it off in the pause cuts the line up (0x43C270([mgr+0x148]) at
// 0x492406, § How a line ends, road 2; `anim/pause-sound.md`, 0x4923E1..0x492406).

test('no pig line starts with SPEECH off, and the next one after it is on does', { tag: '@nodata' }, () => {
  let on = false
  const lines = createPigLines({ sergeant: () => false, speechOn: () => on })
  // exe: 0x43AF9B..0x43AFB0, the flag clear → the builder returns −1.
  expect(lines.ask(7)).toBeNull()
  expect(lines.speaker()).toBeNull()
  on = true
  expect(started(lines, 7).cut).toBeNull()
  expect(lines.speaker()).toBe(7)
})

test('with SPEECH off a line is not said, holds no shot, and still steps its rotation', { tag: '@nodata' }, () => {
  const voice = createPigVoice(new Map(), { sergeant: () => false, speechOn: () => false }, atTheCamera)
  voice.fire(7, 1)
  voice.fire(7, 1)
  voice.turn(7, 1, 100, LINE_VOLUME)
  // Not said, and nothing for the shot to wait on: the handle `[pig+0x24]`
  // stays −1, so the gate passes when the fuse runs out
  // (exe: speech/line-handle.md § When no line starts, 0x43AF9B..0x43AFB0).
  expect(voice.spoken()).toEqual([])
  expect(voice.saying()).toBe(false)
  expect(voice.speakers().size).toBe(0)
  // The callers step their counters whatever came back
  // (exe: speech/line-handle.md, 0x4694A1, 0x472570).
  expect(voice.rotations(7)).toEqual({ [Rotation.Turn]: 1, [Rotation.Fire]: 2, [Rotation.Death]: 0 })
})

test('SPEECH turned off in the pause cuts the pig line up, and a held shot goes', { tag: '@nodata' }, () => {
  const lines = createPigLines(open)
  const up = started(lines, 7)
  // exe: 0x43C270([mgr+0x148]) at 0x492406 — the current line is cut.
  expect(lines.cut()).toBe(up.line)
  expect(lines.current(up.line)).toBe(false)
  // Nothing up: the shot it held goes (`speech/line-handle.md` § What the
  // player sees), and the lips stop.
  expect(lines.speaker()).toBeNull()
  // Its stopped source's own end, coming after, changes nothing.
  lines.end(up.line)
  expect(lines.speaker()).toBeNull()
  // Nothing up to cut: nothing returned.
  expect(lines.cut()).toBeNull()
})
