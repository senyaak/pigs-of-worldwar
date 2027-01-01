// THE FIELD, AS SOUND ASKS FOR IT (contracts/sound.ts, `SoundWorld`): the
// camera that hears, and where a thing that makes a noise is at this moment —
// off the engine itself and not the frame's snapshot, because a sound is asked
// for in the middle of a step, by things made in it.

import { ThingKind } from '../../contracts/sound'
import type { SoundWorld } from '../../contracts/sound'
import type { SceneCore } from './core'
import { listener } from './mapReadout'

export const soundWorld = (core: SceneCore, networkGame: boolean): SoundWorld => {
  const { engine, game, chase } = core
  return {
    // In a network game the exe's setter writes nothing (0x4A0520;
    // `frontend/network-game-flag.md`).
    shake(distance) {
      if (!networkGame) chase.shake(distance)
    },
    listener: () => listener(core),
    acting: () => game.currentPig.id,
    where({ kind, id }) {
      switch (kind) {
        case ThingKind.Pig: {
          const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === id)
          return pig === undefined ? null : pig.position
        }
        case ThingKind.Mount:
          return engine.snapshot().mounts.find((one) => one.id === id) ?? null
        case ThingKind.Airship: {
          // A strike airship, or the ambient one, named apart from them (lib/game/ambientAirships.ts).
          const { airships, ambient } = engine.snapshot()
          return airships.find((one) => one.id === id) ?? (ambient !== null && ambient.id === id ? ambient : null)
        }
        case ThingKind.Lob:
          return engine.snapshot().lobs.find((one) => one.id === id) ?? null
      }
    }
  }
}
