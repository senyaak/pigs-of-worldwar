// The effects on the map, DRAWN: bands of light thrown off a blow, the smoke
// after it, the fireball inside it and the jets of smoke a fan throws out.
//
// The rules are pure and next door (`lib/game/effects.ts`), and so is the LIST
// of what is running (`lib/game/effectField.ts`) — this file adds the geometry
// and nothing else. It used to hold the list too, which meant "is anything
// still coming apart" was a question only a renderer could answer, and the
// aftermath, the map script and the turn all ask it.
//
// The original draws a ring as `[ring+0x84]` quads —
// thirty-two — spanning the previous angle to the current one, outer radius
// `[+0x86]` and inner `[+0x86] - [+0x8C]`, both in the **XZ plane** at the
// effect's own y. It is a shockwave on the horizontal, not a billboard, and
// the colour is per vertex with alpha 0xff (0x48a0c0).
//
// Everything here is game space (Y-down), under the battle's converted root,
// the same as the pigs and the props.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { RING_DEAD, RING_SEGMENTS, RING_SWEEP, puffColour, ringColour } from '../../../lib/game/effects'
import type { Effect, Ring } from '../../../lib/game/effects'
import type { Cloud } from '../../../lib/game/cloud'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { cloudSprite } from './cloudSprite'
import type { CloudSprite } from './cloudSprite'
import { gasSprite } from './gasSprite'
import { jetSprite } from './jetSprite'
import { moteSprite } from './moteSprite'
import type { MoteSprite } from './moteSprite'
import { streamerMotes } from '../../../lib/game/streamers'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'

/** Two rings of vertices, one per segment boundary, closing where the exe's
 * angle step leaves off. */
const VERTS = (RING_SEGMENTS + 1) * 2

/**
 * How big one puff of smoke is drawn, and how much bigger it gets over its
 * life.
 *
 * **The remake's own.** The engine's 40-byte particle record is decoded down
 * to its velocity and its age, but the half of the system that DRAWS one
 * (0x48a570, the vtable's `+0x40`) is not read at all, so nothing is known
 * about its size or its art. A pig is 320 tall; this starts at about a third
 * of one and doubles.
 */
const PUFF_SIZE = 640 * MODEL_SCALE
const PUFF_GROWTH = 1

/**
 * How far a burst's puff has drifted is drawn at the model scale, and that halving
 * is the remake's own. It rests on the reason a ring's and a fireball's did, that
 * the exe's world is twice this one, and that reason does not hold
 * (docs/facts/space-and-scale.md): a ring and a fireball are drawn 1:1 now, and the
 * puff's own flight is left to #1005.
 */
const PUFF_DRIFT = MODEL_SCALE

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
 * space under the battle's root, its stage's authored colour and its age. */
export interface DrawnPuff {
  at: Spot
  colour: Mote['kind']['colour']
  age: Mote['age']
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
  /** …and every streamer particle it put up (e2e/002/swamp-streamers.spec.ts). */
  streamers(): readonly DrawnStreamer[]
  /** Show the streamers the last draw laid out, or hide them: in a pause, the
   * same frozen world with them and without them, and nothing else changed. */
  paintStreamers(live: boolean): void
  /** …and every puff of a gas cloud it put up (e2e/002/gas-cloud.spec.ts). */
  gas(): readonly DrawnGas[]
  dispose(): void
}

/** One ring's mesh: a fixed-size strip whose vertices move every frame. */
interface Band {
  mesh: THREE.Mesh
  geometry: THREE.BufferGeometry
  material: THREE.MeshBasicMaterial
  position: THREE.BufferAttribute
}

function buildBand(): Band {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(VERTS * 3), 3)
  position.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  const index: number[] = []
  for (let s = 0; s < RING_SEGMENTS; s++) {
    const a = s * 2
    // Two triangles a segment: outer/inner of this boundary and the next.
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  geometry.setIndex(index)
  const material = new THREE.MeshBasicMaterial({
    // The exe writes alpha 0xff and lets the colour itself carry the fade,
    // which over a dark map means ADDING light rather than covering it.
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  })
  return { mesh: new THREE.Mesh(geometry, material), geometry, material, position }
}

