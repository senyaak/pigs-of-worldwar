// What the SCENE hears on the battle's bus.

import { HEAL_EFFECT_ID } from '../../../../lib/game/blast'
import { handling } from '../../../../lib/game/events'
import { NO_DRIFT } from '../../../../lib/game/hurtPuff'
import type { BattleBus } from '../../../../lib/game/events'
import type { Collected } from '../../../../lib/game/scenery'
import type { AirDropArt } from '../airDrop'
import type { Chase } from '../chase'
import type { DropInArt } from '../dropIn'
import type { Faces } from '../faces'
import type { HoofPuffArt } from '../hoofPuffs'
import type { HurtSmokeArt } from '../hurtSmokeArt'
import type { JetpackArt } from '../jetpackArt'
import type { MapProps } from '../props'
import type { RemainsArt } from '../remains'
import type { Squad } from '../squad'
import type { TargetMarkerArt } from '../targetMarkerArt'
import type { Subject } from './subject'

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
  subject: Subject
  /** The puffs the hooves throw (three/hoofPuffs.ts). */
  hoofPuffArt: HoofPuffArt
  /** …and the puffs a hurt pig lets go (three/hurtSmokeArt.ts). */
  hurtSmokeArt: HurtSmokeArt
  /** …and the marker a placed target leaves (three/targetMarkerArt.ts). */
  targetMarkerArt: TargetMarkerArt
  /** Every pig's face, which a blow sets (three/faces.ts). */
  faces: Faces
  /** Built after the engine, and asked for only when a death has finished. */
  remainsArt: () => RemainsArt
  /** 50 JETPACK drawn: the let-go's puff (three/jetpackArt.ts). */
  jetpackArt: JetpackArt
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
    subject,
    hoofPuffArt,
    hurtSmokeArt,
    targetMarkerArt,
    faces,
    remainsArt,
    jetpackArt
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
      crateMade: ({ id, name, at }) => props.add(id, name, at),
      // A pig from off the field comes back on the scene, ahead of its canopy
      // (lib/game/dropIn.ts, `arrive`).
      arrived: ({ pig }) => squad.raise(pig),
      dropOpened: ({ pig }) => dropInArt.open(pig),
      dropCut: ({ pig }) => dropInArt.cut(pig),
      // A rider let go of its JETPACK: the puff where the pack was, and the
      // canopy has its back now (three/jetpackArt.ts).
      packLetGo: ({ at }) => jetpackArt.letGo(at),
      // A DYING has begun: the camera comes to the pig's FACE for the length
      // of the clip — play's word on the original ("камера на свинью С ЛИЦА,
      // и она умирает"). The exe re-points its subject the same way (mode 15,
      // the dying pig watched, 0x4977FC); the FRAMING is play's, on the rig the canopy
      // already uses. The frame loop reads this id (see `watch`).
      dying: ({ pig }) => {
        subject.dyingWatch = pig
        subject.dyingFor = 0
        // A death outranks a fling, and a dying pig is usually both.
        subject.flungWatch = null
      },
      // A BLOW HAS THROWN A BODY: the camera goes with it (see `flungWatch`).
      // The newest throw wins — a blast that catches two pigs is watched on
      // the last one it reached, which is the one still moving.
      flung: ({ pig, at }) => {
        if (pig === subject.dyingWatch) return
        subject.flungWatch = { pig, x: at.x, z: at.z, still: 0, age: 0 }
        subject.sawFling = true
      },
      // A death has finished playing out: the body comes off the scene and, a
      // land death's alone, the boots go down where the engine put them
      // (lib/game/corpses.ts, `bootsAt`). The blast that goes with it arrives
      // as an ordinary `blasted`.
      remains: ({ pig, heading, boots }) => {
        if (subject.dyingWatch === pig) subject.dyingWatch = null
        squad.bury(pig)
        if (boots !== null) remainsArt().leave(boots, heading)
      },
      // …and on the proving ground a dummy's body comes back on at the start of
      // a turn (lib/game/provingDummies.ts). The boots stay down.
      stoodUp: ({ pig }) => squad.raise(pig),
      // A BANG SHAKES THE LENS, and this is the exe's own reaction to an
      // explosion — the only one it has (three/chase.ts, `SHAKE_REACH`).
      // …and the MEDICINE BALL's 0x60 does not: a heal is not a bang — its
      // effect carries no force at all (lib/game/blast.ts, `mend`).
      blasted: ({ at, effect }) => {
        if (effect !== HEAL_EFFECT_ID) chase.shake(at)
      },
      // A HOOF HAS LANDED, and it throws the ground's puff where it touched
      // (lib/game/hoofPuff.ts; the sound is the audio's half of the same event).
      stepped: ({ at, surface }) => hoofPuffArt.throw(at, surface),
      // …and so does a plain landing's footstep, at the feet (`Pig::Land`
      // 0x470b19 calls the same footstep; lib/game/landing.ts `answerPlain`).
      landed: ({ at, surface }) => hoofPuffArt.throw(at, surface),
      // …and so does a flying contact's scuff on the landscape, at the feet: the
      // thud calls the same footstep, `Pig::Footstep(0, 0x28, 0, 0)` (0x4711b8),
      // whose whole-body point is the body less its foot offset (0x4751da..
      // 0x475270). An object's contact has no scuff (`surface` null).
      thudded: ({ at, surface }) => {
        if (surface !== null) hoofPuffArt.throw(at, surface)
      },
      // A HURT PIG SMOKES: effect 0x26 where the engine rolled it
      // (lib/game/hurtSmoke.ts, lib/game/hurtPuff.ts).
      smoked: ({ at }) => hurtSmokeArt.puff(at, NO_DRIFT),
      // …and a heaving pig's breath on a cold map, effect 0x10: the same grey
      // puff, drifting off the snout (lib/game/snoutBreath.ts).
      breathed: ({ at, drift }) => hurtSmokeArt.puff(at, drift),
      // A BLOW LANDED: the pig's face is set on the spot (lib/game/face/hit.ts).
      hit: ({ pig, by }) => faces.hit(pig, by),
      crateSent: ({ id }) => airDropArt.open(id),
      crateLanded: ({ id }) => airDropArt.land(id),
      crateCut: ({ id }) => airDropArt.cut(id),
      canopiesCut: () => airDropArt.cutAll(),
      cameraReset: () => chase.reset(),
      // 34's target placed: the camera goes back from the targeting view
      // SNAPPING, `Camera::SetMode([game+0x51C], 1)` (0x493987) — it is
      // put, not flown. 34's and the air calls' both leave effect 5 at the
      // target, the marker (0x493A4F, 0x494009; lib/game/targetMarker.ts).
      targetPlaced: ({ at }) => {
        chase.reset()
        targetMarkerArt.place(at)
      },
      collected: (one) => onCollected({ ...one, result: 'taken' }),
      refused: (one) => onCollected({ ...one, given: 0, result: 'full' })
    })
  )
}
