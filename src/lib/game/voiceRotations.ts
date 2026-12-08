// A PIG'S PLACE IN ITS OWN LINES — the three rotations its voice walks, and
// the record that carries them from one mission to the next.
//
// The exe keeps three counters on each pig's 64-byte ROSTER SLOT, one byte
// apiece: `[slot+4]` for the line a turn opens on, `[slot+5]` for the attack's
// battle cry (a shot's or a swing's, one rotation), `[slot+6]` for the death
// line (`speech/pigs.md`, `army/notes.md` — the slot table). Every battle pig
// points at its own slot (all four spawn sites, 0x4a5e7d and its siblings), so
// the counters are stepped on the roster itself, and the save is that roster
// written out whole — `savearmy%d` is the team record's 0x2A8 bytes
// (0x42C414) — so a campaign pig's place in its lines survives between
// missions. A fresh pig starts all three at nought: `Pig::Init` (0x482210)
// zeroes the three bytes (0x482221..0x482227), and its two callers are the
// eight a team is born with (`Team::Create`, 0x4826B5) and every DRAFT
// (`Recruit`, 0x48273B).
//
// Pure: which line, and the counter after it. Saying it is audio/pigVoice.ts.

/** The three rotations, one byte of the slot each. */
export enum Rotation {
  /** `[slot+4]`, the TURN's opening line — `Pig::React(7)`, 0x47256B. */
  Turn = 'turn',
  /** `[slot+5]`, the ATTACK's cry — the gun's arm 0x46949C and the melee's
   * 0x469444, one counter. */
  Fire = 'fire',
  /** `[slot+6]`, the DEATH line — the dying arm, 0x46F947. */
  Death = 'death'
}

/** Where one pig stands in each of its three rotations. */
export type VoiceRotations = Record<Rotation, number>

/**
 * How many lines each rotation walks before it wraps to nought: the turn's
 * steps 0, 1, 0 (wraps above 1 at 0x472589), the attack's past 11 (0x4694b1),
 * the death's past 11 (0x46f95c).
 */
export const ROTATION_LINES: VoiceRotations = {
  [Rotation.Turn]: 2,
  [Rotation.Fire]: 12,
  [Rotation.Death]: 12
}

/** A pig that has said nothing yet — `Pig::Init`'s zeroes (0x482221). */
export const freshRotations = (): VoiceRotations => ({
  [Rotation.Turn]: 0,
  [Rotation.Fire]: 0,
  [Rotation.Death]: 0
})

/**
 * The line a rotation names now, 1-based — every caller passes `counter + 1`
 * (0x46946d, 0x47256B, 0x46F947) — and the rotations with that one stepped on
 * and wrapped, the others untouched.
 */
export function nextLine(
  rotations: VoiceRotations,
  which: Rotation
): { line: number; rotations: VoiceRotations } {
  const at = rotations[which]
  const stepped = at + 1 > ROTATION_LINES[which] - 1 ? 0 : at + 1
  return { line: at + 1, rotations: { ...rotations, [which]: stepped } }
}

/** Whether a value read off a disk is a set of rotations, each in its range. */
export function isRotations(value: unknown): value is VoiceRotations {
  if (typeof value !== 'object' || value === null) return false
  const held = value as Partial<VoiceRotations>
  return Object.values(Rotation).every((which) => {
    const at = held[which]
    return typeof at === 'number' && Number.isInteger(at) && at >= 0 && at < ROTATION_LINES[which]
  })
}
