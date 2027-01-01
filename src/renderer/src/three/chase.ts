// The chase camera: the one thing in the battle that works in three's Y-up
// world rather than the game's Y-down one, so the conversion lives here and
// nowhere else.

import * as THREE from 'three'
import type { Pig } from '../../../lib/game/game'
import { SWIM_SINK } from '../../../lib/game/locomotion'
import { pigMiddle } from '../../../lib/game/pigBox'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { TerrainQuery } from '../../../lib/game/terrain'
import { SHIPPED_PATCHES } from '../../../lib/game/patches'
import type { Patches } from '../../../lib/game/patches'
import { clearHeading } from '../../../lib/game/sightline'
import type { Blocked } from '../../../lib/game/sightline'
import { pressEase, pressLook, pressSpot } from '../../../lib/game/pressCamera'
import { HAND_ROWS, HandRow, elevationOfColumn } from '../../../lib/game/handRow'
import { CHASE_LOOK, HAND_LOOK, NO_LOOK, drawnLook, easeLook, lookRadians, restingLook } from '../../../lib/game/handLook'
import type { Look } from '../../../lib/game/handLook'
import { rowDistance } from '../../../lib/game/rowDistance'
import { JET_AHEAD, JET_PITCH, JET_RANGE, JET_TURN } from '../../../lib/game/jetCamera'
import type { PressCut, Spot } from '../../../lib/game/pressCamera'
import type { TargetPose } from '../../../lib/game/homingAim'
import { barrelCamRest, barrelCamStep } from '../../../lib/game/barrelCam'
import type { BarrelCamPose } from '../../../lib/game/barrelCam'
import { cutAgain, openPassCamera, stepPassCamera } from '../../../lib/game/passCamera'
import type { PassCamera, Visited } from '../../../lib/game/passCamera'
import { joltRide, openRide, rideOn, startOver } from '../../../lib/game/rideCamera'
import type { Ride } from '../../../lib/game/rideCamera'
import { createCameraShake } from '../../../lib/game/cameraShake'
import type { Throw } from '../../../lib/game/cameraShake'
import { exeRand } from '../../../lib/game/random'
import type { Random } from '../../../lib/game/random'
import type { FlightShot } from '../../../lib/game/snapshot'
import { lookAlong } from './lookAlong'

/** After a flight the camera stays put this long before gliding back behind
 * the pig — resuming the chase the instant of landing is a jolt. */
const CHASE_DELAY = 0.5
/**
 * How far back and how high the rig sits — **the exe's own chase row, at
 * last**. Mode 0 of the table at 0x4d9528 is a SEPARATION of **3072** under
 * the **768** elevation ceiling — 22.5° above level (`elevationOf`, declared
 * below with the read) — and the distance spring holds the hypotenuse, so
 * the run and the rise are that row split by its own angle.
 *
 * The remake's own 1050/450 eyework stood here for years — 2.7× closer than
 * the original — under a note that moving it was play's call, the whole feel
 * hanging off it. Play called it (2026-08-28), screenshot in hand: "в
 * оригинале камера чуть больше показывает — толи фов больше, толи дальше от
 * свина." Both, as it turned out: the distance was the bigger part, and the
 * view is 53.13° tall in the original against the remake's 45° of then
 * (`library/projection.md`, three/fieldOfView.ts).
 */
const CHASE_RANGE = 3072
/** `elevationOf(768)`, written out because the helper is declared below. */
const CHASE_PITCH = ((0x400 - 768) / 4096) * 2 * Math.PI
const BACK = CHASE_RANGE * Math.cos(CHASE_PITCH)
const LIFT = CHASE_RANGE * Math.sin(CHASE_PITCH)
/** Where the gaze rests on the pig. The remake's own. */
const GAZE = 300 * MODEL_SCALE
/**
 * How far the camera keeps off the ground — **the exe's own 0x300 = 768**, and
 * the last invented number in this rig to go.
 *
 * It is in the tail every mode's handler ends with (0x4A0B50): inside the map's
 * ±15000 bounds it samples the ground under the camera and raises it to
 * `ground + 0x300` (0x4a0c12) whenever it is lower. **Mode 0x12 is exempt by
 * name** — `cmp [game+0x84],12h; je` at 0x4a0bd4, the first thing the tail does
 * — which is what lets the TR cam sit 400 over a pig rather than 768 over the
 * ground, and is why `RIG` carries a `floor` flag.
 */
const CLEARANCE = 768
/**
 * The drop-in view: the camera stands IN FRONT of a pig on a canopy and looks
 * it in the face, which is what play remembers of the original's opening.
 *
 * It is the chase rig turned around — the same BACK, so the pig sits in the
 * frame exactly as it always does — and only the lift is its own: level with
 * the pig rather than over its shoulder, which is what makes it a face and
 * not a top of a head.
 */
const FACE_LIFT = 150 * MODEL_SCALE

/**
 * The MELEE view: the shoulder rig swung round and pulled in, which is what
 * the original does and the only thing it uses its camera mode 19 for.
 *
 * Both numbers are the exe's. `Pig::Fire` calls `0x49f740(0x13, 0)` on the
 * five hand-to-hand skills and nothing else ever asks for that mode
 * (`weapons/melee.md`); the mode's own handler is 0x4a4940,
 * and with the flag 0 it takes the branch at 0x4a4bb5, which puts the camera
 * at `pigYaw − 0x264` — 612 of 4096, **53.8° round from straight behind**,
 * the ordinary chase being at the pig's own yaw with no offset at all
 * (mode 0, 0x4a0ee0). The distance comes out of the per-mode table at
 * 0x4d9528, six bytes a row: **1700** against the chase's 3072, so it also
 * comes in to a little over half.
 *
 * A ratio rather than the number itself, because the rig's own distances are
 * the remake's (see `want`) — what is faithful is the SWING and the
 * PROPORTION. The mode's second column, 924 against the chase's 768, is not
 * applied: its handler never reads that column.
 *
 * **The SIDE is play's, and it is the opposite of the exe's sign.** Read
 * literally the subtraction sends the camera round to the pig's left; the
 * original swings RIGHT ("камера в другую сторону уезжает — не вправо, а
 * влево"), so the turn is added here. The magnitude is still 612 and still
 * the exe's. Which of the several places between that yaw and these pixels
 * flips it is not found — a yaw sign is exactly the sort of thing the
 * un-mirroring of the map (`parsePmg`, and the marker's own half turn in
 * `spawns.ts`) moves — so this is measured, not derived, like the tile
 * table's turn direction and the weapon's half turn before it.
 */
const MELEE_TURN = (612 / 4096) * 2 * Math.PI
const MELEE_CLOSE = 1700 / 3072

/**
 * The AIM view: the shoulder rig pulled in, and nothing else.
 *
 * The original holds camera mode **0x0E**, its debug name "rifle cam"
 * (0x4d8ea8), for as long as one of two pad bits is down, and it picks that
 * mode for weapons 6..15, 17, 18 and 64 — every gun (0x492dfa). Its row of
 * the table at 0x4d9528 is **2048** against the chase's 3072, so it comes in
 * to two thirds and stays behind the shoulder: no swing, unlike the melee's.
 * `weapons/fire.md`.
 *
 * The row's second column is 1024 here against the chase's 768, which is what
 * a zoom in 1024ths would look like — but nothing in the mode's own handler
 * (0x4a2e30) has been traced reading it, so it is NOT applied. A field of
 * view is the obvious place for it if it ever is.
 */
const RIFLE_CLOSE = 2048 / 3072

/**
 * **A WEAPON IN THE HAND CHANGES THE CAMERA, and the original does it in
 * `0x493BB0`.** Play: "я сказал, когда в руки берёшь оружие — меняется камера",
 * and they were right — this is the exe's, not the remake's.
 *
 * That function runs on every take-in-hand and put-away (its argument is which),
 * and it dispatches on the SKILL through `[0x493DC4 + skill − 1]` into the jump
 * table at 0x493DA0. Four answers, and they are the whole of it:
 *
 * - **the thrown family** — 14, 19..33 (the grenades, the BAZOOKA), 35..50, 56,
 *   60, 61, 63 — takes `0x49F6F0(1)` and then **camera mode 4** (0x493c82);
 * - the five MELEE (1..5) and 51..55 take the same mode 4 with `0x49F6F0(0)`;
 * - **a GUN — 6..13, and 15..18 — changes nothing at all** (0x493c9d jumps
 *   straight past the camera block), which is why a rifle only ever moves the
 *   view when the aim key is held;
 * - 34 and 57..59 take mode 9, remembering the mode they came from in
 *   `[game+0x51C]`.
 *
 * **`0x49F6F0` is where the distance comes from, and it STAMPS the table.** It
 * writes mode 4's own row — 0x4D9540 is `0x4d9528 + 4*6` — with **3500** for a
 * thrown weapon and **1500** for a blade (columns 1: 692 and 800), and sets
 * `[cam+0x94]`, which picks the branch mode 4's handler takes (0x4a2277).
 * Both branches aim the rig at the subject itself: the thrown branch computes
 * 1536 along the camera's yaw and the PC build throws it away (0x4A230C; the
 * target is the subject's own x, y and z, 0x4A2281, 0x4A2311..0x4A2366). So
 * the shipped file's 1500/2000 is whatever the last run left there, exactly as
 * the TR cam's row is.
 *
 * Both words of that row are used below — the 3500 as a length and the 692 as an
 * elevation ceiling (`handRig`).
 */

