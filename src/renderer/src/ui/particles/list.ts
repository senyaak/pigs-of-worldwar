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
// steam clouds (ui/particles/steam.ts), the machinery's sparks
// (ui/particles/sparks.ts) and the sparkles (ui/particles/sparkles.ts).
//
// What it is drawn WITH is `Language/Tims/FEFXTIMS.MTD`: the frontend loads
// it at 0x486670 (called from 0x47DFE4 and 0x47E7E2) and parks its base at
// `[0x520668]+0x418` (0x486688). A class draws entry base + its own number,
// and the steam cloud's and the sparks' is 3 (0x419C80, in both vtables):
// `steam`, a soft 32×32 round puff; the sparkle's is 2 (0x41969F), `sparkle`.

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
import { ambientSparkle, coinSparkle, sparkle, sparkleLook, tickSparkles } from './sparkles'
import type { Sparkle, SparkleSpawn } from './sparkles'
import { FrontendKind } from './kinds'
import { loadTims, tinted } from '../sprites'
import type { Sprite } from '../sprites'
import type { Bank } from '../../audio/bank'
import { SILENT } from '../../audio/bank'
import { reportFailure } from '../../failures/report'

/** The frontend's particle art (0x4D60F4, the string 0x486674 pushes). */
const PARTICLE_ART = 'Language/Tims/FEFXTIMS.MTD'
/** Entry base + 3, the steam's and the sparks' own (0x419C80): `steam.tim`. */
const STEAM_ART = 'steam'
/** Entry base + 2, the sparkle's own (0x419697..0x4196A5): `sparkle.tim`. */
const SPARKLE_ART = 'sparkle'

/** The exe's `[0x51C568]`, how many teams are in play, which picks the
 * squad's sparkle table (0x4193B5). Every one-player path sets it to 1
 * (0x426F8E, 0x426FA4, 0x42CE2E), and the remake's frontend has no other yet:
 * MULTI-PLAYER's count and its PLAYER screen are
 * [#693](https://github.com/senyaak/pigs-of-worldwar/issues/693). */
const TEAMS_IN_PLAY = 1

/** C's `rand()`, which the frontend's wrapper 0x419230 calls outside a
 * replay. The frontend is not on the battle's seeded stream. */
const rand: Rand = () => Math.floor(Math.random() * 32768)

/** What the screen pumping the list says about itself this tick. */
export interface FrontendTick {
  /** The exe's `[0x512E48]`: set each tick for a record with nothing over it
   * (0x427879) and cleared for one that is leaving (0x42A27A). */
  settled: boolean
  /** The layout of the screen in front — of the deepest overlay over it, as
   * 0x419520 answers: the ambient steam crosses only the machine's kind
   * (0x419419..0x419441), and the sparkles glint by kind (0x419320). */
  kind: FrontendKind
}

let clouds: SteamCloud[] = []
let bursts: SparksBurst[] = []
let sparkles: Sparkle[] = []
/** Sparkles born since the last tick: they join the list unticked
 * (`tickSparkles`). */
let born: Sparkle[] = []
let bank: Bank = SILENT
let steamArt: Sprite | null = null
let sparkleArt: Sprite | null = null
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
      const set = await loadTims(PARTICLE_ART)
      const art = set.get(STEAM_ART)
      sparkArt = await Promise.all(
        Array.from({ length: BURST_LIFE }, (_, age) =>
          tinted(art, sparkLook({ x: 0, y: 0, vx: 0, vy: 0, age }).colour)
        )
      )
      steamArt = art
      sparkleArt = set.get(SPARKLE_ART)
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

/** A new sparkle, at a point of the frontend's half-height space. */
export function spawnSparkle(spawn: SparkleSpawn): void {
  born.push(sparkle(spawn))
}

