// The effects on the map, DRAWN: bands of light thrown off a blow, the smoke
// after it, the fireball inside it and the jets of smoke a fan throws out.
//
// The rules are pure and next door (`lib/game/effects.ts`), and so is the LIST
// of what is running (`lib/game/effectField.ts`) — this file adds the geometry
// and nothing else. It used to hold the list too, which meant "is anything
// still coming apart" was a question only a renderer could answer, and the
// aftermath, the map script and the turn all ask it.
//
// A band's own mesh is `three/ringMesh.ts`.
//
// Everything here is game space (Y-down), under the battle's converted root,
// the same as the pigs and the props.

import type { Effect } from '../../../lib/game/effects'
import type { Cloud } from '../../../lib/game/cloud'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { Streamer } from '../../../lib/game/streamers'
import { streamerMotes } from '../../../lib/game/streamers'
import type { TimImage } from '../api'
import { createCloudPool } from './cloudPool'
import { jetSprite } from './jetSprite'
import { moteSprite } from './moteSprite'
import type { MoteSprite } from './moteSprite'
import { createPuffPool } from './puffPool'
import type { DrawnPuff as PoolPuff } from './puffPool'
import { buildRing, shapeRing } from './ringMesh'
import type { RingMesh } from './ringMesh'
import { softBlob } from './softBlob'
import type { SquareParts } from './squarePool'

/**
 * How far a burst's puff has drifted is drawn at the model scale, and that halving
 * is the remake's own. It rests on the reason a ring's and a fireball's did, that
 * the exe's world is twice this one, and that reason does not hold
 * (docs/facts/space-and-scale.md): a ring and a fireball are drawn 1:1 now, and the
 * puff's own flight is left to #1005.
 */
const PUFF_DRIFT = MODEL_SCALE

/** One puff of a burst: as every setter particle is (three/moteSprite.ts), but for how
 * far it stands off the burst. */
const burstSprite = (one: Mote, height: number, { at }: Effect): MoteSprite => {
  const shown = moteSprite(one, height)
  return {
    ...shown,
    x: at.x + (shown.x - at.x) * PUFF_DRIFT,
    y: at.y + (shown.y - at.y) * PUFF_DRIFT,
    z: at.z + (shown.z - at.z) * PUFF_DRIFT
  }
}

/** A point in game space, Y-down. */
type Spot = { x: number; y: number; z: number }

/** One of a fireball's sprites as the last draw left it: where its node stands,
 * game space under the battle's root, and the cloud it belongs to. */
export interface DrawnBlob {
  at: Spot
  colour: Cloud['colour']
  age: Cloud['age']
}

/** One puff of a burst as the last draw left it: where its sprite stands, game
 * space under the battle's root, its stage's authored colour, its age and drawn width. */
export interface DrawnPuff {
  at: Spot
  colour: Mote['kind']['colour']
  age: Mote['age']
  width: number
}

/** One of a smoke jet's particles as the last draw left it: where its node
 * stands, game space under the battle's root, which jet it belongs to, its
 * particle type (2 the head, 0x1E the trail), its authored colour, age and drawn
 * width. */
export interface DrawnJet {
  at: Spot
  child: number
  type: Mote['kind']['type']
  colour: Mote['kind']['colour']
  age: Mote['age']
  width: number
}

/** One particle of a swamp death's streamers as the last draw left it: where
 * its node stands, game space under the battle's root, which child it belongs
 * to, its particle type (6 the head, 0x1E the trail), age and drawn width. */
export interface DrawnStreamer {
  at: Spot
  child: number
  type: Mote['kind']['type']
  age: Mote['age']
  width: number
}

/** One puff of a gas cloud as the last draw left it: where its node stands, game
 * space under the battle's root, its authored colour, age and drawn width. */
export interface DrawnGas {
  at: Spot
  colour: Mote['kind']['colour']
  age: Mote['age']
  width: number
}

export interface EffectArt {
  /** Shape exactly what the engine says is running, and hide the rest. Once a
   * frame (lib/game/effectField.ts). */
  draw(live: readonly Effect[]): void
  /** Every fireball sprite the last draw put up: what a paint check needs to
   * know where to look (e2e/002/black-smoke.spec.ts). */
  fireball(): readonly DrawnBlob[]
  /** Show the fireball sprites the last draw laid out, or hide them: in a pause,
   * the same frozen world with them and without them, and nothing else changed. */
  paintFireball(live: boolean): void
  /** …and every smoke-jet particle it put up (e2e/002/bazooka-jets.spec.ts). */
  jets(): readonly DrawnJet[]
  /** Show the smoke-jet particles of the listed types the last draw laid out,
   * and hide the rest: in a pause, the same frozen world with a jet's head and
   * without it, its trail and without it, and nothing else changed. */
  paintJets(types: readonly DrawnJet['type'][]): void
  /** …and every puff of a burst it put up (e2e/002/mortar-burst.spec.ts). */
  puffs(): readonly DrawnPuff[]
  /** Show only the burst puffs of the listed authored colours the last draw laid
   * out, and hide every other sprite and band of the effects: in a pause, the same
   * frozen world with those puffs and with no effect at all, and nothing else
   * changed (e2e/002/burst-colour.spec.ts). */
  paintPuffs(colours: readonly DrawnPuff['colour'][]): void
  /** Show the rings the last draw laid out and hide every sprite of the effects, until
   * the next draw: a burst's puffs are light as its ring is and lie over it
   * (e2e/002/heal-ring.spec.ts). */
  paintRings(): void
  /** …and every streamer particle it put up (e2e/002/swamp-streamers.spec.ts). */
  streamers(): readonly DrawnStreamer[]
  /** Show the streamers the last draw laid out, or hide them: in a pause, the
   * same frozen world with them and without them, and nothing else changed. */
  paintStreamers(live: boolean): void
  /** …and every puff of a gas cloud it put up (e2e/002/gas-cloud.spec.ts). */
  gas(): readonly DrawnGas[]
  dispose(): void
}