/**
 * **A CAMERA LENGTH DOES NOT RIDE `MODEL_SCALE`, AND NOTHING HERE IS EYEWORK.**
 * Play, on a fudge factor being offered for the distance: "точно нет? как
 * движок тогда это делает?" — and there was nothing to invent. The halving was
 * the mistake.
 *
 * `MODEL_SCALE` is what a MODEL is drawn at (`afScaleObj`, 0x800 of 0x1000, and
 * `lib/game/scale.ts`), and the exe applies it too. It is not a change of
 * units: the map is authored in units where a tile is 512 and this remake
 * renders those untouched, so **the exe's world and this one are the same
 * world** — its pig is drawn 325 units tall and so is ours. A distance BETWEEN
 * two points of that world is therefore the exe's own number outright, exactly
 * as `WALL_CLIMB`'s 128 and `Pig::Walk`'s 52 a frame are.
 *
 * What halves is a length taken off a MODEL — the bayonet's 460, the body's
 * 0xAA — because those are model-space and the model is drawn at half. The
 * camera is not on the model.
 *
 * So the lob view's old "3500 through `MODEL_SCALE`" was a world length halved, and
 * the fudge factor invented to argue with it is deleted. The exe's own reading
 * lands where play was pointing on its own.
 *
 * That question is CLOSED now (2026-08-28): `BACK`/`LIFT` are the exe row's
 * own 3072-at-22.5° split (see their declaration), `CLEARANCE` is the bare
 * 768, and nothing in this rig rides `MODEL_SCALE` any more. The eyework
 * that stood 2.7× closer is gone on play's own comparison with the original.
 */

/**
 * **COLUMN 1 OF THE MODE TABLE IS HOW HIGH THE CAMERA MAY STAND**, and that is
 * the answer to "выше" — it is the exe's own number, not a taste.
 *
 * The column had been guessed at as "a zoom in 1024ths" since the rifle cam was
 * read. It is not: `0x4A0900` is the camera's elevation spring and the column is
 * its CEILING (weapons/fire/weapon-in-hand-camera.md, the COLUMN 1 paragraph).
 * The spring measures both the current and the wanted elevation from level,
 * which is 1024 of 4096 (0x4a0908, 0x4a090e); it caps the wanted one at the
 * mode's column 1 (0x4a0926, 0x4a092e) and floors it at 256 (0x4a0936); and
 * it steps the current toward that by the caller's scale (0x4a0942).
 *
 * So a SMALLER column is a HIGHER camera, and the shipped rows read straight
 * off: the chase's 768 is 22.5° above level, the melee's and the barrel cam's
 * 924 is 8.8°, the rifle cam and the TR cam are 1024 — dead level — and the MAP
 * VIEW's 50 is **85.6°**, which is what settles the sign and the bias beyond
 * argument.
 *
 * And `0x49F6F0` stamps THIS as well as the distance, which is the half this
 * repo missed the first time through those nine instructions: a thrown weapon
 * gets **3500 and 692**, a blade **1500 and 800**. 692 is **29.2°** against the
 * chase's 22.5° — so a grenade in the hand really is watched from further back
 * AND higher, exactly as play described it, and a blade from closer and lower.
 *
 * The check that the remake's own rig is in the same world: `atan(LIFT / BACK)`
 * is 23.2°, which is the chase's own 22.5° to within a degree. Those two numbers
 * were picked by eye years apart.
 */
const elevationOf = (ceiling: number): number => ((0x400 - ceiling) / 4096) * 2 * Math.PI

/**
 * **Mode 4's arm carries no height, and it does not need one** — the ROW does.
 *
 * Mode 4's arm sets a target and three SPRINGS glide the camera onto it: the
 * distance (`0x4A0960`, which is where 3500 is really used — it takes the
 * current separation, subtracts the row, and steps the difference), the yaw
 * (0x4A0870, an angle spring that wraps by 0xFFF), and the ELEVATION
 * (`0x4A0900`), which is the one that reads the row's second column and is
 * `elevationOf` above. The `+300` this file quoted for a commit is real but
 * belongs to mode 4's OTHER branch (0x4a2246) — the one a SNAPPING camera takes,
 * `[cam+0x60]` non-zero, and `0x49f740(4, 0)` leaves that zero, so a weapon in
 * the hand never reaches it.
 *
 * The common tail then holds the whole thing off the ground (`CLEARANCE`).
 */

/**
 * …and the camera the VIEW KEY holds — the exe's mode **0x12, "TR cam"**
 * (0x4d8e7c). Play: "там есть отдельная кнопка, которая меняет вид пока
 * держишь (у нас G)", and "2 при нажатой кнопки из-за спины".
 *
 * The aim-bit branch dispatches three ways (0x492ddd onwards, in full in
 * `weapons/fire.md`): a GUN takes mode 0x0E, the pillbox's 45 and 46 take mode
 * 0x11 "barrel cam", and **everything else takes 0x12** — which on a pig
 * holding something is the grenade family and the bazooka. Nothing else in the
 * image asks for either: both pushes are in that one function.
 *
 * Its handler (0x4a4620) builds the camera at the subject plus a bearing offset
 * of **200** and **+400 straight up** (`add eax,190h` at 0x4a4740, and +y is up
 * in the exe's world), with a nominal distance of **1700** in its row. Close in
 * and over his back, which is what play calls "из-за спины".
 *
 * It is also the ONE mode the common tail lets under the ground clearance
 * (`CLEARANCE`), which is what makes 400 over the pig mean 400 over the pig.
 *
 * Two things the handler does that the remake does not. The distance is
 * DYNAMIC — when the camera would come within 768 of the ground it writes a
 * reduced figure back into its own table slot (0x4a482e writes `0x6A4 − excess`
 * to 0x4d9594, which is where the shipped 1600 comes from), where the rig here
 * clamps its own height against the terrain instead. And the placement rides a
 * camera PITCH the player may drive, `[cam+0x76]`, which this mode alone clamps
 * to ±700 of 4096 rather than the usual window (0x49f606) — there is no key
 * bound to a camera pitch here.
 */
/**
 * …and what its 200 and its 400 are is the LOOK POINT, not the camera. Read to
 * the last instruction the same day the lob view was, because play asked for
 * this one in the same breath ("и вид из-за спины тоже сразу посмотри").
 *
 * The handler ends `0x4A0B50(cam, &[esp+40h], &[esp+34h])` — the tail's second
 * argument is the camera and its third is the target, exactly as mode 4's arm
 * calls it — and the vector it has been building at `[esp+34h]` is the THIRD.
 * So `subject + 200 along the bearing, +400 up` is where the rig LOOKS, and the
 * camera is then put at the row's **1700** from it by the same distance spring
 * (`0x4A0960`, 0x4a484d).
 *
 * **Its own column 1 is 1024, which is dead LEVEL** (`elevationOf`), and the
 * elevation step at 0x4a48c4 confirms it reads that column and nothing else
 * bar the player's own pitch: `[cam+0x88] + 0x400 − column1 − [cam+0x76]`. So
 * the camera stands at the LOOK POINT's height — 400 over the pig — and 1700
 * behind him, which is what "close in over his back" comes to in numbers.
 *
 * That leaves the pig 1500 ahead of the lens and 400 below it, **14.9° under a
 * level axis** — low in the frame, about where mode 4's own look 0xAC above
 * him (15.1°, lib/game/handLook.ts) puts him in the lob view.
 *
 * Neither number halves — a camera length is of the world (the `MODEL_SCALE`
 * note above) — and the 400 that used to ride `MODEL_SCALE` here was the same
 * mistake the lob view's 3500 once carried.
 */
const THROW_CLOSE = 1700 / BACK
const THROW_RISE = 400
const THROW_AHEAD = 200
/** 1024, and `elevationOf` makes that 0.0°: level with what it looks at. */
const THROW_CEILING = 1024

/*
 * The SCOPE: the view down the weapon, and it is BOLTED TO THE HAND. Its
 * mount and its eye are the engine's now (lib/game/scopeEye.ts,
 * `SCOPE_MOUNT`), since the zoom's ray starts there too.
 *
 * The mode's own handler was read properly the second time round and it
 * settles the argument the table could not. 0x4a2e30 does not build a
 * position from the mode table's 2048 at all — it takes a fixed point in
 * BONE 5's space and turns it into a world point with the very call the
 * muzzle and the bayonet use (weapons/fire/rifle-cam.md): **(44, 32, 0)** from
 * bone 5, the HAND (0x4a2ec0), for every gun. `[cam+0x60]` is 0 for this mode
 * (`0x49f740(0x0E, 0)`), which takes the short branch at 0x4a303a: the camera is
 * where the hand is this frame, its height alone lagging.
 *
 * So the aim view IS first person, play was right, and the mode table's
 * distance column is simply not what this handler reads.
 *
 * The breath hardly moves it: of clip 27 (IDLE, 36 frames) the exe's aiming body
 * takes only where the root is, which rises and falls by 1.5 and goes no other way
 * (weapons/fire/rifle-cam.md § The breath; what ours still does besides is in
 * docs/facts/weapons/scope-zoom.md). Our angle moves for the keys and the
 * stick alone (lib/game/sights.ts, lib/game/scopeStick.ts); the exe's also sways
 * by itself (weapons/fire/sights-sway.md, 0x495470), which is #1862.
 */