/**
 * Lay one ring's vertices out, at the exe's own radius and width: world units,
 * with no scale.
 *
 * The exe adds the radius straight to the effect's position, no matrix involved
 * (`effects/ring.md`, 0x48a0c0), and that world holds the same pig as this one:
 * its models are drawn at half size too (docs/facts/space-and-scale.md, 0x45de90,
 * 0x45e443), and a pig stands 320 in both (`PIG_HEIGHT`, `lib/game/obstacles.ts`).
 * So a bayonet's ring, out to 175 (`effects/melee-and-breaking.md`, row 0x0A), is
 * over half a pig across its radius in both (e2e/002/bayonet-ring.spec.ts).
 *
 * Both are signed, and neither is held at 0 (0x48A0DE, 0x48A250..0x48A2F9): a radius that
 * has come round past the sixteen bits, a stage H's from the row ahead of the table
 * (lib/game/rowMinusOne.ts), draws its band on the other side of the point, and a band
 * wider than its radius reaches past the middle.
 */
function shape(band: Band, one: Ring): void {
  const outer = one.radius
  const inner = one.radius - one.width
  const array = band.position.array as Float32Array
  for (let s = 0; s <= RING_SEGMENTS; s++) {
    const angle = (s / RING_SEGMENTS) * RING_SWEEP
    const sin = Math.sin(angle)
    const cos = Math.cos(angle)
    const at = s * 6
    array[at] = one.x + cos * outer
    array[at + 1] = one.y
    array[at + 2] = one.z + sin * outer
    array[at + 3] = one.x + cos * inner
    array[at + 4] = one.y
    array[at + 5] = one.z + sin * inner
  }
  band.position.needsUpdate = true
  band.geometry.computeBoundingSphere()
  setByteColour(band.material.color, ringColour(one))
  // Nothing in the exe fades the alpha — the colour going dark IS the fade —
  // but an additive band never quite leaves, so the last tenth of the life
  // takes it out. The remake's own, and the only line here that is.
  band.material.opacity = Math.min(1, (RING_DEAD - one.age) / (RING_DEAD * 0.1))
}

/**
 * The blob a puff is painted with: a soft radial fade on a canvas.
 *
 * The remake's own, like the size — the original's particle art has not been
 * traced. A hard square would read as a box rather than smoke, and this is
 * the cheapest thing that does not.
 */
export function buildPuffTexture(): THREE.CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    const half = size / 2
    const fade = context.createRadialGradient(half, half, 0, half, half, half)
    fade.addColorStop(0, 'rgba(255,255,255,1)')
    fade.addColorStop(0.5, 'rgba(255,255,255,0.55)')
    fade.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = fade
    context.fillRect(0, 0, size, size)
  }
  return new THREE.CanvasTexture(canvas)
}

/** The effects under `root`, on a screen `height()` pixels tall: a gas puff's
 * size goes by it (`three/gasSprite.ts`). */
