// The frontend's STEAM CLOUD — one emitter of grey puffs that swell, rise and
// fade. Pure: no DOM, no canvas, the random numbers handed in, so a unit spec
// holds it to the exe's numbers (unit/steamClouds.spec.ts).
//
// Read whole in `frontend/particles.md` (disasm repo), class vtable 0x4BC3E0:
// the ctor 0x419C90, the update 0x419D80 over the emitter base's 0x419AC0,
// one puff's step 0x419E00, its colour 0x419EA0 and size 0x419F50, the draw
// 0x419B20, and the emit 0x419C20 into a fixed array of twenty slots.
//
// What the player sees: a cloud is born where it is spawned and for its first
// two dozen ticks breathes out one puff a tick, a little scattered round that
// point. Each puff drifts on the cloud's velocity, jitters a pixel either way,
// floats upward faster and faster, and over its 25 ticks grows from 40 px
// across to 174 while its grey fades from 80 to nothing — and it is ADDED to
// the screen under it, so steam can only lighten. Only twenty puffs fit: the
// 21st and later emissions of a still-full cloud are dropped. While the screen
// is not standing (the exe's `[0x512E48]` clear) a cloud stops breathing and
// its puffs age three ticks a tick, so they thin out and vanish.

/** C's `rand()`: an integer 0..32767. The frontend's own wrapper is 0x419230. */
export type Rand = () => number

/** Where a cloud starts and how it drifts, in the frontend's half-height
 * space: x across 640, y down 240, doubled at the draw. */
export interface SteamSpawn {
  x: number
  y: number
  vx: number
  vy: number
}

/** One puff — the exe's 12-byte slot: x, y, vx, vy and an age. */
export interface Puff {
  x: number
  y: number
  vx: number
  vy: number
  age: number
}

export interface SteamCloud {
  x: number
  y: number
  vx: number
  vy: number
  /** Ticks since it was born — the base's `+0x08`, stepped by 0x419310. */
  age: number
  /** The twenty slots, null where free (the exe's age -1). */
  slots: (Puff | null)[]
  /** Past its life: the list drops it (0x419D90, 0x41929E). */
  dead: boolean
}

/** The two sounds a cloud is born with — FESounds 25 and 26, `rand % 2`
 * (0x419CE2..0x419CF3). */
export enum SteamSound {
  First = 'STEAM001',
  Second = 'STEAM002'
}

/** At volume 50 of 100 (0x419CCD). */
export const STEAM_GAIN = 0.5

/** The slots a cloud holds — 20 (0x419CFF), each built free (0x419A40). */
export const STEAM_SLOTS = 20
/** A cloud breathes while its age, just stepped, is under 25 (0x419D96). */
const BREATHES_UNDER = 25
/** …and dies once it is past 50 (0x419D8B). */
const DIES_PAST = 50
/** A puff is freed at 25 (0x419E2B). */
export const PUFF_LIFE = 25
/** What an unsettled tick adds to a puff's age on top of its own one
 * (0x419E12..0x419E18). */
const UNSETTLED_AGEING = 2

/** A newborn cloud. Its sound is `steamSound`, which takes the first random
 * number the exe's ctor does. */
export function steamCloud(spawn: SteamSpawn): SteamCloud {
  return {
    x: spawn.x,
    y: spawn.y,
    vx: spawn.vx,
    vy: spawn.vy,
    age: 0,
    slots: Array.from({ length: STEAM_SLOTS }, () => null),
    dead: false
  }
}

/** Which of the two the ctor plays (0x419CE2..0x419CF7). */
export function steamSound(rand: Rand): SteamSound {
  return rand() % 2 === 0 ? SteamSound.First : SteamSound.Second
}

/** `rand() % n - k`, the exe's jitter: C's remainder of a non-negative
 * number, so 0..n-1 before the shift. */
const jitter = (rand: Rand, n: number, k: number): number => (rand() % n) - k

/**
 * ONE frontend tick of a cloud (0x419D80). `settled` is the exe's
 * `[0x512E48]` as the particle pump reads it: the screen in front is not
 * leaving.
 */