/**
 * **WHICH WEAPONS HAND THE CAMERA THEIR PROJECTILE — and "a grenade is not a
 * gun" is play's, ahead of the read.** "Ты разобрал камеру для снайперки итд.
 * а для гранат и базук она другая)". It is, and so is a rifle's.
 *
 * Every weapon fires through one jump table — `eax = skill − 6`, `ja` past
 * 0x37, `jmp [eax*4 + 0x47CF8C]` (0x47a233) — and each arm decides for itself
 * whether the camera is told anything at all. Following every arm through its
 * branches and shared tails (the guns' is 0x47ad71, the thrown family's
 * 0x47b853), there are four answers and no more:
 *
 * | | asks for | row (dist, col 1, col 2) |
 * | - | - | - |
 * | **6 PISTOL, 7 RIFLE, 11 SNIPER RIFLE, 12, 13, 15, 17, 18** | **mode 1** | 3072, level, no swing — and its handler only AIMS (`watch`) |
 * | **19..27 GRENADES, 28 MORTAR, 29 BAZOOKA, 30..33, 39..44, 47..49** | **mode 0x0B** | **round the point it looks at, 824** (`pursue`, lib/game/rideCamera.ts) |
 * | 16 GUIDED MISSILE | mode 4 | the weapon-in-hand chase, on the missile |
 * | 34, 50 JETPACK | mode 0x0A | 5000 at 45° above and 45° round — `jet` on the jetpack's pig, `rideJet` on the homing missile (lib/game/jetCamera.ts) |
 * | 51 SUICIDE | mode 2 | holds where the press view left it and follows the thrown pig (lib/game/blastView.ts) |
 * | 56 SHOCKWAVE | mode 2 | the same, with the pig that used it to come back to (lib/game/blastCamera.ts) |
 * | 8, 9 MACHINE GUN, 10 HEAVY M-GUN, 14, 35..38, 45, 46, 52..55, 60, 61 | nothing | — |
 *
 * **NOBODY IS EVER IN MODE 0x0B — `0x49F740` REWRITES IT TO 0x0D ON ENTRY.**
 * Four instructions at the top of the setter, before anything else happens
 * (weapons/fire/shot-camera-modes.md § NOBODY IS EVER IN MODE 0x0B): it
 * compares the asked mode with 0x0B (0x49f774), lets anything else carry on
 * (0x49f79b), and otherwise puts 0x0D in its place (0x49f79d, 0x49f7a5) — ask
 * for 0x0B, GET 0x0D.
 *
 * Which is why 0x0B's own handler is `0x4199C0` — one `ret`, shared with modes
 * 5, 8 and 0x0C, four empty functions folded onto one address in a region
 * (0x419xxx) nowhere near the camera code (0x4a0xxx..0x4a4xxx). It is
 * unreachable, not a behaviour. (This file called it "the camera freezes" for
 * one commit. Play: "граната — бред! камера следует за ней!" — and they were
 * right twice, because the second report named the shape as well: "камера там
 * ещё будто едет по кругу вокруг".)
 *
 * Three things line up behind the rewrite and each was a loose end before it:
 * modes 0x0B, 0x0C and 0x0D share the setup arm at 0x49f912; that arm is the
 * only writer of `[cam+0x7A]`, which **0x0D's handler alone reads**; and the
 * setter's tail zeroes `[cam+0x78]` for every mode **except 0x0D** (0x49fda0)
 * — the one field that same arm computes.
 *
 * Which shot it is, and what the camera does once it is over, is the engine's
 * (lib/game/shotCamera.ts).
 */

/**
 * **WHAT BECOMES OF A SHAKE IS THE VIEW'S** (lib/game/cameraShake.ts has the throws;
 * `weapons/fire/shake-by-view.md` the views, handler by handler). The exe throws the
 * camera itself, once a step, and the view's handler goes on from there:
 *
 * - the views that glide come back from where it put them: `follow` but for the
 *   scope, `press`, `charge`, `ride`, `pursue`, `barrel`, and `visit` as it backs off
 *   from a dying pig. The jetpack's view and the crate's only as long as they are
 *   asked for without a cut: neither handler ends one, so after it they are back at
 *   once (`weapons/fire/shake-by-view.md`);
 * - the ones that stand still are left there: `watch`, `seat`, `rest`, `stand`, and
 *   `blast` until the pig followed is far enough off to be glided after;
 * - the ones whose place is written anew are back at once: `visit` on a living pig,
 *   `follow` on the pig an airship let go (`jetCut`), and the `scope` over the ground. The scope's height comes back a third a step
 *   (0x4A3072), and `target` is between the two (`LEVEL_BACK`).
 */
/** The targeting view comes back over the ground by this much of the way a step, and
 * keeps the height it was thrown to (0x4A2D79..0x4A2E1A)… */
const LEVEL_BACK = 0.333
/** …and so does the scope in height (the double at 0x4BD6C8, 0x4A3072). */
const SCOPE_BACK = 0.333
/** The share of its gap a step that mode 0x0A's look point comes on by behind a pig,
 * its place taken whole or not (the float at 0x4BD688, 0x4A0ABD..0x4A0B44). */
const TRAIL_BACK = 0.333

/** Where a pig is being drawn, and which way it faces. Not the pig itself: the
 * rig frames what is on SCREEN (three/tween.ts). */
export interface Stance {
  x: number
  y: number
  z: number
  heading: number
  /** Whether the pig is IN the water — the ENGINE's answer, not the tile's
   * (lib/game/locomotion.ts). A pig on a bridge is over water and not in it. */
  swimming: boolean
  /** Whether the ACTING pig, which need not be this subject, is in a building or a
   * vehicle or on its way in or out (`BattleSnapshot.carried`): the view then stands
   * twice as far off (lib/game/rowDistance.ts). */
  carried?: boolean
  /** Which way the barrel of the vehicle the pig is in points
   * (`BattleSnapshot.barrel`): mode 4 looks along it and not along the pig
   * (0x4A23FA..0x4A2451). None, or null, and it looks along the subject. */
  barrel?: number | null
}

/** Which way the rig is pointing at the pig from. */
export type View =
  /** Over the shoulder, the exe's chase row: a pig the turn is not given to
   * (the acting pig is watched in mode 4, `blade` or `lob`). */
  | 'chase'
  /** Mode 4 on its BLADE row, 1500 out under 19.7°, aimed at the pig itself
   * and looking 0xAC above him: what every turn opens on, and what empty
   * hands, a blade and a gun are watched from (`HAND_VIEW`). */
  | 'blade'
  /** In front, face on: what a pig under a canopy is watched from. */
  | 'face'
  /** Round to the side and close in: a hand-to-hand swing. */
  | 'melee'
  /** Straight behind and closer: sighting a gun. */
  | 'rifle'
  /** Back and raised, looking a little above him: something THROWN is in his
   * hands — the exe's mode 4 on its thrown row. */
  | 'lob'
  /** Close in over his back: the view key, held, with a thrown weapon out —
   * the exe's TR cam. */
  | 'throw'
  /** Down the barrel: first person, looking where the weapon points. */
  | 'scope'
  /** Pulled right back over the field — the exe's mode 7, which the PAUSE and
   * skill 63 MAP VIEW both enter (lib/game/mapView.ts). */
  | 'map'
  /** Far back, high and round to one side, looking ahead of him: a pig on a
   * JETPACK — the exe's mode 0x0A (lib/game/jetCamera.ts). */
  | 'jet'
  /** …and the same mode 0x0A asked for with a cut, on the pig 57's airship let go
   * (0x49B1C5). Its handler never ends a cut, so the camera takes its place whole at
   * every step, for as long as the view lasts (0x4A0C1F..0x4A0C4F, 0x4A4611;
   * `frontend/pause-snap-modes.md` § Mode 0x0A). */
  | 'jetCut'
  /** …and the same mode 0x0A on 34 HOMING MISSILE: the fire arm hands the
   * camera the missile (0x49EC20 at 0x47AFE6), whose own yaw it turns by and
   * whose own position it looks ahead of (lib/game/jetCamera.ts). */
  | 'rideJet'
  /** Mode 4's BLADE row on a ridden guided missile: 1500 out under 19.7°,
   * aimed at the missile itself (lib/game/handRow.ts). */
  | 'rideBlade'
  /** …and its THROWN row: 3500 out under 29.2°, aimed at the missile itself
   * too — the PC build has no look-ahead. */
  | 'rideThrown'

/**
 * One of mode 4's rows as this rig stands it (lib/game/handRow.ts) — the exe's
 * 3500 and 1500 OUTRIGHT, not a ratio against the chase, and not halved: a
 * camera length is of the world.
 *
 * **The row's distance is the SEPARATION rather than the horizontal run.** The
 * distance spring (`0x4A0960`) differences `0x44E850` — the length of camera
 * minus target — against the row and steps what is left along the bearing, so
 * 3500 is the whole hypotenuse and the row's ceiling splits it: `3500·cos 29.2°`
 * along the ground and `3500·sin 29.2°` up. This rig places by the horizontal
 * run and hangs the height off it (`want`), so the conversion is here.
 *
 * It aims at the subject's own position — no `GAZE`, no look-ahead (0x4A2281,
 * 0x4A230C, 0x4A2311..0x4A2366) — and looks mode 4's 0xAC above it
 * (lib/game/handLook.ts).
 */
