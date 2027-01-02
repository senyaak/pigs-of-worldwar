// WHETHER THE SERGEANT IS SPEAKING, as every rule asks it: the exe's
// `0x43BB10() == 3` (`speech/sarge-builder.md`).
//
// The exe's builder has the line up by the time it returns (0x43BCC5, 0x43BAEF),
// so whoever asks next, in the same step, is answered yes. Here the sound is told
// off the bus and tells back once a frame (contracts/sound.ts), so the rest of
// the frame a line was asked for in goes by the asking itself. A frame is what
// the frame record carries (lib/game/network/frameRecord.ts), so every machine of
// a network battle answers alike, and a battle no sound ever tells anything waits
// on no line past the frame it asked in.

import type { BattleCore } from './core'
import type { BattleState } from './state'

/** A line of his is playing, or was asked for this very frame. */
export const sargeUp = (state: Pick<BattleState, 'sargeSpeaking' | 'sargeAsked'>): boolean =>
  state.sargeSpeaking || state.sargeAsked

/** He says nothing now, whatever is asked of him: SPEECH is off, or a line of his
 * is up. Whoever asks first rolls for no line he will not say: the exe rolls inside
 * the builder, past its own SPEECH test (0x43B856, 0x43B8EE).
 *
 * SPEECH is the acting machine's, from its frames, so every machine of a network
 * battle rolls alike (lib/game/network/frameRecord.ts). */
export const sargeMute = (state: Pick<BattleState, 'sargeSpeaking' | 'sargeAsked' | 'speechOn'>): boolean =>
  !state.speechOn || sargeUp(state)

/** Every line of his the rules ask for, whoever asks. With SPEECH off the
 * builder refuses, and no line is up (0x43B856..0x43B86B). */
export const listenSarge = ({ bus, state }: BattleCore): void => {
  bus.on((event) => {
    if (event.kind === 'sergeant' && state.speechOn) state.sargeAsked = true
  })
}