/** The type, the authored colour, the age and the drawn width of what a pool put up, and
 * where. */
const drawnAt = ({ kind, at, age, width }: PoolPuff): DrawnGas & { type: Mote['kind']['type'] } => ({
  at,
  type: kind.type,
  colour: kind.colour,
  age,
  width
})

/** …of the smoke jets or the streamers, each with which one it is of, counted over the
 * list. An entry has one at the most. */
const ofChild = (
  drawn: readonly PoolPuff[],
  effects: readonly Effect[],
  had: (effect: Effect) => readonly Streamer[]
): (DrawnJet & DrawnStreamer)[] => {
  const before = effects.map((_, e) => effects.slice(0, e).reduce((n, one) => n + had(one).length, 0))
  return drawn.map((one) => ({ ...drawnAt(one), child: before[one.effect] }))
}

const motesOf = (streamers: readonly Streamer[]): Mote[] => streamers.flatMap((one) => streamerMotes(one))

/** The effects' art. A gas puff wears `ptp1`, the texture its setter names (0x4870E3;
 * `effects/gas-cloud.md`); the bursts, the jets and the streamers the soft blob
 * (three/softBlob.ts). */
export function createEffectArt(parts: SquareParts, ptp1: TimImage | null): EffectArt {
  const { root } = parts
  /** One band per ring on screen, kept and reused: a hit makes two or three
   * and a battle never has many at once. */
  const bands: RingMesh[] = []
  const blobs = createCloudPool(parts)
  const blob = softBlob()
  const puffs = createPuffPool(parts, blob, burstSprite)
  const jets = createPuffPool(parts, blob, jetSprite)
  const streamers = createPuffPool(parts, blob)
  const gas = createPuffPool(parts, ptp1)
  let drawnJets: DrawnJet[] = []
  let drawnStreamers: DrawnStreamer[] = []

  const bandAt = (i: number): RingMesh => {
    while (bands.length <= i) {
      const band = buildRing()
      root.add(band.mesh)
      bands.push(band)
    }
    return bands[i]
  }

  return {
    draw(live) {
      const rings = live.flatMap((effect) => effect.rings)
      rings.forEach((one, i) => {
        const band = bandAt(i)
        band.mesh.visible = true
        shapeRing(band, one)
      })
      for (let rest = rings.length; rest < bands.length; rest++) bands[rest].mesh.visible = false
      blobs.draw(live, ({ clouds }) => clouds.map((cloud) => ({ records: cloud, colourOf: () => cloud.colour })))
      puffs.draw(live, ({ smoke }) => smoke)
      jets.draw(live, (one) => motesOf(one.jets))
      streamers.draw(live, (one) => motesOf(one.streamers))
      gas.draw(live, (one) => (one.gas === null ? [] : liveMotes(one.gas.slots)))
      drawnJets = ofChild(jets.drawn(), live, (one) => one.jets)
      drawnStreamers = ofChild(streamers.drawn(), live, (one) => one.streamers)
    },
    fireball: blobs.drawn,
    paintFireball: blobs.show,
    jets: () => drawnJets,
    paintJets: (types) => jets.show(({ kind }) => types.includes(kind.type)),
    puffs: () => puffs.drawn().map(drawnAt),
    paintPuffs(colours) {
      puffs.show(({ kind }) => colours.some((one) => one.every((c, k) => c === kind.colour[k])))
      for (const band of bands) band.mesh.visible = false
      blobs.show(false)
      for (const pool of [jets, streamers, gas]) pool.show(() => false)
    },
    paintRings() {
      blobs.show(false)
      for (const pool of [puffs, jets, streamers, gas]) pool.show(() => false)
    },
    streamers: () => drawnStreamers,
    paintStreamers: (live) => streamers.show(() => live),
    gas: () => gas.drawn().map(drawnAt),
    dispose() {
      for (const band of bands) {
        root.remove(band.mesh)
        band.geometry.dispose()
        band.material.dispose()
      }
      for (const pool of [blobs, puffs, jets, streamers, gas]) pool.dispose()
      bands.length = 0
      drawnJets = []
      drawnStreamers = []
    }
  }
}