const handRig = (
  row: HandRow
): { close: number; lift: null; pitch: number; gaze: number; look: number; floor: boolean } => {
  const pitch = elevationOfColumn(HAND_ROWS[row].column)
  return {
    close: (HAND_ROWS[row].distance * Math.cos(pitch)) / BACK,
    lift: null,
    pitch,
    gaze: 0,
    look: HAND_LOOK,
    floor: true
  }
}

/**
 * **THE ACTING PIG IS WATCHED IN MODE 4, on whichever row was stamped last.**
 * Every turn opens on the blade row (`Game::NextTurn` stamps it, 0x48FB2E, and
 * calls `SetMode(4, 1)`, 0x48FB51), and no call of `SetMode` leaves mode 0
 * standing while the pig can be moved, in a player's turn or a computer's
 * (`weapons/fire/empty-hand-camera.md`). So empty hands are the blade row, a
 * blade taken or a skill put away stamps it again (0x493D2A,
 * `weapons/fire/weapon-in-hand-stamp.md`), a thrown weapon stamps the thrown
 * row, and a gun stamps nothing and leaves the view on the row it found. The
 * battle keeps the row (lib/game/handRow.ts); this is the view each row is.
 */
export const HAND_VIEW: Record<HandRow, View> = {
  [HandRow.Blade]: 'blade',
  [HandRow.Thrown]: 'lob'
}

/** The two of them: mode 4 on the pig itself. */
const HAND_ROW_VIEWS: ReadonlySet<View> = new Set(Object.values(HAND_VIEW))

/**
 * Where each view stands on the one rig: how much of the chase's distance it
 * keeps, how high it sits over the point it is looking at, and where that point
 * is — `ahead` PAST the pig and `raise` ABOVE him. A negative distance is IN
 * FRONT, which is the whole of what makes the drop-in a face. `turn` swings
 * the camera round the look point off straight behind; the look point itself
 * stays along the pig's own heading.
 *
 * The two exe views built from a decoded ROW carry a `pitch` instead of a
 * `lift`, because that is what their own tables carry: the height then follows
 * the distance rather than being a second number that can drift from it.
 *
 * `look` is how far above that point the view's axis rests, 4096ths — the
 * mode's `[cam+0x7C]`, which the rig eases toward (lib/game/handLook.ts).
 *
 * `scope` is in here for completeness and is never read: that view is first
 * person and leaves `want` before any of this (it is bolted to the hand).
 */
interface Rig {
  close: number
  lift: number | null
  pitch?: number
  ahead?: number
  raise?: number
  turn?: number
  /** How far above the subject's point the gaze rests; `GAZE` when absent,
   * which is the remake's own for a pig. */
  gaze?: number
  look: number
  floor: boolean
}

/** Mode 0x0A on a pig, all four of its row's and its handler's numbers: 5000 from the
 * look point at 45° above level, 45° round, and the look point 1024 ahead of the pig
 * (lib/game/jetCamera.ts). The common tail still holds it off the ground. */
const JET_RIG: Rig = {
  close: (JET_RANGE * Math.cos(JET_PITCH)) / BACK,
  lift: null,
  pitch: JET_PITCH,
  ahead: JET_AHEAD,
  turn: JET_TURN,
  look: NO_LOOK,
  floor: true
}

const RIG: Record<View, Rig> = {
  chase: { close: 1, lift: LIFT, look: NO_LOOK, floor: true },
  face: { close: -1, lift: FACE_LIFT, look: NO_LOOK, floor: true },
  melee: { close: MELEE_CLOSE, lift: LIFT, turn: MELEE_TURN, look: NO_LOOK, floor: true },
  rifle: { close: RIFLE_CLOSE, lift: LIFT, look: NO_LOOK, floor: true },
  // Mode 4 on its BLADE row: 1500 out at up to 19.7° above level, aimed at the
  // pig itself and looking 0xAC above him — the turn's opening view.
  blade: handRig(HandRow.Blade),
  // Mode 4 on its THROWN row: 3500 out at up to 29.2° above level, aimed at
  // the pig itself and looking 0xAC above him. The `[play]` look 768 past
  // him is gone: the PC exe computes the thrown branch's 1536 and discards it
  // (0x4A230C), and the exe wins (docs/fleet/project.md § Sources).
  lob: handRig(HandRow.Thrown),
  // …and the TR cam looks 200 past the pig and 400 OVER him from dead level,
  // 1700 back. It is also the one view the exe lets under the ground floor,
  // which is what makes that 400 over the pig mean 400 over the pig.
  throw: {
    close: THROW_CLOSE,
    lift: null,
    pitch: elevationOf(THROW_CEILING),
    ahead: THROW_AHEAD,
    raise: THROW_RISE,
    look: NO_LOOK,
    floor: false
  },
  scope: { close: 0, lift: 0, look: NO_LOOK, floor: true },
  // The MAP VIEW is here for completeness and is never read, the way `scope`
  // is: mode 7 does not sit on this rig at all. It flies its own figure-eight
  // about the world origin at a fixed height and only LOOKS at a pig
  // (lib/game/mapView.ts, three/battle.ts).
  map: { close: 0, lift: 0, look: NO_LOOK, floor: false },
  jet: JET_RIG,
  jetCut: JET_RIG,
  // …and mode 0x0A on the HOMING MISSILE: the same row and handler, the look
  // point 1024 ahead of the missile's own position with nothing added above
  // it (0x4A44B6..0x4A4514) — the pig's `GAZE` is the remake's own, and a
  // missile has no body to frame.
  rideJet: { ...JET_RIG, gaze: 0 },
  // Mode 4 on the GUIDED MISSILE, whichever row the turn left (0x47ABF3,
  // lib/game/handRow.ts): the same rig as the pig's own `lob`, on the missile.
  rideBlade: handRig(HandRow.Blade),
  rideThrown: handRig(HandRow.Thrown)
}