export function createEffectArt(root: THREE.Object3D, height: () => number): EffectArt {
  /** One band per ring on screen, kept and reused: a hit makes two or three
   * and a battle never has many at once. */
  const bands: Band[] = []
  /** …and one sprite per puff, the same way. */
  const puffs: THREE.Sprite[] = []
  /** …and one per sprite of a fireball, of which there are a hundred and
   * forty at once, so these are worth keeping rather than rebuilding. */
  const blobs: THREE.Sprite[] = []
  /** …and what the last draw put on them. */
  let drawn: DrawnBlob[] = []
  /** …and one per particle of a smoke jet, its head's and its trail's: up to
   * thirty a jet, five or seven jets a fan. */
  const jetPuffs: THREE.Sprite[] = []
  let drawnJets: DrawnJet[] = []
  let drawnPuffs: DrawnPuff[] = []
  /** …and one per particle of a swamp death's streamers: up to thirty a child,
   * three to seven children. */
  const streamerPuffs: THREE.Sprite[] = []
  let drawnStreamers: DrawnStreamer[] = []
  /** …and one per puff of a gas cloud: up to seventeen a cloud, six clouds a
   * stream. */
  const gasPuffs: THREE.Sprite[] = []
  let drawnGas: DrawnGas[] = []
  const puffTexture = buildPuffTexture()

  const bandAt = (i: number): Band => {
    while (bands.length <= i) {
      const band = buildBand()
      root.add(band.mesh)
      bands.push(band)
    }
    return bands[i]
  }

  const newSprite = (blending: THREE.Blending): THREE.Sprite => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: puffTexture,
        transparent: true,
        depthWrite: false,
        blending
      })
    )
    root.add(sprite)
    return sprite
  }

  const puffAt = (i: number): THREE.Sprite => {
    while (puffs.length <= i) puffs.push(newSprite(THREE.NormalBlending))
    return puffs[i]
  }

  /** A jet's particle is laid over the map like every setter particle
   * (`three/jetSprite.ts`, `three/particleLook.ts`). */
  const jetAt = (i: number): THREE.Sprite => {
    while (jetPuffs.length <= i) jetPuffs.push(newSprite(THREE.NormalBlending))
    return jetPuffs[i]
  }

  /** A streamer's particle is laid over the map like every setter particle
   * (`three/moteSprite.ts`, `three/particleLook.ts`). */
  const streamerAt = (i: number): THREE.Sprite => {
    while (streamerPuffs.length <= i) streamerPuffs.push(newSprite(THREE.NormalBlending))
    return streamerPuffs[i]
  }

  /** A gas cloud's puff is added to the map, as the exe adds it
   * (`three/gasSprite.ts`). */
  const gasAt = (i: number): THREE.Sprite => {
    while (gasPuffs.length <= i) gasPuffs.push(newSprite(THREE.AdditiveBlending))
    return gasPuffs[i]
  }

  /** One of a fireball's sprites, blending the way its cloud asks
   * (`three/cloudSprite.ts`, `LIT`). */
  const blobAt = (i: number, lit: boolean): THREE.Sprite => {
    const want = lit ? THREE.AdditiveBlending : THREE.NormalBlending
    while (blobs.length <= i) blobs.push(newSprite(want))
    const sprite = blobs[i]
    if (sprite.material.blending !== want) {
      sprite.material.blending = want
      sprite.material.needsUpdate = true
    }
    return sprite
  }

  /** Lay one puff out, in its own stage's colour (`puffColour`): row 0's is
   * 0x4210 — sixteen of thirty-one on every channel, the particle setter's own
   * default, which reads as the dark smoke play remembers — and a row's K and L
   * are the row's own. */
  const drape = (sprite: THREE.Sprite, one: Mote, at: Spot): void => {
    const age = one.age / RING_DEAD
    // The drift is halved (`PUFF_DRIFT`); the point it started from is not.
    sprite.position.set(
      at.x + (one.x - at.x) * PUFF_DRIFT,
      at.y + (one.y - at.y) * PUFF_DRIFT,
      at.z + (one.z - at.z) * PUFF_DRIFT
    )
    const size = PUFF_SIZE * (1 + PUFF_GROWTH * age)
    sprite.scale.set(size, size, size)
    // **BLACK, and the fireball's own colour law says how black.** Play, twice:
    // "чёрного дыма нет на взрыве", and then "всё ещё нет чёрного дыма от
    // взрывов" — because a puff was 55 units across (a sixth of a pig) in mid
    // grey, which next to a fireball is nothing at all. The colour now goes
    // through `cloudChannel`, the engine's own flat law (`c * 400 >> 6`), which
    // takes row 0's sixteen to 100 of 255 rather than 132 — and the SIZE is the
    // remake's, like every particle size here (`docs`: the half of the engine that
    // draws a particle is not read), set where fourteen puffs read as a rolling
    // cloud instead of a handful of beads. Each puff is its own stage's colour
    // (`effects/burst.md`): it was the one grey for all of them (#411).
    setByteColour(sprite.material.color, puffColour(one))
    sprite.material.opacity = 1 - age
  }

  /** Lay one of a fireball's sprites out, as `cloudSprite` has it. */
  const kindle = (sprite: THREE.Sprite, shown: CloudSprite): void => {
    sprite.position.set(shown.x, shown.y, shown.z)
    sprite.scale.set(shown.width, shown.width, shown.width)
    setByteColour(sprite.material.color, shown.colour)
    sprite.material.opacity = shown.opacity
  }

  /** Lay one setter particle out, a streamer's as `moteSprite` has it, a smoke
   * jet's as `jetSprite` has it or a gas puff's as `gasSprite` has it. */
  const streak = (sprite: THREE.Sprite, shown: MoteSprite): void => {
    sprite.position.set(shown.x, shown.y, shown.z)
    sprite.scale.set(shown.width, shown.width, shown.width)
    setByteColour(sprite.material.color, shown.colour)
    sprite.material.opacity = shown.opacity
  }

  const redraw = (live: readonly Effect[]): void => {
    let i = 0
    let p = 0
    let b = 0
    let j = 0
    let s = 0
    let child = 0
    let jet = 0
    let g = 0
    drawn = []
    drawnJets = []
    drawnPuffs = []
    drawnStreamers = []
    drawnGas = []
    for (const effect of live) {
      for (const one of effect.rings) {
        const band = bandAt(i++)
        band.mesh.visible = true
        shape(band, one)
      }
      for (const one of effect.smoke) {
        const sprite = puffAt(p++)
        sprite.visible = true
        drape(sprite, one, effect.at)
        const { x, y, z } = sprite.position
        drawnPuffs.push({ at: { x, y, z }, colour: one.kind.colour, age: one.age })
      }
      for (const cloud of effect.clouds) {
        for (const blob of cloud.blobs) {
          const shown = cloudSprite(cloud, blob)
          const sprite = blobAt(b++, shown.lit)
          sprite.visible = true
          kindle(sprite, shown)
          const { x, y, z } = sprite.position
          drawn.push({ at: { x, y, z }, colour: cloud.colour, age: cloud.age })
        }
      }
      for (const streamer of effect.jets) {
        for (const one of streamerMotes(streamer)) {
          const shown = jetSprite(one, effect.at)
          const sprite = jetAt(j++)
          sprite.visible = true
          streak(sprite, shown)
          drawnJets.push({
            at: { x: shown.x, y: shown.y, z: shown.z },
            child: jet,
            type: one.kind.type,
            colour: one.kind.colour,
            age: one.age,
            width: shown.width
          })
        }
        jet++
      }
      for (const streamer of effect.streamers) {
        for (const one of streamerMotes(streamer)) {
          const shown = moteSprite(one)
          const sprite = streamerAt(s++)
          sprite.visible = true
          streak(sprite, shown)
          drawnStreamers.push({
            at: { x: shown.x, y: shown.y, z: shown.z },
            child,
            type: one.kind.type,
            age: one.age,
            width: shown.width
          })
        }
        child++
      }
      for (const one of effect.gas === null ? [] : liveMotes(effect.gas.slots)) {
        const shown = gasSprite(one, height())
        const sprite = gasAt(g++)
        sprite.visible = true
        streak(sprite, shown)
        drawnGas.push({
          at: { x: shown.x, y: shown.y, z: shown.z },
          colour: one.kind.colour,
          age: one.age,
          width: shown.width
        })
      }
    }
    for (let rest = i; rest < bands.length; rest++) bands[rest].mesh.visible = false
    for (let rest = p; rest < puffs.length; rest++) puffs[rest].visible = false
    for (let rest = b; rest < blobs.length; rest++) blobs[rest].visible = false
    for (let rest = j; rest < jetPuffs.length; rest++) jetPuffs[rest].visible = false
    for (let rest = s; rest < streamerPuffs.length; rest++) streamerPuffs[rest].visible = false
    for (let rest = g; rest < gasPuffs.length; rest++) gasPuffs[rest].visible = false
  }

  return {
    draw: redraw,
    fireball: () => drawn,
    jets: () => drawnJets,
    paintJets(types) {
      jetPuffs.forEach((sprite, n) => {
        sprite.visible = n < drawnJets.length && types.includes(drawnJets[n].type)
      })
    },
    puffs: () => drawnPuffs,
    paintPuffs(colours) {
      const listed = (colour: DrawnPuff['colour']): boolean =>
        colours.some((one) => one.every((c, k) => c === colour[k]))
      puffs.forEach((sprite, n) => {
        sprite.visible = n < drawnPuffs.length && listed(drawnPuffs[n].colour)
      })
      for (const band of bands) band.mesh.visible = false
      for (const sprite of [...blobs, ...jetPuffs, ...streamerPuffs, ...gasPuffs]) sprite.visible = false
    },
    streamers: () => drawnStreamers,
    paintStreamers(live) {
      streamerPuffs.forEach((sprite, n) => {
        sprite.visible = live && n < drawnStreamers.length
      })
    },
    gas: () => drawnGas,
    dispose() {
      for (const band of bands) {
        root.remove(band.mesh)
        band.geometry.dispose()
        band.material.dispose()
      }
      for (const sprite of [...puffs, ...blobs, ...jetPuffs, ...streamerPuffs, ...gasPuffs]) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      puffTexture.dispose()
      bands.length = 0
      puffs.length = 0
      blobs.length = 0
      jetPuffs.length = 0
      streamerPuffs.length = 0
      gasPuffs.length = 0
      drawn = []
      drawnJets = []
      drawnPuffs = []
      drawnStreamers = []
      drawnGas = []
    }
  }
}
