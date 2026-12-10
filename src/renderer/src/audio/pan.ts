// WHERE A SOUND SITS between the two speakers.
//
// The exe's second play entry, 0x43A780, takes a PAN as its third argument
// (the volume second, the pitch fourth), and the pan setter 0x43CA60 turns it
// into DirectSound's own: held between −100 and 100, times 40, and past ±3500
// snapped to ±10000, hard to one side (0x43CAB3..0x43CAD6,
// `anim/moment-sounds.md` § The two entries do not take the pitch in the same
// place). The other entry, 0x43A9D0, works its pan out from the sound's
// position, which this remake does not place: its sounds stay in the middle.
//
// DirectSound's pan is in hundredths of a decibel taken off the OTHER side: a
// positive pan leaves the right channel whole and turns the left down by
// pan / 100 dB, so 10000 is the left at −100 dB, silent (`IDirectSoundBuffer::
// SetPan`, DSBPAN_RIGHT).
//
// Pure: numbers in, numbers out.

/** DirectSound's own ends: hard left, hard right. */
export const PAN_HARD = 10000

/** The exe's pan, −100..100, as DirectSound's −10000..10000: clamped, times
 * 40, and snapped hard past 3500 (0x43CA60). */
export const directSoundPan = (pan: number): number => {
  const scaled = Math.max(-100, Math.min(100, pan)) * 40
  if (scaled > 3500) return PAN_HARD
  if (scaled < -3500) return -PAN_HARD
  return scaled
}

/** What each speaker gets of a sound at the exe's `pan`, 1 being the whole of
 * it: the side the pan points away from turned down by its hundredths of a
 * decibel. */
export const channelGains = (pan: number): { left: number; right: number } => {
  const db = directSoundPan(pan)
  return {
    left: db > 0 ? 10 ** (-db / 2000) : 1,
    right: db < 0 ? 10 ** (db / 2000) : 1
  }
}