export interface Chase {
  /**
   * Point at a pig standing at `nodeY` (game space, the model's origin).
   * `delta` null snaps rather than glides — a new acting pig, not a frame.
   * `rise` is anything hanging ABOVE the pig that has to stay in shot.
   *
   * `at` is where the pig is being DRAWN — between the engine's last two steps
   * (three/tween.ts) — and not where the rules have it. The rig eases where it
   * stands but points straight at what it is given, so a subject read off the
   * engine's own quanta puts the whole stutter into the aim.
   */
  follow(
    at: Stance,
    nodeY: number,
    rise: number,
    delta: number | null,
    view: View,
    /** Where the weapon points, radians, positive UP. Only the scope reads
     * it (lib/game/aim.ts). */
    aim?: number,
    /** How far the sights stand off the pig's own facing, radians. Only the
     * scope reads it, and only the sights move — the model stands where it
     * stands. */
    yaw?: number,
    /** Where the scope's eye is: the engine's rifle camera, the HAND bone's
     * `SCOPE_MOUNT` with its height lagging (lib/game/scopeEye.ts). Game
     * space, Y-down. Ignored by every other view. */
    eye?: { x: number; y: number; z: number } | null
  ): void
  /**
   * **WATCH a bullet — the camera does NOT go with it**, and only the weapons
   * in `TRACKS_ITS_SHOT` ask for even this much.
   *
   * The moment a shot leaves, the exe hands the camera the PROJECTILE as its
   * subject (`0x49ec20`, from the shot's own tail at 0x47ad99) and puts it in
   * **mode 1** (`0x49f740(1, 0)`). Mode 1's handler is `0x4a11e0` and it is
   * thirty instructions long — every one of them read
   * (weapons/fire/shot-camera-modes.md § MODE 1 DOES NOT MOVE THE CAMERA). It
   * takes the camera's own position (0x4a11e9) and the subject's (0x4a1254),
   * turns the line between them into a yaw and a pitch (0x4a12f6), and aims
   * the camera along it (0x4a1310).
   *
   * **No position is written, no spring is stepped and the common tail
   * (`0x4A0B50`) is never called** — so the row of the table this file used to
   * quote for it, 3072/1024, is not read either, and neither is the ground
   * floor. The camera stands exactly where the last mode left it and TURNS to
   * keep the projectile in frame, like a man watching a ball. Entering the mode
   * moves nothing either: mode 1 takes the default setup arm at `0x49fcfe`
   * (byte map 0x49FE84, table 0x49FE58), which only copies the subject's
   * position into the smoothing memory at `[cam+0x64]`.
   *
   * Play saw it as a drift: "камера не чисто за снарядом, а в бок будто
   * перемещается". A camera flown along behind the flight has to swing round to
   * stay behind a thing whose heading changes every bounce — this one has
   * nothing to swing.
   *
   * It also settles an old loose end: `lib/game/sightline.ts` exists because
   * watching a grenade through a wall is no use, and the exe was searched for
   * something like it and found to have nothing. Of course it has nothing —
   * with the camera standing still there is no ride to dodge with.
   */
  watch(
    at: { x: number; y: number; z: number },
    /** The frame, for the shake — absent, none of it goes by. */
    delta?: number | null
  ): void
  /**
   * **STAND AT A SEAT AND WATCH** — mode 1 where the mode's setter wrote the
   * position itself: a strike airship's sender puts the camera at `eye` once
   * (0x470620..0x47064E) and mode 1 never moves it (0x4A11E0..0x4A1318), so
   * every frame it stands there and turns to look straight at `look`. Both
   * game space; lib/game/strikeCamera.ts says where and at what.
   */
  seat(
    eye: { x: number; y: number; z: number },
    look: { x: number; y: number; z: number },
    delta: number | null
  ): void
  /**
   * A BLAST went off at `at` (game space): shake the camera. The exe's own
   * reaction to an explosion and the only one it has (lib/game/cameraShake.ts).
   */
  shake(at: { x: number; y: number; z: number }): void
  /**
   * How far the shake has thrown the camera since this was last asked, height up,
   * while it stands where the ENGINE keeps it (`blast`, `seat`): the engine's place
   * is moved by it (lib/game/battle.ts, `jolt`), and the next picture finds it there.
   */
  jolted(): Throw
  /**
   * **PURSUE a thrown thing: line up behind the way the throwing pig faces, then
   * ride round.** The exe's mode 0x0D, which is what asking for 0x0B gets you.
   * Where it goes and what it looks at are lib/game/rideCamera.ts; this only
   * carries them into the scene's axes and frames.
   *
   * `pig` is the ACTING pig, its feet and its facing: how far it is from the shot
   * is what widens the circle. `shot` is which shot this is: another one, the
   * piece a shell burst into, starts the ride over (0x432BCB, 0x432BDA). No
   * line-of-sight swing here, unlike `ride`.
   */
  pursue(
    at: { x: number; y: number; z: number },
    pig: Omit<Stance, 'swimming'>,
    shot: FlightShot['id'],
    delta: number | null
  ): void
  /**
   * Ride a CRATE down — the exe's mode 0, which is the ordinary chase rig with
   * something other than a pig in the middle of it (0x4661c2).
   *
   * `heading` is where the subject is going, so the camera sits behind it and
   * watches it fall away rather than side-on. Unlike `watch`, this one really
   * does move: mode 0's arm is the full rig, springs and tail included, and
   * the tail aims it mode 0's 0x46 above the crate (`CHASE_LOOK`). When the
   * crate is still the turn hands the camera back to mode 4 on the acting pig
   * (`weapons/fire/empty-hand-camera.md`, 0x494614..0x494622,
   * 0x49474F..0x49475E), whose look eases up from 0x46. `carried` as in `Stance`.
   */
  ride(at: { x: number; y: number; z: number }, heading: number, carried: boolean, delta: number | null): void
  /**
   * **THE PRESS VIEW**, camera mode 0x10: fire pressed with a mine, a charge
   * or a hero or scout skill, and the camera slides round to a low
   * three-quarter view of the pig acting it out. Where it goes and how it
   * glides are lib/game/pressCamera.ts; this only carries them into the
   * scene's axes and frames. The old view's look above the pig fades out
   * through the common tail's ease (lib/game/handLook.ts) and rests 3 above.
   *
   * `feet` is where the pig's feet are in game space; the view looks at the
   * middle of its box above them, the exe's body position
   * (lib/game/pressCamera.ts, `pressLook`). `heading` is the pig's, and
   * `carried` as in `Stance`.
   */
  press(feet: { x: number; y: number; z: number }, heading: number, carried: boolean, delta: number | null): void
  /**
   * **THE PRESS VIEW AFTER A PAUSE**: standing where the pause's end cut it to,
   * aimed where it was aimed then, with no look above the pig, or the charge
   * (lib/game/pressCamera.ts, `pressCut`). Nothing here follows either.
   */
  stand(cut: PressCut, delta: number | null): void
  /**
   * **THE CHARGE THE CLOCK RAN OUT OVER**: the press view on a TNT still lying
   * (lib/game/chargeCamera.ts). `middle` is the middle of its box, game space,
   * and `heading` the way the view takes it to face; `carried` is still the
   * acting pig's (0x4A0991). The look the view fades out is 0x46 and not mode
   * 4's own: a shot made mode 4's subject lowers it to that first (0x49ECC3).
   */
  charge(middle: { x: number; y: number; z: number }, heading: number, carried: boolean, delta: number | null): void
  /** Where the camera stands and looks, in the frame `target` takes: what the
   * battle's follow camera goes on from (lib/game/blastCamera.ts, `setLens`).
   * What the shake has thrown it by is in it, but for a throw still being drawn. */
  lens(): TargetPose
  /**
   * **THE TARGETING VIEW**, camera mode 9: 34 HOMING MISSILE in hand, and the
   * camera up over the field. Where it stands and looks is the engine's own,
   * stepped a frame at a time with the exe's arithmetic (lib/game/targetView.ts,
   * lib/game/homingAim.ts); this only carries it into the scene's axes. No
   * spring of this rig's, and no ground floor: mode 9 never calls the common
   * tail (`weapons/fire/targeting-camera.md`). What a blast throws it by stays this
   * side: the point it aims 34 at is the battle's, the same on every screen.
   */
  target(pose: TargetPose, delta: number | null): void
  /**
   * **THE BLAST VIEW, camera mode 2**, which the engine steps in the same frame
   * (lib/game/blastView.ts, lib/game/blastCamera.ts): its own ground floor is in the
   * handler, not here. The handler goes on from wherever the shake has thrown the
   * camera (0x4A1330), so the engine is told (`jolted`).
   */
  blast(pose: TargetPose, delta: number | null): void
  /**
   * **THE BARREL CAM**, camera mode 0x11: the aim view held with a pillbox's
   * 45 or 46. The camera goes out to just past the muzzle and looks the way
   * the barrel points, gliding a third of the way a frame and turning a sixth
   * (lib/game/barrelCam.ts carries every number and where it was read); this
   * only steps it from where the camera stands and carries it into the
   * scene's axes.
   *
   * `hinge` is where the barrel is hung, game space (Y-down;
   * lib/game/barrel.ts `barrelHinge`), `heading` the pig's — seated at the
   * building's facing — and `aim` the aim's 4096ths, positive up.
   */
  barrel(hinge: { x: number; y: number; z: number }, heading: number, aim: number, delta: number | null): void
  /**
   * **MODE 3 WITH NOBODY TO LOOK AT**: its handler leaves at once (0x4A19EE), so
   * the camera stays where the view before put it, turned the way it was, a
   * pause's flight over it or not.
   */
  rest(delta: number | null): void
  /**
   * **THE PIG MODE 3 LOOKS AT**: the cut in front of a living pig — hurt at the
   * turn's end, reacting to the sergeant, or come to by the ending's tour — or a
   * dying one, and the slow backing off from a dying one. Every number
   * is lib/game/passCamera.ts's; this steps it a whole exe frame at a time,
   * carries it into the scene's axes and draws between the last two steps. A
   * pig other than the last picture's is a new `SetMode`, and cut to; so is the
   * same one after a pause, from as far out as the camera had got. Answers
   * what the camera is doing: on a cut, backing off, or standing over a corpse a
   * round's knock has got up.
   */
  visit(subject: Visited, delta: number | null): 'cut' | 'backOff' | 'rest'
  /**
   * The chase's own wait, once a frame: parked through involuntary flight and
   * a beat beyond it, cleared the instant the player drives.
   *
   * The camera follows what the PLAYER does and stands off what happens TO
   * the pig. Chasing a thrown pig spun the view and drove it into the wall
   * the pig had just come off; a walk-off hop or a jump is the player
   * driving, not flying.
   */
  hold(flung: boolean, driving: boolean, delta: number): void
  /** Start again on a new pig: nothing carries over. */
  reset(): void
}

/** What a view keeps from one picture to the next, and the others let go of. */
enum Kept {
  Ride = 'ride',
  Barrel = 'barrel',
  Visit = 'visit',
  Rest = 'rest',
  Trail = 'trail',
  /** How far the shake has thrown it off a place it is given each picture. */
  Given = 'given',
  /** …and off one that the engine moves with it. */
  Engine = 'engine'
}

/** A view whose place is given it each picture, and moves by itself. */
enum Moving {
  Target = 'target',
  Scope = 'scope'
}
/** …and the place of a cut the press view stands at, which is that one place. */
type Given = Moving | PressCut['eye']
const sameGiven = (a: Given, b: Given): boolean =>
  typeof a === 'string' || typeof b === 'string' ? a === b : a.x === b.x && a.y === b.y && a.z === b.z

/** How much of its place a view's handler writes anew each step. */
enum Anew {
  None = 'none',
  Ground = 'ground',
  All = 'all'
}

