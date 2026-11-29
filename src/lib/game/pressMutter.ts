// The PRESS of 51 SUICIDE, 52 HEALING HANDS and 53 MEDIC: the pig mutters.
//
// `Pig::Fire`'s own switch sends the three skills to one arm, 0x469518
// (`weapons/fire/hero-five.md`, the switch table; `weapons/fire/
// pig-fire-does-not-fire.md`). That arm says no battle cry, unlike the gun's
// and the blade's: it sets the camera's mode and plays sound 0x4E at volume
// 100 and pitch 100 at the pig (0x469547), and that is all it does. So the
// press is heard at once, before the clip and before the skill's own arm
// decides anything — a heal that will find nobody in its cone still mutters.
//
// Which file that index names is the presentation's to say
// (audio/battle.ts, `pressMutter`); this module is only the moment. The
// camera half — mode 0x10, set at 0x469522 — is not built here, because what
// that mode does has not been read yet: senyaak/pigs-disasm#145 reads it.
//
// Pure, like the rest of lib/game.

import { originY } from './body'
import type { Pig } from './game'
import type { Emit } from './events'

/** Announce the press: the pig, and where it stands, as the sound's origin. */
export function pressMutter(pig: Pig, emit: Emit): void {
  emit({
    kind: 'muttered',
    pig: pig.id,
    at: { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
  })
}
