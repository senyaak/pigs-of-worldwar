// THE FRONTEND'S PARTICLE LIST — one list for the whole frontend, as the exe
// keeps one (`frontend/particles.md`, `frontend/coins.md`): a linked list at
// `[0x511778]`, pumped once a frontend tick by 0x419280 (called at 0x42766F
// on every screen kind but 10 and 19) and drawn by 0x4192C0 AFTER the whole
// frontend (0x418892), so what is on it is over every screen and outlives the
// screen that spawned it. It is emptied by 0x4192E0 when the frontend is torn
// down (0x426C40): a battle starts with none.
//
// So it is a module, not a screen's: whichever frontend screen is the view
// pumps it in its tick (`tick`) and paints it last in its draw (`draw`), and
// the root clears it when the view leaves the frontend. Its classes are the
// steam clouds (ui/particles/steam.ts) and the machinery's sparks
// (ui/particles/sparks.ts); the sparkles join it.
//
// What it is drawn WITH is `Language/Tims/FEFXTIMS.MTD`: the frontend loads
// it at 0x486670 (called from 0x47DFE4 and 0x47E7E2) and parks its base at
// `[0x520668]+0x418` (0x486688). A class draws entry base + its own number,
// and the steam cloud's and the sparks' is 3 (0x419C80, in both vtables):
// `steam`, a soft 32×32 round puff.

import {
  STEAM_GAIN,
  ambientSteam,
  puffLook,
  steamCloud,
  steamSound,
  tickSteam
} from './steam'
import type { Rand, SteamCloud, SteamSpawn } from './steam'
import { BURST_LIFE, SPARKS_GAIN, SPARKS_SOUND, sparkLook, sparksBurst, tickSparks } from './sparks'
import type { SparksBurst, SparksSpawn } from './sparks'
import { loadTims, tinted } from '../sprites'
import type { Sprite } from '../sprites'
import type { Bank } from '../../audio/bank'
import { SILENT } from '../../audio/bank'
import { reportFailure } from '../../failures/report'

/** The frontend's particle art (0x4D60F4, the string 0x486674 pushes). */
const PARTICLE_ART = 'Language/Tims/FEFXTIMS.MTD'
/** Entry base + 3, the steam's and the sparks' own (0x419C80): `steam.tim`. */
const STEAM_ART = 'steam'

/** C's `rand()`, which the frontend's wrapper 0x419230 calls outside a
 * replay. The frontend is not on the battle's seeded stream. */
const rand: Rand = () => Math.floor(Math.random() * 32768)

/** What the screen pumping the list says about itself this tick. */
export interface FrontendTick {
  /** The exe's `[0x512E48]`: set each tick for a record with nothing over it
   * (0x427879) and cleared for one that is leaving (0x42A27A). */
  settled: boolean
  /** Whether this is a screen of the MAIN MENU's kind (kind 1: MAIN MENU,
   * ONE PLAYER and OPTIONS, `frontend/fifty-two-menus.md`) — the only one the
   * ambient steam crosses (0x419419..0x419441). */
  ambientSteam: boolean
}

let clouds: SteamCloud[] = []
let bursts: SparksBurst[] = []
let bank: Bank = SILENT
let steamArt: Sprite | null = null
/** `steam` multiplied through by a spark's colour, one per age it can be
 * drawn at (0..7): the diffuse it is modulated by (ui/particles/sparks.ts). */
let sparkArt: Sprite[] = []
let loading: Promise<void> | null = null

/** Take the frontend's bank (`loadFrontend`, which every screen pumping the
 * list has already opened) and fetch the art, once. A miss is a report and
 * nothing drawn. */
export function loadParticles(frontendBank: Bank): Promise<void> {
  bank = frontendBank
  loading ??= (async () => {
    try {
      const art = (await loadTims(PARTICLE_ART)).get(STEAM_ART)
      sparkArt = await Promise.all(
        Array.from({ length: BURST_LIFE }, (_, age) =>
          tinted(art, sparkLook({ x: 0, y: 0, vx: 0, vy: 0, age }).colour)
        )
      )
      steamArt = art
    } catch (error) {
      reportFailure('loading the frontend particles', error)
    }
  })()
  return loading
}

/** A new cloud, heard as it is born (0x419CF7). */
export function spawnSteam(spawn: SteamSpawn): void {
  bank.play(steamSound(rand), { gain: STEAM_GAIN })
  clouds.push(steamCloud(spawn))
}

/** A new burst of sparks. It is heard only when no other burst is alive: the
 * exe counts the live ones in `[0x511788]` and plays SPARKS02 only at 0
 * (0x419FEC..0x41A011, the dtor 0x41A090), so a slam throwing a burst every
 * tick is heard once, as it starts. */
export function spawnSparks(spawn: SparksSpawn): void {
  if (bursts.length === 0) bank.play(SPARKS_SOUND, { gain: SPARKS_GAIN })
  bursts.push(sparksBurst(spawn))
}

/** One frontend tick of the whole list: every particle's own update, the
 * dead dropped, then the ambient spawner (0x419280, 0x419320). */
export function tickParticles(tick: FrontendTick): void {
  for (const cloud of clouds) tickSteam(cloud, tick.settled, rand)
  clouds = clouds.filter((cloud) => !cloud.dead)
  for (const burst of bursts) tickSparks(burst, tick.settled, rand)
  bursts = bursts.filter((burst) => !burst.dead)
  // The ambient arm's own gate is 0x419630: the screen settled (and a flag
  // of its own, `[0x51ABA0]`, not yet read — docs/facts/frontend-particles.md).
  if (tick.ambientSteam && tick.settled) {
    const spawn = ambientSteam(rand)
    if (spawn) spawnSteam(spawn)
  }
}

/** Paint the list over the screen just drawn: every live puff of every cloud
 * and every live spark of every burst, ADDED (flags 0x51 carry 0x40, ONE:ONE)
 * and modulated by its colour. */
export function drawParticles(context: CanvasRenderingContext2D): void {
  if (!steamArt || (clouds.length === 0 && bursts.length === 0)) return
  const art = steamArt
  context.save()
  context.globalCompositeOperation = 'lighter'
  for (const cloud of clouds) {
    for (const puff of cloud.slots) {
      if (!puff) continue
      const look = puffLook(puff)
      if (look.grey <= 0) continue
      context.globalAlpha = look.grey / 255
      context.drawImage(art.image, look.x - look.width / 2, look.y - look.width / 2, look.width, look.width)
    }
  }
  context.globalAlpha = 1
  for (const burst of bursts) {
    for (const spark of burst.slots) {
      if (!spark) continue
      const look = sparkLook(spark)
      const lit = sparkArt[spark.age]
      if (!lit) continue
      context.drawImage(lit.image, look.x - look.width / 2, look.y - look.width / 2, look.width, look.width)
    }
  }
  context.restore()
}

/** The frontend is torn down: nothing on the list survives it (0x4192E0). */
export function clearParticles(): void {
  clouds = []
  bursts = []
}

/** What is on the list, for the specs. */
export interface ParticleCounts {
  clouds: number
  puffs: number
  bursts: number
  sparks: number
}

/** For the specs: how many clouds and bursts are on the list, and how many
 * puffs and sparks. */
export function particleCounts(): ParticleCounts {
  let puffs = 0
  for (const cloud of clouds) for (const puff of cloud.slots) if (puff) puffs++
  let sparks = 0
  for (const burst of bursts) for (const spark of burst.slots) if (spark) sparks++
  return { clouds: clouds.length, puffs, bursts: bursts.length, sparks }
}