/** A flying coin's trail: one sparkle a tick round its point (0x4198E1..
 * 0x419928). The coin is not on this list yet — it still flies in
 * ui/playerScreen.ts, which calls this from its own update (the move is
 * [#796](https://github.com/senyaak/pigs-of-worldwar/issues/796)). */
export function spawnCoinTrail(x: number, y: number): void {
  spawnSparkle(coinSparkle(x, y, rand))
}

/** Whether the menus still puff and glint by themselves — the exe's
 * `[0x51ABA0]`, clear (0x419630, whose two callers are the ambient arms'
 * alone: 0x41935F and 0x419426). */
let ambient = true

/** The menus' ambient steam and glints, on or off. The promotion hint turns
 * them off and nothing in the game turns them on again
 * (lib/game/promotionHint.ts, 0x42CD36). What is already on the list lives
 * its life out, and a screen's own clouds, sparks and coins are not ambient. */
export function setAmbient(on: boolean): void {
  ambient = on
}

/** One frontend tick of the whole list: every particle's own update, the
 * dead dropped, then the ambient spawner (0x419280, 0x419320). */
export function tickParticles(tick: FrontendTick): void {
  for (const cloud of clouds) tickSteam(cloud, tick.settled, rand)
  clouds = clouds.filter((cloud) => !cloud.dead)
  for (const burst of bursts) tickSparks(burst, tick.settled, rand)
  bursts = bursts.filter((burst) => !burst.dead)
  sparkles = tickSparkles(sparkles, born)
  born = []
  // The ambient arms' own gate is 0x419630: the screen settled, and the
  // promotion hint not yet given this launch. The sparkles' arm runs first
  // (0x419320), then the steam's (0x419414); a sparkle born here is on the
  // list already, behind this tick's walk.
  if (!tick.settled || !ambient) return
  const glint = ambientSparkle(tick.kind, TEAMS_IN_PLAY, rand)
  if (glint) sparkles.push(sparkle(glint))
  if (tick.kind === FrontendKind.Machine) {
    const spawn = ambientSteam(rand)
    if (spawn) spawnSteam(spawn)
  }
}

/** Paint the list over the screen just drawn: every live puff of every cloud,
 * every live spark of every burst and every sparkle, ADDED (flags 0x51 carry
 * 0x40, ONE:ONE) and modulated by its colour. */
export function drawParticles(context: CanvasRenderingContext2D): void {
  if (!steamArt || !sparkleArt) return
  if (clouds.length === 0 && bursts.length === 0 && sparkles.length === 0 && born.length === 0) return
  const art = steamArt
  const glint = sparkleArt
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
  for (const one of [...sparkles, ...born]) {
    const look = sparkleLook(one)
    if (look.width <= 0 || look.grey <= 0) continue
    context.globalAlpha = look.grey / 255
    context.drawImage(glint.image, look.x - look.width / 2, look.y - look.width / 2, look.width, look.width)
  }
  context.restore()
}

/** The frontend is torn down: nothing on the list survives it (0x4192E0). */
export function clearParticles(): void {
  clouds = []
  bursts = []
  sparkles = []
  born = []
}

/** What is on the list, for the specs. */
export interface ParticleCounts {
  clouds: number
  puffs: number
  bursts: number
  sparks: number
  sparkles: number
}

/** For the specs: how many clouds, bursts and sparkles are on the list, and
 * how many puffs and sparks. */
export function particleCounts(): ParticleCounts {
  let puffs = 0
  for (const cloud of clouds) for (const puff of cloud.slots) if (puff) puffs++
  let sparks = 0
  for (const burst of bursts) for (const spark of burst.slots) if (spark) sparks++
  return { clouds: clouds.length, puffs, bursts: bursts.length, sparks, sparkles: sparkles.length + born.length }
}

/** For the specs: where each sparkle stands, in the frontend's half-height
 * space, and its age. */
export function sparklePoints(): Sparkle[] {
  return [...sparkles, ...born].map((one) => ({ ...one }))
}