export function createChase(
  camera: THREE.PerspectiveCamera,
  query: TerrainQuery,
  /**
   * What the view cannot pass, in game space. Optional, and only `ride` uses
   * it — the ordinary chase does not dodge, because a pig you are driving is
   * where you already know it is. Asked only with the patch `clearHeading` on.
   */
  blocked: Blocked | null = null,
  patches: Pick<Patches, 'clearHeading'> = SHIPPED_PATCHES,
  /** What the shake rolls off: this screen's own, never the battle's
   * (lib/game/cameraShake.ts). */
  random: Random = Math.random
): Chase {
  /** Smoothed camera position (world space). */
  const at = new THREE.Vector3()
  let snapped = false
  let wait = 0
  /** The ride round a shot while it has the camera, and which shot that is
   * (lib/game/rideCamera.ts); null under every other view. */
  let riding: { ride: Ride; shot: FlightShot['id'] } | null = null
  /** The point the last view that looks at one looked at, height up: the exe's
   * `[cam+0x64]`, which every view with a look point keeps and the ride begins
   * from. The scope and the barrel cam have none and leave it. */
  let lookedAt: Spot = { x: 0, y: 0, z: 0 }
  const shake = createCameraShake(exeRand(random))
  /** How far the shake has thrown the camera off the place a view is GIVEN, height up:
   * the targeting view's, the scope's, the press view's after a pause's cut. `from` is
   * which of them. */
  let thrown: { from: Given; off: Spot } | null = null
  /** …and off the engine's own, not yet told to it (`jolted`). */
  let untold: Throw = { x: 0, y: 0, z: 0 }
  /** Where the barrel cam has the camera and its look, while it has it
   * (lib/game/barrelCam.ts); null under every other view, so the next barrel
   * cam starts from wherever the camera then stands. */
  let barrelled: BarrelCamPose | null = null
  /** Mode 3's camera on the pig the turn's end looks at, while it has it
   * (lib/game/passCamera.ts): after the last whole exe step and the one before,
   * and how far into the next the picture is. Null under every other view. */
  let visiting: {
    pig: Visited['pig']
    returns: Visited['returns']
    before: PassCamera
    now: PassCamera
    clock: number
  } | null = null
  /** Which way the camera was turned when mode 3 was left with nobody to look
   * at (`rest`). Null under every other view, but not under the pause's flight,
   * which moves the screen's camera and not this rig. */
  let resting: THREE.Quaternion | null = null
  /** Where the look point is that the camera is bolted to in `jetCut`, game space: it
   * comes on after the pig. Null under every other view. */
  let trail: { x: number; y: number; z: number } | null = null
  /** The follow views' and the press view's look above the subject, the exe's
   * `[cam+0x6C]` in 4096ths (lib/game/handLook.ts). The other views build no
   * look of their own and leave it at none. */
  let above: Look = restingLook(NO_LOOK)

  /** The view now up, and what only another one keeps is let go of. */
  const take = (view: Kept | null): void => {
    if (view !== Kept.Ride) riding = null
    if (view !== Kept.Barrel) barrelled = null
    if (view !== Kept.Visit) visiting = null
    if (view !== Kept.Rest) resting = null
    if (view !== Kept.Trail) trail = null
    if (view !== Kept.Given) thrown = null
    if (view !== Kept.Engine) untold = { x: 0, y: 0, z: 0 }
  }
  /** The shake's share of this picture: what it has thrown the camera by since the
   * last one, height up, for the view to take into its place. */
  const pass = (delta: number | null): Spot => {
    if (delta !== null && snapped) return shake.pass(delta / FRAME_SECONDS)
    shake.cut()
    return { x: 0, y: 0, z: 0 }
  }
  const moved = (spot: Spot, by: Spot): Spot => ({ x: spot.x + by.x, y: spot.y + by.y, z: spot.z + by.z })
  /** A view that keeps its own place goes on from where it was thrown. */
  const passHere = (delta: number | null): void => {
    at.add(sceneOf(pass(delta)))
  }
  /** How far this picture is off the place `from` was given: what it was thrown by,
   * less what `back` of it a step has come back. */
  const passGiven = (from: Given, delta: number | null, back: (off: Spot, left: (share: number) => number) => Spot): Spot => {
    const held = thrown !== null && sameGiven(thrown.from, from) ? thrown.off : { x: 0, y: 0, z: 0 }
    const frames = (delta ?? 0) / FRAME_SECONDS
    const off = back(moved(held, pass(delta)), (share) => (1 - share) ** frames)
    thrown = { from, off }
    return off
  }
  /** Draw it from `at`: turned first and thrown after, as the exe does
   * (0x49FEAA, 0x49FFFA). `turnIt` turns the camera from where it is put for it.
   * `anew` is a view whose place over the ground, or all of it, is written anew. */
  const draw = (turnIt: () => void, anew: Anew = Anew.None): void => {
    const growing = sceneOf(shake.growing())
    const leaving = sceneOf(shake.leaving())
    camera.position.copy(at)
    if (anew === Anew.None) camera.position.sub(leaving)
    turnIt()
    camera.position.copy(at).add(growing)
    if (anew === Anew.None) return
    camera.position.x += leaving.x
    camera.position.z += leaving.z
    if (anew === Anew.All) camera.position.y += leaving.y
  }
  /** Look along the exe's yaw and pitch from where the camera stands. */
  const aimAlong = (yawUnits: number, pitchUnits: number): void =>
    lookAlong(camera, camera.position, yawUnits, pitchUnits)

  /** A point of the scene's in the game's ground plane, height up, and back. */
  const spotOf = (p: THREE.Vector3): Spot => ({ x: p.x, y: p.y, z: -p.z })
  const sceneOf = (p: Spot): THREE.Vector3 => new THREE.Vector3(p.x, p.y, -p.z)

  /** One frame of the look above the subject toward the mode's own `wanted`
   * (lib/game/handLook.ts); `snap` puts it there outright. */
  const lookToward = (wanted: number, delta: number | null, snap: boolean): void => {
    above = snap ? restingLook(wanted) : easeLook(above, wanted, (delta ?? 0) / FRAME_SECONDS)
  }

  /** Aimed at the subject with the look added to the pitch, in the vertical
   * plane through both (0x4A0E14..0x4A0E35): the common tail, which modes 0
   * and 4 both end in (`scanner/plates-up.md`), from where the camera is put. */
  const aimWithLook = (target: THREE.Vector3): void => {
    const from = camera.position
    const flat = Math.hypot(target.x - from.x, target.z - from.z)
    const lean = lookRadians(drawnLook(above))
    if (lean === 0 || flat === 0) camera.lookAt(target)
    else
      camera.lookAt(
        new THREE.Vector3(target.x, from.y + flat * Math.tan(Math.atan2(target.y - from.y, flat) + lean), target.z)
      )
  }

  /** The press view on `look`, height up (lib/game/pressCamera.ts): the pig
   * acting a skill out, or the charge the clock ran out over. */
  const pressOn = (look: Spot, heading: number, carried: boolean, delta: number | null): void => {
    take(null)
    passHere(delta)
    lookedAt = { ...look }
    const ground = (x: number, z: number): number => -query.surface(x, z)
    const next = (from: Spot, frames: number): Spot =>
      pressEase(from, pressSpot(from, look, heading, ground, carried), frames)
    let eye: Spot = { x: at.x, y: at.y, z: -at.z }
    const snap = delta === null || !snapped
    // The look above the subject: the press view's own is none (0x49F794), so
    // the old mode's fades out through the common tail — a third a frame,
    // truncated, resting 3 above it (0x4A0DC7..0x4A0DF1). A snap has no old
    // view to fade from.
    lookToward(NO_LOOK, delta, snap)
    if (snap) {
      // Nowhere to glide from — a new pig, a warp: put it where the glide
      // would come to rest.
      eye = { x: look.x, y: look.y, z: look.z - 1 }
      for (let frame = 0; frame < 200; frame++) {
        const moved = next(eye, 1)
        if (moved.x === eye.x && moved.y === eye.y && moved.z === eye.z) break
        eye = moved
      }
    } else {
      eye = next(eye, delta / FRAME_SECONDS)
    }
    at.set(eye.x, eye.y, -eye.z)
    snapped = true
    // Aimed at it, with what is left of the old view's look above it.
    draw(() => aimWithLook(new THREE.Vector3(look.x, look.y, -look.z)))
  }

  /**
   * The height the camera frames a pig at: its node, less the sink when it
   * is afloat.
   *
   * A swimming pig hangs SWIM_SINK below the water, and the moment the
   * per-texel test concedes that a paddling pig IS swimming, it drops that
   * whole distance in ONE frame — 280 units, on a shore whose seabed sits
   * exactly at the water level, so nothing about the ground eases it. The
   * camera followed the drop and lurched. Taking the same sink back off the
   * height it frames cancels it exactly: the swap happens on the frame the
   * pig sinks, so the two moves annihilate and the view never moves at all.
   *
   * It asks the ENGINE whether the pig is swimming rather than asking the
   * water where the pig is standing. Those differ over a BRIDGE, and the
   * difference is a 280-unit lurch the moment the deck crosses the water line
   * — which is what it used to do on CAMP's first bridge.
   */
  const framedY = (at: Stance, nodeY: number): number =>
    nodeY - (at.swimming ? SWIM_SINK : 0)

  /**
   * Where the rig wants to be: behind the pig's shoulders, clamped above the
   * terrain so hills never swallow the view.
   *
   * Both heights are held against gameplay's water SURFACE rather than the
   * ground (`TerrainQuery.surface`, the remake's level), so a shore whose
   * seabed runs on under the water neither drags the gaze below the waterline
   * nor sinks the camera under it.
   *
   * Every distance rides `MODEL_SCALE`, because this is a rig around the PIG
   * and not around the map: 2100 back and 900 up framed a 651-unit pig, so a
   * 325-unit one wants half of each, and the framing of the pig itself does
   * not change at all. What changes is everything around it — the trench
   * that used to come to its shoulders now stands over it, which is the
   * whole point of the model scale. The numbers themselves are still the
   * remake's own; the original's camera table (exe 0x4d952c: a yaw offset in
   * 4096ths, a distance, a zoom in 1024ths through `afSetZoom`) is found but
   * its zoom is not yet turned into a field of view.
   */
  const want = (
    at: Stance,
    nodeY: number,
    rise: number,
    view: View,
    aim: number,
    yaw: number,
    eye: { x: number; y: number; z: number } | null,
    cut: boolean
  ): { position: THREE.Vector3; target: THREE.Vector3 } => {
    if (view === 'scope' && eye) {
      // Game space is Y-DOWN and the rig is Y-up, hence the negations. WHERE
      // the camera is comes off the hand bone; where it LOOKS does not — the
      // exe builds the direction from the pig's own yaw and the aim angle
      // (0x4a310c onwards), so a breathing hand shifts the view without
      // steering it.
      const facing = at.heading + yaw
      const position = new THREE.Vector3(eye.x, -eye.y, -eye.z)
      const ahead = Math.cos(aim)
      const reach = 4096
      const target = new THREE.Vector3(
        position.x + Math.sin(facing) * reach * ahead,
        position.y + Math.sin(aim) * reach,
        position.z - Math.cos(facing) * reach * ahead
      )
      return { position, target }
    }
    const face = view === 'face'
    const waterline = -query.surface(at.x, at.z)
    // Behind the shoulders normally; ahead of the snout on the way down; round
    // to one side and close in for a swing; back and over him for a lob.
    const stand = RIG[view]
    // Which way the camera looks: the pig's heading, swung round for the melee
    // and the jetpack views. Mode 4 looks along the barrel of the vehicle the acting
    // pig is in, and a cut to it along the pig all the same (0x4A21ED..0x4A2226).
    const inHand = HAND_ROW_VIEWS.has(view)
    const along = inHand && !cut ? (at.barrel ?? at.heading) : at.heading
    const from = along + (stand.turn ?? 0)
    // WHERE THE RIG POINTS, in game space. The chase and mode 4 point at the
    // pig; the TR cam and the jetpack's view point PAST him along his own yaw
    // and the TR cam OVER him as well.
    const aimX = at.x + Math.sin(at.heading) * (stand.ahead ?? 0)
    const aimZ = at.z + Math.cos(at.heading) * (stand.ahead ?? 0)
    // Looking a pig in the face means looking at the PIG: the canopy over it
    // is out of frame on purpose, so `rise` is ignored on this side.
    const target = new THREE.Vector3(
      aimX,
      Math.max(-framedY(at, nodeY), waterline) +
        (stand.gaze ?? GAZE) +
        (stand.raise ?? 0) +
        (face ? 0 : rise / 2),
      -aimZ
    )
    // The pull-back that fits `rise` more height at this vertical field of
    // view — half the extra height over the tangent of half the angle. The
    // rig is built round a pig, so anything three times its height (a
    // canopy) needs the frame saying so rather than being cropped off.
    const back = face ? BACK : BACK + rise / (2 * Math.tan((camera.fov * Math.PI) / 360))
    // A cut to mode 4 stands at the row's own distance, and glides out from there
    // (0x4A213F..0x4A2276).
    const far = rowDistance(1, at.carried === true && !(cut && inHand))
    const reach = back * stand.close * far
    // A view with an ELEVATION is placed by angle, the way the exe's own spring
    // places it: how high it stands follows how far out it is. Both are
    // measured against what it LOOKS at rather than against the pig — for the
    // TR cam and the jetpack those are apart.
    const lift = stand.pitch === undefined
      ? (stand.lift ?? 0)
      : Math.abs(reach) * Math.tan(stand.pitch)
    const behindX = aimX - Math.sin(from) * reach
    const behindZ = aimZ - Math.cos(from) * reach
    const terrainAtCamera = -query.surface(behindX, behindZ)
    const position = new THREE.Vector3(
      behindX,
      stand.floor
        ? Math.max(target.y + lift, terrainAtCamera + CLEARANCE)
        : target.y + lift,
      -behindZ
    )
    return { position, target }
  }

  /** Mode 0x0A asked for with a cut: the rig put whole on its place at every step,
   * round a look point that comes on toward 1024 ahead of the pig. It begins at the pig
   * itself, and the mode's own first step is the cut's (0x49FD12..0x49FDC7). */
  const bolted = (stance: Stance, nodeY: number, delta: number | null): void => {
    take(Kept.Trail)
    // Whatever it was thrown by is not in the place that is written anew.
    pass(delta)
    const ahead = { x: Math.sin(stance.heading) * JET_AHEAD, z: Math.cos(stance.heading) * JET_AHEAD }
    const held = delta === null ? null : trail
    const from = held ?? { x: stance.x, y: nodeY, z: stance.z }
    const share = 1 - (1 - TRAIL_BACK) ** (held === null ? 1 : (delta ?? 0) / FRAME_SECONDS)
    trail = {
      x: from.x + (stance.x + ahead.x - from.x) * share,
      y: from.y + (nodeY - from.y) * share,
      z: from.z + (stance.z + ahead.z - from.z) * share
    }
    const behind = { ...stance, x: trail.x - ahead.x, z: trail.z - ahead.z }
    const { position, target } = want(behind, trail.y, 0, 'jetCut', 0, 0, null, true)
    lookToward(NO_LOOK, delta, true)
    lookedAt = spotOf(target)
    at.copy(position)
    snapped = true
    draw(() => aimWithLook(target), Anew.All)
  }

  return {
    follow(stance, nodeY, rise, delta, view, aim = 0, yaw = 0, eye = null) {
      if (view === 'jetCut') {
        bolted(stance, nodeY, delta)
        return
      }
      const scoped = view === 'scope'
      take(scoped ? Kept.Given : null)
      const cut = delta === null || !snapped
      const { position, target } = want(stance, nodeY, rise, view, aim, yaw, eye, cut)
      // The look above the subject: a snap has no old view to ease from, and
      // the scope, bolted to the hand, has none at all.
      lookToward(RIG[view].look, delta, cut || scoped)
      if (!scoped) lookedAt = spotOf(target)
      // The scope SNAPS. Easing a first-person view is motion sickness: the
      // whole point of it is that the barrel and the frame are the same thing.
      if (scoped) {
        // Over the ground it is where the hand is, this step as any; its height
        // comes back to the hand's from where it was thrown.
        const off = passGiven(Moving.Scope, delta, (by, left) => ({ x: 0, y: by.y * left(SCOPE_BACK), z: 0 }))
        const ahead = target.sub(position)
        at.copy(position).add(sceneOf(off))
        snapped = true
        draw(() => camera.lookAt(ahead.add(camera.position)), Anew.Ground)
        return
      }
      passHere(delta)
      if (cut) {
        at.copy(position)
        snapped = true
      } else if (wait <= 0) {
        at.lerp(position, 1 - Math.exp(-6 * delta))
      }
      draw(() => aimWithLook(target))
    },
    watch(point, delta = null) {
      take(null)
      above = restingLook(NO_LOOK)
      // Mode 1 in full: the position is left alone — only a blast moves `at`, so
      // whatever view the throw was made from is still standing there and the
      // next `follow` carries on from it — and only the aim moves. A subject
      // that comes at the lens moves it no more than any other: the camera code
      // has no collision query (weapons/fire/shot-camera-modes.md, 0x4a11e0).
      const look = new THREE.Vector3(point.x, -point.y, -point.z)
      passHere(delta)
      draw(() => camera.lookAt(look))
    },
    seat(eye, look, delta) {
      take(Kept.Engine)
      above = restingLook(NO_LOOK)
      untold = moved(untold, pass(delta))
      at.copy(sceneOf(moved({ x: eye.x, y: -eye.y, z: eye.z }, untold)))
      lookedAt = { x: look.x, y: -look.y, z: look.z }
      snapped = true
      draw(() => camera.lookAt(new THREE.Vector3(look.x, -look.y, -look.z)))
    },
    pursue(point, pig, shot, delta) {
      take(Kept.Ride)
      const taken = pass(delta)
      at.add(sceneOf(taken))
      if (riding !== null) joltRide(riding.ride, taken)
      const middle = pigMiddle(pig)
      const thrower = { middle: { x: middle.x, y: -middle.y, z: middle.z }, heading: pig.heading }
      if (riding === null) {
        const forward = camera.getWorldDirection(new THREE.Vector3())
        const view = {
          camera: spotOf(at),
          look: { ...lookedAt },
          heading: Math.atan2(forward.x, -forward.z),
          pitch: Math.asin(forward.y),
          tilt: above
        }
        riding = { ride: openRide(view, thrower), shot }
      } else if (riding.shot !== shot) {
        startOver(riding.ride, thrower)
        riding.shot = shot
      }
      const ground = {
        // The collision ground, `Map::SampleHeight` (0x4A5140), height up.
        solid: (x: number, z: number): number => -query.height(x, z),
        surface: (x: number, z: number): number => -query.surface(x, z)
      }
      rideOn(riding.ride, { x: point.x, y: -point.y, z: point.z }, thrower, ground, (delta ?? 0) / FRAME_SECONDS)
      const { drawn } = riding.ride
      at.copy(sceneOf(drawn.camera))
      above = drawn.tilt
      lookedAt = { ...drawn.look }
      snapped = true
      draw(() => aimWithLook(sceneOf(drawn.look)))
    },
    ride(point, heading, carried, delta) {
      take(null)
      passHere(delta)
      // Mode 0's look, 0x46 above the crate (0x49FCF8), eased from the old
      // mode's (0x49F78C..0x49F790); the turn's mode 4 hands it the camera.
      lookToward(CHASE_LOOK, delta, delta === null || !snapped)
      // exe: the camera keeps its heading, whatever hides the point: nothing in
      // its code (0x49E000..0x4A6000) looks for what stands in the way
      // (`weapons/fire/blast-visual-row.md` § The camera does NOT avoid walls).
      // The swing round a wall is a patch play asked for (lib/game/patches.ts).
      const back = rowDistance(BACK, carried)
      const lift = rowDistance(LIFT, carried)
      const seen = patches.clearHeading && blocked
        ? clearHeading(point, heading, back, lift, blocked)
        : heading
      const target = new THREE.Vector3(point.x, -point.y, -point.z)
      lookedAt = spotOf(target)
      const position = new THREE.Vector3(
        point.x - Math.sin(seen) * back,
        -point.y + lift,
        -(point.z - Math.cos(seen) * back)
      )
      // The ground still has a say: a bullet skimming a slope must not put the
      // camera inside it.
      const floor = -query.surface(position.x, -position.z) + CLEARANCE
      position.y = Math.max(position.y, floor)
      if (delta === null || !snapped) {
        at.copy(position)
        snapped = true
      } else {
        at.lerp(position, 1 - Math.exp(-6 * delta))
      }
      draw(() => aimWithLook(target))
    },
    // The view's own frame is the game's ground plane with height UP; the
    // scene's is three's, z the game's negated (the root's half turn).
    press(feet, heading, carried, delta) {
      pressOn(pressLook({ x: feet.x, y: -feet.y, z: feet.z }), heading, carried, delta)
    },
    charge(middle, heading, carried, delta) {
      if (above.wanted === HAND_LOOK) above = { ...above, wanted: CHASE_LOOK }
      pressOn({ x: middle.x, y: -middle.y, z: middle.z }, heading, carried, delta)
    },
    lens() {
      const forward = camera.getWorldDirection(new THREE.Vector3())
      const units = (radians: number): number => Math.round((radians * 4096) / (2 * Math.PI)) & 4095
      return {
        camera: { x: at.x, y: at.y, z: -at.z },
        yaw: units(Math.atan2(-forward.z, forward.x)),
        pitch: units(Math.asin(forward.y))
      }
    },
    stand(cut, delta) {
      take(Kept.Given)
      // No look of its own (0x49F794), and the common tail that adds one is not
      // reached (0x4A36C5).
      above = restingLook(NO_LOOK)
      // The view's own frame has height UP; three's z is the game's negated.
      const eye = sceneOf(cut.eye)
      const ahead = sceneOf(cut.look).sub(eye)
      // Thrown, it stays there and is not turned again (0x4A36C5).
      at.copy(sceneOf(passGiven(cut.eye, delta, (by) => by))).add(eye)
      lookedAt = { ...cut.look }
      snapped = true
      draw(() => camera.lookAt(ahead.add(camera.position)))
    },
    barrel(hinge, heading, aim, delta) {
      take(Kept.Barrel)
      const taken = pass(delta)
      at.add(sceneOf(taken))
      if (barrelled !== null) barrelled = { ...barrelled, at: moved(barrelled.at, taken) }
      above = restingLook(NO_LOOK)
      // The view's own frame is the game's ground plane with height UP; the
      // scene's is three's, z the game's negated.
      const from: Spot = { x: hinge.x, y: -hinge.y, z: hinge.z }
      // The ground the exe holds it over is the collision ground
      // (Map::SampleHeight 0x4A5140), not the water's sheet.
      const ground = (x: number, z: number): number => -query.height(x, z)
      if (delta === null || !snapped) {
        // Nowhere to glide from — a new pig, a warp: where the glide comes
        // to rest.
        barrelled = barrelCamRest(from, heading, aim, ground)
      } else {
        if (barrelled === null) {
          // Entered from another view: the exe's mode starts from where the
          // camera stands and the angles it has (0x4A3F29..0x4A3F9A).
          const forward = camera.getWorldDirection(new THREE.Vector3())
          barrelled = {
            at: { x: at.x, y: at.y, z: -at.z },
            heading: Math.atan2(forward.x, -forward.z),
            pitch: (Math.asin(forward.y) / (2 * Math.PI)) * 4096
          }
        }
        barrelled = barrelCamStep(barrelled, from, heading, aim, ground, delta / FRAME_SECONDS)
      }
      at.set(barrelled.at.x, barrelled.at.y, -barrelled.at.z)
      snapped = true
      const pitch = (barrelled.pitch / 4096) * 2 * Math.PI
      const reach = 1000
      // Forward is (sin h, cos h) in the game's ground plane.
      const ahead = new THREE.Vector3(
        Math.sin(barrelled.heading) * Math.cos(pitch) * reach,
        Math.sin(pitch) * reach,
        -Math.cos(barrelled.heading) * Math.cos(pitch) * reach
      )
      draw(() => camera.lookAt(ahead.add(camera.position)))
    },
    target(pose, delta) {
      take(Kept.Given)
      above = restingLook(NO_LOOK)
      const off = passGiven(Moving.Target, delta, (by, left) => ({
        x: by.x * left(LEVEL_BACK),
        y: by.y,
        z: by.z * left(LEVEL_BACK)
      }))
      // The view's frame is the game's ground plane with height UP; three's
      // z is the game's negated.
      at.copy(sceneOf(moved(pose.camera, off)))
      snapped = true
      draw(() => aimAlong(pose.yaw, pose.pitch))
    },
    blast(pose, delta) {
      take(Kept.Engine)
      above = restingLook(NO_LOOK)
      untold = moved(untold, pass(delta))
      at.copy(sceneOf(moved(pose.camera, untold)))
      snapped = true
      draw(() => aimAlong(pose.yaw, pose.pitch))
    },
    jolted() {
      const by = untold
      untold = { x: 0, y: 0, z: 0 }
      return by
    },
    rest(delta) {
      const stood = resting ?? camera.quaternion.clone()
      take(Kept.Rest)
      passHere(delta)
      above = restingLook(NO_LOOK)
      resting = stood
      snapped = true
      draw(() => camera.quaternion.copy(stood))
    },
    visit(subject, delta) {
      take(Kept.Visit)
      const taken = pass(delta)
      // A dead pig's is cut to once and goes on from where it stands; a living one's
      // place is written anew every step (0x4A1AB9..0x4A1C7F).
      if (visiting !== null && visiting.now.settled) {
        visiting.before = { ...visiting.before, camera: moved(visiting.before.camera, taken) }
        visiting.now = { ...visiting.now, camera: moved(visiting.now.camera, taken) }
      }
      // The collision ground, `Map::SampleHeight` (0x4A5140), height up.
      const ground = (x: number, z: number): number => -query.height(x, z)
      if (visiting === null || visiting.pig !== subject.pig) {
        // The look above goes on from the last pig of the pass (0x49F755).
        const met = { ...subject, fallen: subject.fallen || subject.lying }
        const now = openPassCamera(met, ground, visiting === null ? subject.look : visiting.now.tilt)
        visiting = { pig: subject.pig, returns: subject.returns, before: now, now, clock: 0 }
      } else if (visiting.returns !== subject.returns) {
        const now = { ...visiting.now }
        cutAgain(now, subject, ground)
        visiting = { pig: subject.pig, returns: subject.returns, before: now, now, clock: 0 }
      } else {
        visiting.clock += (delta ?? 0) / FRAME_SECONDS
        while (visiting.clock >= 1) {
          const now = { ...visiting.now }
          stepPassCamera(now, subject, ground)
          // A cut is a cut: nothing is drawn between it and what was before.
          visiting.before = now.onCut ? now : visiting.now
          visiting.now = now
          visiting.clock -= 1
        }
      }
      // Mode 3 has no look of its own above the subject (0x49F794); the one it
      // eases out is its camera's (lib/game/passCamera.ts, `tilt`).
      above = restingLook(NO_LOOK)
      const { before, now, clock } = visiting
      lookedAt = { ...now.look }
      const between = (from: number, to: number): number => from + (to - from) * clock
      const round = (from: number, to: number): number => from + ((((to - from + 2048) & 4095) - 2048) * clock)
      at.set(
        between(before.camera.x, now.camera.x),
        between(before.camera.y, now.camera.y),
        -between(before.camera.z, now.camera.z)
      )
      snapped = true
      draw(
        () => aimAlong(round(before.yaw, now.yaw), round(before.pitch, now.pitch)),
        now.settled ? Anew.None : Anew.All
      )
      if (now.onCut) return 'cut'
      return subject.fallen ? 'backOff' : 'rest'
    },
    shake(bang) {
      shake.bang(
        Math.hypot(camera.position.x - bang.x, camera.position.y + bang.y, camera.position.z + bang.z)
      )
    },
    hold(flung, driving, delta) {
      if (flung) wait = CHASE_DELAY
      else if (driving) wait = 0
      else wait = Math.max(0, wait - delta)
    },
    /**
     * The camera's SUBJECT has changed — a new acting pig, a flight that has
     * landed, a crate that has finished coming down. The next placement is a
     * TELEPORT, not a glide.
     *
     * Play asked for it as a question and the answer is yes: "камера должна
     * телепортироваться за спину свина, а не передвигаться с той позиции где
     * была." Easing is for following one thing about; sliding across the map from
     * whatever the camera was last looking at is just a long wrong shot. This used
     * to clear only the settle timer, so a ride ending left `snapped` set and the
     * ordinary chase lerped all the way home.
     */
    reset() {
      wait = 0
      snapped = false
      take(null)
    }
  }
}
