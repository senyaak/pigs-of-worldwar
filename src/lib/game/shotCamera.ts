// THE CAMERA ON A SHOT: what the view is on from the moment a shot leaves until
// it is over, and what it is left on then.
//
// Read in `weapons/blast-marker-by-kind.md` (the disasm repo):
//
// - the fire arms of 6, 7, 11, 12, 13, 15, 17 and 18 hand the camera the round in
//   mode 1, which stands still and turns after it; those of 19..22, 24..33,
//   39..44 and 47..49 hand it the projectile in the flight view, mode 0x0B, which
//   is 0x0D; 16 and 34 their missile (§ Who is the subject). Those of 8, 9, 10,
//   14, 45 and 46, and the four laid by hand, hand it nothing;
// - the camera stays on the pig for a burst's whole count, and at the end of it
//   8, 9, 10 and 45 hand it the last round in mode 1, if the pig still holds one
//   and the camera is on the pig (0x479E49..0x479E91); 14 and 46 never do
//   (`weapons/fire/sights-after-shot.md`);
// - **the camera on a projectile that goes off is put into mode 2**, on a marker
//   there (0x435814..0x435886), but for the three below;
// - one that bursts into pieces hands it on to one of them, in the flight view —
//   or, 40's mine and 42's droplet, in mode 1 (§ C);
// - a round that met no pig and ended on land lets go of it: mode 1 with no
//   subject stands still, turned as it was (§ D, 0x434E0F, 0x4A125E);
// - 25 MADNESS asks for mode 2 on the last pig gone mad (§ E, 0x432D22);
// - and whatever the water put out, a round and a shell with pieces included,
//   goes under with the camera on it and brings mode 2 up at the end of its sink
//   (§ The quiet end, 0x4328C9);
// - 40's watched mine planted is no projectile any more, and lets go of the
//   camera the way a round does (0x4A7ED0..0x4A7EF3); the last of its mines the
//   ground refuses takes it, in mode 0x0A (0x4375B8, 0x4375C7), and goes off
//   under it (`weapons/cluster.md` § The camera, from the burst to the end of the
//   turn).
//
// What a round does to the camera by hitting a PIG is lib/game/battle/hitCamera.ts;
// mode 2 itself lib/game/blastCamera.ts. A laid charge the clock ran out over has a
// camera of its own (lib/game/chargeCamera.ts), and so has a strike airship's bomb
// (lib/game/strikeCamera.ts).
//
// Pure, like the rest of lib/game. No rule reads any of it.

import type { BlastCamera } from './blastCamera'
import type { Bullets } from './bullets'
import type { Pig } from './game'
import type { Lobbed } from './grenade'
import type { Lobs } from './lobs'
import type { Laid, Mines } from './mines'
import type { Point } from './pose'
import { projectileOf } from './projectile'
import type { Shot } from './projectile'
import { goesOffOnTouch } from './rocket'

/** The guns whose fire arm hands the camera the round (0x47AD99, 0x47A3D2,
 * 0x47A938, 0x47AAEF). */
const WATCHED_ROUNDS: ReadonlySet<Shot['skill']> = new Set([6, 7, 11, 12, 13, 15, 17, 18])

/** The bursts whose end hands it their last round (0x479E49..0x479E91). */
const WATCHED_AFTER_THE_BURST: ReadonlySet<Shot['skill']> = new Set([8, 9, 10, 45])

/** The two whose piece the camera watches from where it stands: 40 MINE SHELL
 * (0x434BFE) and 42 FIRE RAIN (0x43480C) ask for mode 1. */
const WATCHED_FROM_THE_BURST: ReadonlySet<Lobbed['skill']> = new Set([40, 42])

export enum ShotLook {
  /** The flight view, mode 0x0D: in behind it and round it. */
  Ride = 'ride',
  /** Mode 1: standing still, turning after it. */
  Turn = 'turn',
  /** Mode 0x0A, the jetpack's and 34's: on a mine the ground refused. */
  Jet = 'jet',
  /** No subject: standing still, turned as it was (0x4A125E, 0x4A19EE). */
  Still = 'still'
}

/** Which of the two lists of what flies it is in. */
export enum ShotKind {
  Round = 'round',
  Lob = 'lob'
}

/** The camera as whoever draws it needs it. */
export type ShotView =
  | { look: ShotLook.Ride | ShotLook.Turn; of: ShotKind; id: Shot['id'] | Lobbed['id'] }
  | { look: ShotLook.Jet; mine: Laid['id']; at: Point; heading: Laid['heading'] }
  | { look: ShotLook.Still }

/** What is asked of the field once a step, after everything has moved. */
export interface ShotField {
  rounds: Pick<Bullets, 'live'>
  lobs: Pick<Lobs, 'all' | 'heir'>
  mines: Pick<Mines, 'laid' | 'at'>
  /** Whether 16's missile or 34's is up, sinking included. */
  missile: () => boolean
}

