// THE PARTICLE MEMORY: the one block every effect's arrays are placed in, and what an array
// finds there.
//
// `[exe]` `effects/memory.md` in the disasm repo, 0x486950, 0x486AB0 and 0x4873C0 read
// whole. 81,920 bytes at 0x523DC8:
//
// - An effect asks for its particles, 40 bytes each (0x4880D5), and some for a cloud's
//   records, 20 bytes each (0x489289, 0x48C0A0). An array goes into the first gap from the
//   start that is LONGER than it: a block that begins where the array would end is in the
//   way (0x4869CC..0x4869DB).
// - When it would end at the memory's end or past it, the oldest effect that is not a kept
//   one is stripped of its arrays (0x4873C0), and it is tried again from the same place and
//   not from the start (0x486A18..0x486A28). So the space that came free, which lies before
//   it, is not looked at, all four tries fail, and the array is not placed. The next one
//   asked for can have that space.
// - Nothing is ever cleared, neither by a free nor by a new array. The one that reads what
//   was there is an effect whose slot was left inert (lib/game/effectList.ts).
//
// What is kept of the contents is a particle for each 40 bytes, as the last array over them
// was given back: every array is a whole number of those long, so they all begin on one.
//
// Pure: it knows places and particles, and not whose they are.

import type { Blob } from './cloud'
import type { Mote } from './motes'
import { resetMote, zeroMote } from './particleSlots'
import type { ParticleArray } from './particleSlots'

/** The size of it all: 0x523DC8..0x537DC8. */
export const MEMORY_BYTES = 0x14000
export const PARTICLE_BYTES = 0x28
export const RECORD_BYTES = 0x14
/** How often a place is looked for (0x4869B1, 0x486A2A). */
const TRIES = 4

/** One array's place. */
export interface Block {
  readonly at: number
  readonly bytes: number
}

export interface EffectMemory {
  /** A place for so many bytes, or null when there is none; `reclaim` strips the oldest
   * effect, and is called on every try that fails. */
  ask(bytes: number, reclaim: () => void): Block | null
  /** What lies at a place, read as particles. Memory no array has used is zeros: particles
   * of age 0 that never age and are not seen. */
  read(block: Block): Mote[]
  /** Give a particle array's place back, with the particles as they are. */
  freeParticles(block: Block, slots: ParticleArray['slots']): void
  /** …and a cloud's. A record holds its colour where a particle holds its age
   * (`effects/cloud.md`, `+0x10`), a word over 100 for every colour there is, so what is
   * left reads as dead ones. Null is an array that was never filled, and changed nothing. */
  freeRecords(block: Block, records: readonly Blob[] | null): void
  /** Every place given out, the lowest first. */
  blocks(): readonly Block[]
}

export function createEffectMemory(): EffectMemory {
  const placed: Block[] = []
  /** By place, in particles from the start. */
  const contents = new Map<number, Mote>()

  const free = (block: Block): number => {
    const index = placed.indexOf(block)
    if (index < 0) throw new Error(`effectMemory: nothing is placed at ${block.at}`)
    placed.splice(index, 1)
    return block.at / PARTICLE_BYTES
  }

  return {
    ask(bytes, reclaim) {
      let at = 0
      for (let tries = 0; tries < TRIES; ) {
        const inWay = placed.find((one) => one.at >= at && one.at <= at + bytes)
        if (inWay !== undefined) {
          at = inWay.at + inWay.bytes
        } else if (at + bytes >= MEMORY_BYTES) {
          reclaim()
          tries += 1
        } else {
          const block = { at, bytes }
          placed.push(block)
          placed.sort((a, b) => a.at - b.at)
          return block
        }
      }
      return null
    },
    read({ at, bytes }) {
      const first = at / PARTICLE_BYTES
      return Array.from({ length: bytes / PARTICLE_BYTES }, (_, i) => {
        const left = contents.get(first + i)
        return left === undefined ? zeroMote() : { ...left }
      })
    },
    freeParticles(block, slots) {
      const first = free(block)
      for (let i = 0; i < block.bytes / PARTICLE_BYTES; i++) contents.set(first + i, slots[i] ?? resetMote())
    },
    freeRecords(block, records) {
      const first = free(block)
      if (records === null) return
      const each = PARTICLE_BYTES / RECORD_BYTES
      for (let i = 0; i < block.bytes / PARTICLE_BYTES; i++) {
        contents.set(first + i, { ...resetMote(), ...records[i * each] })
      }
    },
    blocks: () => placed
  }
}
