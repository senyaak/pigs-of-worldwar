// WHAT THE DASHBOARD DRAWS, once a frame of its own, and the two readouts the
// game's changes refresh.

import { dialPlace } from '../../../../lib/game/aimDial'
import { codeShown } from '../../../../lib/game/pregameCard'
import { SKILL } from '../../../../lib/game/skills'
import type { UiCore } from './core'
import { overlayFor } from '../hud/sights'
import { GET_READY, MISSES_TURN, MISSION_ACCOMPLISHED, MISSION_FAILED, lensFor } from './lines'
import { applyStep } from './steps'
import { cue } from './tutorial'

export const updateTileText = (core: UiCore): void => {
  const { tileEl, state } = core
  if (!state.game) return
  const { x, z } = state.game.currentPig.position
  const tile = state.query?.tileAddress(x, z)
  tileEl.textContent = tile
    ? `tile ${tile.col},${tile.row}  tex ${tile.texture}  byte ${tile.rotateFlip}  type 0x${tile.type.toString(16)}`
    : ''
}

export const updateHud = (core: UiCore): void => {
  const { state } = core
  if (!state.game) return
  updateTileText(core)
  state.scene?.focus(state.game.currentPig)
}

// The dashboard is drawn over the 3D view, on its own canvas, for as long
// as the battle is the view. It keeps its own clock: the scene's frame loop
// is three's, and the bar's slide belongs to the dashboard. It DRAWS and
// nothing else — the controls are read in the scene's frame, which is the
// one the game steps in (input/battleInput.ts).
export const paint = (core: UiCore, now: number): void => {
  const { hudCanvas, hud, state } = core
  state.frame = requestAnimationFrame((now) => paint(core, now))
  const delta = state.painted === 0 ? 0 : Math.min(0.1, (now - state.painted) / 1000)
  state.painted = now
  if (!state.game || !state.scene) return
  // A network battle held on another machine stands still, the dashboard
  // too: no movement and no redraw (`frontend/network-battle-sync.md`
  // § What the player sees; ui/network/battleLink.ts).
  if (state.link !== null && state.link.holding()) return
  // The script's first two beats: the sergeant starts talking over the
  // drop, and picks up again the moment the round is under way.
  cue(core, state.scene.dropping() ? 'drop' : 'round')
  // …and a step jumped BACK to is paid as soon as the squad is on the ground:
  // a pig still on its canopy has nowhere to be stood.
  if (state.stepWanted !== null && !state.reloading && !state.scene.dropping()) {
    const step = state.stepWanted
    // Cleared whether the scene takes it or not — a want left standing on a map
    // that has no such script would block every jump after it.
    state.stepWanted = null
    applyStep(core, step)
  }
  /** The mission being over, which is a card of its own (lib/game/endOfGame.ts). */
  const ended = state.scene.battle.view().ending
  const { inside, aimAngle, clockShown } = state.scene.battle.view()
  const { pregame } = state.scene.battle.view()
  const card = pregame === null || state.generated === null ? null : { lit: pregame, code: codeShown(state.generated) }
  hud.draw({
    delta,
    pregame: card,
    chatLine: state.link === null ? null : state.link.chatShown(),
    paused: state.paused,
    pause: state.pause,
    // The pause opens before a held turn's press comes round again
    // (lib/game/battle/vehicleBlow.ts).
    seconds: state.paused ? state.game.timeLeft : clockShown,
    pigs: state.scene.plates(hudCanvas.width, hudCanvas.height),
    numbers: state.scene.numbers(hudCanvas.width, hudCanvas.height),
    plates: state.scene.platesFade(),
    strings: state.battleText,
    // The aim dial reads the skill in hand, where the pig sits, and the aim
    // 0x46A960 reads: the pig's own on foot, the mount's barrel inside one
    // (`library/aim-dial.md` § 0x4584E0 step 4).
    dial: {
      skill: state.game.currentPig.holding,
      place: dialPlace(inside),
      aim: inside === null ? aimAngle : inside.tilt,
      local: !state.scene.battle.situation().computerTurn
    },
    charge: state.scene.charging(),
    // **A PIG INSIDE HOLDS THE DOOR.** Play: "когда прыгаю в здание — в оружии
    // должна быть иконка запрыгивания во что-то (есть в игре)." Skill 61 is
    // BUILDING INOUT and it has an icon of its own like every other
    // (lib/game/skills.ts), so the slot beside the dial carries it for as long
    // as the pig is in there — which is also the only thing it can do from in
    // there besides skipping the turn.
    //
    // A DRAWING decision and not a rule: `pig.holding` is what the fire key
    // acts on, and the remake's door is a key of its own (play asked for that),
    // so putting 61 in the pig's hands would arm a weapon nobody chose.
    holding: state.scene.battle.view().inside ? SKILL.BUILDING_INOUT : state.game.currentPig.holding,
    // …and whether the gauge's red lens is lit for the thing in hand
    // (`lensFor`, library/lens.md).
    lens: lensFor(state.game.currentPig.holding),
    // The rifle cam and the barrel cam lay the sights overlay: the side bars in
    // a building or a vehicle, the mask on foot (ui/hud/sights.ts).
    sights: overlayFor(state.scene.scoped(), state.scene.battle.view().inside !== null),
    // The map is centred on the camera and turned by it, and it shows what
    // the side whose turn it is can see (lib/game/scanner.ts).
    eye: state.scene.eye(),
    blips: state.scene.blips(),
    // The card carries the mission's name for as long as the level's opening
    // drop is in the air, "MISSION ACCOMPLISHED!" once it is over, ">S MISSES
    // A TURN!" while a side loses one to the freeze (mode 3, 0x45BD43), and
    // "GET READY >S..." for the beat at the top of every turn — all the same
    // centred card the exe draws off its own mode (0x45B94B). A pig coming in
    // from off the field comes down in mode 4, START OF TURN, so GET READY
    // stays up over it (`frontend/centred-cards.md`, 0x45BDBD); the opening
    // is the one drop with no handover before it.
    // …and none under the pregame card, whose mode has no centred card.
    title: card !== null
      ? null
      : state.scene.dropping() && state.game.handovers === 0
      ? state.title
      : ended
        ? (state.battleText[ended.won ? MISSION_ACCOMPLISHED : MISSION_FAILED] ?? '')
        : state.scene.battle.view().missing
          ? (state.battleText[MISSES_TURN] ?? '').replace('>S', state.game.currentPlayer.name)
          : state.game.starting
            ? (state.battleText[GET_READY] ?? '').replace('>S', state.game.currentPlayer.name)
            : null
  })
}