export interface ShotCamera {
  /** A gun's round is leaving: a volley's last, the one its camera is handed
   * (0x47A87B). A burst's leaves the camera where it is. */
  round(shot: Shot): void
  /** A burst's count is over, `last` the round its pig still holds. */
  burstOver(last: Shot): void
  /** A thrown or launched projectile is leaving. */
  lob(shot: Lobbed): void
  /** 16's missile, or 34's (0x47ABE6, 0x47B0F5). The view of either is its own
   * (three/battle/watch.ts); what comes after it is the same mode 2. */
  missile(): void
  /** A MADNESS canister has let its mad pigs loose, `pig` the last of them:
   * mode 2 on it, with no test of what the camera was on (0x432D22,
   * and at a douse 0x437D82). */
  maddened(pig: Pig): void
  /** The turn's end has planted this mine… */
  planted(mine: Laid['id']): void
  /** …or refused it, which sets its fuse going. It takes the camera from the
   * mine or the empty spot a MINE SHELL left it on. One laid by hand finds no
   * shot's camera to take. */
  refused(mine: Pick<Laid, 'id' | 'x' | 'y' | 'z' | 'heading'>): void
  /** The camera's subject is gone and nothing takes its place. */
  letGo(): void
  /** A round has hit a pig, and the pig has the camera (0x478977): no later
   * round of the same press takes it back. */
  handOver(): void
  /** Once a step, last: a subject that is over hands the camera on. */
  update(field: ShotField): void
  /** Whether a shot has the camera, a missile among them. */
  holds(): boolean
  /** What the camera is on; null when no shot has it, and for a missile. */
  view(): ShotView | null
  /** Something else takes the camera: a pig hit, a crate, the next turn. */
  clear(): void
}

export interface ShotCameraWorld {
  /** Camera mode 2. */
  blast: Pick<BlastCamera, 'burst' | 'maddened'>
  /** Whose shot it is: behind it the view starts when no screen has told where
   * its camera stands. */
  shooter: () => Pig
}

type Subject =
  | { of: ShotKind.Round; shot: Shot }
  | { of: ShotKind.Lob; shot: Lobbed; look: ShotLook.Ride | ShotLook.Turn }
  /** `upright` for the mine the shell's burst handed the camera, the last of its
   * five made. */
  | { of: 'refused'; mine: Laid['id']; upright: boolean; at: Point; heading: Laid['heading'] }
  | { of: 'missile' }
  | { of: 'nobody' }

/** Whether this lob lies on the ground, a mine not yet planted. */
const lies = (shot: Lobbed, mines: ShotField['mines']): boolean => mines.laid().some((mine) => mine.id === shot.id)

const NOBODY: Subject = { of: 'nobody' }

export function createShotCamera(world: ShotCameraWorld): ShotCamera {
  let on: Subject | null = null
  /** A pig hit has had the camera since the last `clear`. */
  let handed = false

  const mode2 = (): void => {
    on = null
    world.blast.burst(world.shooter(), null)
  }

  /** A round is off the list. */
  const roundOver = (shot: Shot): void => {
    const row = projectileOf(shot.skill)
    // Sunk, or the 15 ROCKET, whose arm leaves the marker's gate up (0x433344).
    if (shot.sink !== null || (row !== null && goesOffOnTouch(row.kind))) mode2()
    else on = NOBODY
  }

  /** A lob is over: its piece has the camera, or mode 2. */
  const lobOver = (shot: Lobbed, lobs: ShotField['lobs']): void => {
    const heir = lobs.heir(shot)
    if (heir === null) {
      mode2()
      return
    }
    on = {
      of: ShotKind.Lob,
      shot: heir,
      look: WATCHED_FROM_THE_BURST.has(shot.skill) ? ShotLook.Turn : ShotLook.Ride
    }
  }

  return {
    round(shot) {
      if (handed || !WATCHED_ROUNDS.has(shot.skill)) return
      on = { of: ShotKind.Round, shot }
    },
    burstOver(last) {
      if (handed || on !== null || !WATCHED_AFTER_THE_BURST.has(last.skill)) return
      on = { of: ShotKind.Round, shot: last }
    },
    lob(shot) {
      on = { of: ShotKind.Lob, shot, look: ShotLook.Ride }
    },
    missile() {
      on = { of: 'missile' }
    },
    maddened(pig) {
      on = null
      world.blast.maddened(pig)
    },
    planted(mine) {
      if (on !== null && on.of === ShotKind.Lob && on.shot.id === mine) on = NOBODY
    },
    refused({ id, x, y, z, heading }) {
      // The pass goes over them in the order made, and the last refused has it:
      // the upright one, when it is among them.
      if (on === null || (on.of === 'refused' && on.upright)) return
      const upright = on.of === ShotKind.Lob && on.shot.id === id
      on = { of: 'refused', mine: id, upright, at: { x, y, z }, heading }
    },
    letGo() {
      on = NOBODY
    },
    handOver() {
      on = null
      handed = true
    },
    update(field) {
      if (on === null) return
      switch (on.of) {
        case ShotKind.Round:
          if (!field.rounds.live().includes(on.shot)) roundOver(on.shot)
          return
        case ShotKind.Lob:
          // Down on the ground it is a projectile still, off the lobs' list and
          // on the mines': mode 1 stands and looks at it until the turn's end.
          if (field.lobs.all().includes(on.shot) || lies(on.shot, field.mines)) return
          lobOver(on.shot, field.lobs)
          return
        case 'refused': {
          const { mine, upright } = on
          const body = field.mines.at().find((one) => one.of === mine) ?? field.lobs.all().find((one) => one.id === mine)
          if (body === undefined) mode2()
          else on = { of: 'refused', mine, upright, at: { x: body.x, y: body.y, z: body.z }, heading: body.heading }
          return
        }
        case 'missile':
          if (!field.missile()) mode2()
          return
        case 'nobody':
          return
      }
    },
    holds: () => on !== null,
    view() {
      if (on === null) return null
      switch (on.of) {
        case ShotKind.Round:
          return { look: ShotLook.Turn, of: ShotKind.Round, id: on.shot.id }
        case ShotKind.Lob:
          return { look: on.look, of: ShotKind.Lob, id: on.shot.id }
        case 'refused':
          return { look: ShotLook.Jet, mine: on.mine, at: on.at, heading: on.heading }
        case 'missile':
          return null
        case 'nobody':
          return { look: ShotLook.Still }
      }
    },
    clear() {
      on = null
      handed = false
    }
  }
}
