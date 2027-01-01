// What the SCENE hears on the battle's bus.

import { HEAL_EFFECT_ID } from '../../../../lib/game/blast'
import { handling } from '../../../../lib/game/events'
import type { BattleBus } from '../../../../lib/game/events'
import type { Collected } from '../../../../lib/game/scenery'
import type { AirDropArt } from '../airDrop'
import type { Chase } from '../chase'
import type { DropInArt } from '../dropIn'
import type { Faces } from '../faces'
import type { MapProps } from '../props'
import type { RemainsArt } from '../remains'
import type { Squad } from '../squad'

/** What the scene's listeners act on — hung before the engine is built, so
 * before most of the scene's core exists (`listen`). */
export interface SceneListeners {
  bus: BattleBus
  props: MapProps
  dropInArt: DropInArt
  squad: Squad
  chase: Chase
  airDropArt: AirDropArt
  onCollected: (collected: Collected) => void
  /** Every pig's face, which a blow sets (three/faces.ts). */
  faces: Faces
  /** Whether this is a network battle, in which no blast shakes the camera. */
  networkGame: boolean
  /** Built after the engine, and asked for only when a death has finished. */
  remainsArt: () => RemainsArt
}

/**
 * The SCENE's subscription: everything the engine announces that has to be
 * SHOWN, and nothing that has to be remembered.
 *
 * Hung BEFORE the engine is built, because the engine announces while it is
 * still building — a record the map's script holds back is announced hidden
 * inside `createScenery`, and a canopy opens inside `createDropIn`. A
 * listener hung afterwards misses both, and the map comes up with the eight
 * dummies standing on it that the script has not placed yet.
 */
export const listen = (scene: SceneListeners): void => {
  const {
    bus,
    props,
    dropInArt,
    squad,
    chase,
    airDropArt,
    onCollected,
    faces,
    networkGame,
    remainsArt
  } = scene
  bus.on(
    handling({
      shown: ({ id, visible }) => props.show(id, visible),
      // …and a broken pair of BOOTS is taken the same way, by the id the
      // battle gave it (three/remains.ts).
      taken: ({ id }) => {
        props.take(id)
        remainsArt().take(id)
      },
      // A crate the script MADE out of nothing (lib/game/scriptDrop.ts): stood
      // like a record, and taken like one.
      crateMade: ({ id, name, at, turn }) => props.add(id, name, { ...at, turn }),
      // A pig from off the field comes back on the scene, ahead of its canopy
      // (lib/game/dropIn.ts, `arrive`).
      arrived: ({ pig }) => squad.raise(pig),
      dropOpened: ({ pig }) => dropInArt.open(pig),
      dropCut: ({ pig }) => dropInArt.cut(pig),
      // A death has finished playing out: the body comes off the scene and, a
      // land death's alone, the boots go down where the engine put them
      // (lib/game/corpses.ts, `bootsAt`). The blast that goes with it arrives
      // as an ordinary `blasted`.
      remains: ({ pig, heading, boots }) => {
        squad.bury(pig)
        if (boots !== null) remainsArt().leave(boots, heading)
      },
      // …and a pig taken off the field, a departed side's or one that used 51
      // SUICIDE, leaves the scene with nothing left behind
      // (lib/game/health.ts, `remove`).
      pigRemoved: ({ pig }) => squad.bury(pig),
      // …and on the proving ground a dummy's body comes back on at the start of
      // a turn (lib/game/provingDummies.ts), as a dead pig's does anywhere when a
      // building it is still listed in breaks (lib/game/revival.ts). The boots
      // stay down.
      stoodUp: ({ pig }) => squad.raise(pig),
      // A BANG SHAKES THE CAMERA, and this is the exe's own reaction to an
      // explosion — the only one it has (lib/game/cameraShake.ts).
      // …and the MEDICINE BALL's 0x60 does not: a heal is not a bang — its
      // effect carries no force at all (lib/game/blast.ts, `mend`).
      // …and in a NETWORK battle none does: the setter returns at once
      // (0x4A0520..0x4A0527).
      blasted: ({ at, effect }) => {
        if (effect !== HEAL_EFFECT_ID && !networkGame) chase.shake(at)
      },
      // A BLOW LANDED: the pig's face is set on the spot (lib/game/face/hit.ts).
      hit: ({ pig, by }) => faces.hit(pig, by),
      crateSent: ({ id }) => airDropArt.open(id),
      crateLanded: ({ id }) => airDropArt.land(id),
      // …and one that a blast threw or a downed airship let fall, with no canopy to
      // take off: the last frame drew it between two steps, so its art is put where
      // it stopped, turned as it is (lib/game/wokenCrates.ts).
      crateStopped: ({ id, at }) => props.pose(id, at),
      crateCut: ({ id }) => airDropArt.cut(id),
      canopyLeft: ({ id, at }) => airDropArt.leave(id, at),
      cameraReset: () => chase.reset(),
      // 34's target placed: the camera goes back from the targeting view
      // SNAPPING, `Camera::SetMode([game+0x51C], 1)` (0x493987) — it is
      // put, not flown.
      targetPlaced: () => chase.reset(),
      collected: (one) => onCollected({ ...one, result: 'taken' }),
      refused: (one) => onCollected({ ...one, given: 0, result: 'full' })
    })
  )
}