export function tickSteam(cloud: SteamCloud, settled: boolean, rand: Rand): void {
  // Every live puff: move, age, then its own step (0x419AC0's loop).
  for (let i = 0; i < cloud.slots.length; i++) {
    const puff = cloud.slots[i]
    if (!puff) continue
    puff.x += puff.vx
    puff.y += puff.vy
    puff.age += 1
    if (!settled) puff.age += UNSETTLED_AGEING
    if (puff.age >= PUFF_LIFE) {
      cloud.slots[i] = null
      continue
    }
    // A pixel either way on each axis, x first (0x419E48, 0x419E60) …
    puff.x += jitter(rand, 3, 1)
    puff.y += jitter(rand, 3, 1)
    // … and every other tick of the CLOUD's age, a little more lift
    // (0x419E71..0x419E85) — the age before this tick steps it.
    if (cloud.age % 2 === 0) puff.vy -= 1
  }
  cloud.age += 1
  if (cloud.age > DIES_PAST) {
    cloud.dead = true
    return
  }
  if (cloud.age >= BREATHES_UNDER || !settled) return
  // The new puff: the y's scatter is drawn first, then the x's (0x419DAC,
  // 0x419DC1), each `rand % 7 - 3` round the cloud's own point.
  const dy = jitter(rand, 7, 3)
  const dx = jitter(rand, 7, 3)
  const free = cloud.slots.indexOf(null)
  // A full cloud drops the puff without a word (0x419C3E).
  if (free < 0) return
  cloud.slots[free] = { x: cloud.x + dx, y: cloud.y + dy, vx: cloud.vx, vy: cloud.vy, age: 0 }
}

/** How a puff is drawn, in SCREEN pixels: centred on (x, y), `width` across
 * and as tall, its grey out of 255 (the diffuse's three channels; its alpha
 * is 0x7F and the blend ONE:ONE, so the grey is what the texture is
 * multiplied by before it is added). */
export interface PuffLook {
  x: number
  y: number
  width: number
  grey: number
}

/** The exe's `age * 1024 / 25`, its fixed-point share of a puff's life
 * (0x419EAA..0x419EB6, and the same in 0x419F54). */
const lived = (age: number): number => Math.floor((age * 1024) / 25)

export function puffLook(puff: Puff): PuffLook {
  const share = lived(puff.age)
  // The half-size 20 + 2.8 a tick (0x419F65..0x419F86) …
  const half = Math.trunc((70 * share + 20480) / 1024)
  return {
    // … y doubled into the 480-line screen, and the record's width and
    // height both TWICE it (0x419B95..0x419BAB): edge to edge, centred under
    // flag 0x10 (library/notes.md, the record table).
    x: puff.x,
    y: puff.y * 2,
    width: half * 2,
    // 80 at birth down to nothing at 25 (0x419EC1..0x419ED7).
    grey: Math.trunc(((1024 - share) * 80) / 1024)
  }
}

/**
 * The ambient spawner's steam arm (0x419414..0x419493, the tail of the pump
 * 0x419280), on a screen of the MAIN MENU's kind: one tick in 120 a cloud
 * crosses at mid-height from one side or the other — the table at 0x4C0808.
 * `rand` is asked twice, the period then the side, as the exe asks it.
 */
const AMBIENT_PERIOD = 120
export const AMBIENT_STEAM: readonly SteamSpawn[] = [
  { x: 20, y: 117, vx: 12, vy: 0 },
  { x: 620, y: 117, vx: -12, vy: 0 }
]
export function ambientSteam(rand: Rand): SteamSpawn | null {
  if (rand() % AMBIENT_PERIOD !== 0) return null
  return AMBIENT_STEAM[rand() % AMBIENT_STEAM.length]
}

/** The SQUAD screen's pair: from the top right drifting down-left, and from
 * below the bottom left rising — 0x42D6F8..0x42D739, the same four numbers
 * again at 0x42A4AE..0x42A4ED. */
export const SQUAD_STEAM: readonly SteamSpawn[] = [
  { x: 600, y: 0, vx: -5, vy: 5 },
  { x: 40, y: 256, vx: 3, vy: -5 }
]
