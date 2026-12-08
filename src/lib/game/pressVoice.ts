// What the pig says as `Pig::Fire` takes the press: its ATTACK line, or the
// medicine ball's sniff.
//
// `[exe]` `weapons/fire/throw-sounds.md` § Where the throw is heard instead.
// `Pig::Fire`'s switch (byte map 0x4695CC on `skill − 1`, table 0x469588)
// sends the guns, the blades and the thrown grenades 19..22 and 24..27 to arms
// that ask for the pig's next attack line (0x46949C, 0x469444;
// `speech/pigs.md`), and 33 MEDICINE BALL to its own arm, 0x4694C5, which
// plays sound 0x56 at volume 100 and pitch 100 at the pig (0x4694F4) and says
// no line. Which file 0x56 names is the presentation's (audio/battle.ts,
// `sniff`); this module is only which of the two the press is.
//
// Pure, like the rest of lib/game.

import { originY } from './body'
import type { Emit } from './events'
import type { Pig } from './game'
import { SKILL } from './skills'

/** Announce the pig's voice at the press, for the skill in its hand. `bark` is
 * the battle's own line event, which carries the side's tongue and the pig's
 * voice (lib/game/battle/core.ts). */
export function pressVoice(pig: Pig, skill: Pig['holding'], bark: () => void, emit: Emit): void {
  if (skill === SKILL.MEDICINE_BALL) {
    emit({
      kind: 'sniffed',
      pig: pig.id,
      at: { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    })
    return
  }
  bark()
}
