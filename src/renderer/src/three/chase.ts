// The chase camera: the one thing in the battle that works in three's Y-up
// world rather than the game's Y-down one, so the conversion lives here and
// nowhere else.

import * as THREE from 'three'
import type { Pig } from '../../../lib/game/game'
import { SWIM_SINK } from '../../../lib/game/locomotion'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { PIG_HEIGHT } from '../../../lib/game/obstacles'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { TerrainQuery } from '../../../lib/game/terrain'
import { clearHeading } from '../../../lib/game/sightline'
import type { Blocked } from '../../../lib/game/sightline'
import { pressEase, pressLookFades, pressSpot } from '../../../lib/game/pressCamera'
import { HAND_ROWS, HandRow, elevationOfColumn } from '../../../lib/game/handRow'
import { CHASE_LOOK, HAND_LOOK, drawnLook, easeLook, lookRadians, restingLook } from '../../../lib/game/handLook'
import type { Look } from '../../../lib/game/handLook'
import { JET_AHEAD, JET_PITCH, JET_RANGE, JET_TURN } from '../../../lib/game/jetCamera'
import type { Spot } from '../../../lib/game/pressCamera'
import type { TargetPose } from '../../../lib/game/homingAim'
import { barrelCamRest, barrelCamStep } from '../../../lib/game/barrelCam'
import type { BarrelCamPose } from '../../../lib/game/barrelCam'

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

/**
 * The SCOPE: the view down the weapon, and it is BOLTED TO THE HAND.
 *
 * The mode's own handler was read properly the second time round and it
 * settles the argument the table could not. 0x4a2e30 does not build a
 * position from the mode table's 2048 at all — it takes a fixed point in
 * BONE 5's space and turns it into a world point with the very call the
 * muzzle and the bayonet use (weapons/fire/rifle-cam.md). It reads a row
 * number that is a constant, 14 (0x4a2e72), takes that row's x and z out of
 * the muzzle-offset table, 44 and 230, with y given as 0 (0x4a2e86,
 * 0x4a2e8d), and turns the point into the world through bone 5, the HAND
 * (0x4a2ec0) —
 *
 * and row 14 of that table is **(44, 32, 230)** — the PISTOL's muzzle offset,
 * used as the camera mount for every gun. `[cam+0x60]` is 0 for this mode
 * (`0x49f740(0x0E, 0)`), which takes the short branch at 0x4a303a: no
 * smoothing, the camera is where the hand is, this frame.
 *
 * So the aim view IS first person, play was right, and the mode table's
 * distance column is simply not what this handler reads.
 *
 * **And this is where the wobble comes from.** The camera rides the hand, the
 * hand rides the chest, and the chest breathes: with the aim pose held on the
 * arm and clip 27 (IDLE, 36 frames) under it, this mount point travels about
 * 32 model units across, 26 up and 13 forward over one breath. Nothing in the
 * binary drifts the aim ANGLE — the remake looked and wrote up the negative
 * result — because it does not need to. `lib/game/wobble.ts` is what the
 * remake adds ON TOP, and says so.
 */
export const SCOPE_MOUNT = { x: 44, y: 32, z: 230 }
/**
 * How much closer a full sniper zoom brings things.
 *
 * The exe hands `afSetZoom` a number from 0 to 0x1000 (lib/game/zoom.ts) and
 * `afSetZoom` lives in a library that is NOT in the install, so what 0x1000
 * does to a field of view cannot be read. Four times is the remake's pick:
 * play calls it a sniper scope and the weapon's only other distinction is
 * three times the rifle's range.
 */
export const SCOPE_MAGNIFY = 4
/** The bone it hangs off. The same one a barrel and a blade do. */
export const SCOPE_BONE = 5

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
 * | **6 PISTOL, 11 SNIPER RIFLE, 12, 13, 15, 17, 18** | **mode 1** | 3072, level, no swing — and its handler only AIMS (`watch`) |
 * | **19..27 GRENADES, 28 MORTAR, 29 BAZOOKA, 30..33, 39..44, 47..49** | **mode 0x0B** | **3000, level, no swing** (`pursue`) |
 * | 34, 50 JETPACK | mode 0x0A | 5000 at 45° above and 45° round — `jet` on the jetpack's pig, `rideJet` on the homing missile (lib/game/jetCamera.ts) |
 * | 51 SUICIDE | mode 2 | holds where the press view left it and follows the thrown pig (lib/game/blastView.ts) |
 * | **7 RIFLE**, 8, 9 MACHINE GUN, 10 HEAVY M-GUN, 14, 16, 35..38, 45, 46, 52..55, 60, 61 | nothing | — |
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
 * **And a RIFLE tracks like a sniper**, which is play's too. The exe's own
 * split — the pistol and the sniper reaching the shared tail at 0x47ad71 while
 * 7 RIFLE's arm jumps straight to the common exit — is not a difference
 * anything else in the shot path honours, and it is not what the game does. So
 * the caller asks the weapon's LAYER and not its number (three/battle.ts):
 * every `gun` gets `watch` and every `lob` gets `pursue`.
 */

/**
 * **MODE 0x0D, 0x4a3a20: get behind the thing, then RIDE ROUND IT.** Play named
 * it before it was read — "камера там ещё будто едет по кругу вокруг" — and the
 * handler is exactly two phases, told apart by `[cam+0x5C]`.
 *
 * **While `[cam+0x5C]` is 0 — SWING BEHIND.** It asks the subject for its own
 * facing (`[vtable+0x44]`), springs the camera's yaw toward it (`0x4A0870` at
 * 0x4a3d0d) and turns the camera about the subject by the step (`0x44E660`).
 * Once that step falls under **0x10 of 4096 — 1.4°** — it is lined up: it
 * stamps the separation into `[cam+0x7A]` (`0x44E850`, 0x4a3d53), sets
 * `[cam+0x5C]` and the second phase begins. Until then the orbit is skipped
 * entirely, so the camera swings round to behind the flight first.
 *
 * **After that — ORBIT.** Once a frame, and this is the whole of it
 * (weapons/fire/shot-camera-modes.md § Mode 0x0D): the radius is two thirds
 * of the separation, held between the separation stamped at the lock and
 * 10000 (0x4a3d65); the orbit's bearing turns by TEN of 4096 every frame
 * (0x4a3d88), held within 768 of 4096, 67.5°, either side of the bearing it
 * locked at (0x4a3d92); and the camera stands at that radius and bearing from
 * the subject on the flat (0x4a3e04, 0x4a3e09).
 *
 * So: **0.879° of a turn per frame**, one way, up to 67.5° from the bearing it
 * locked at — a slow ride round the grenade, which is what play was describing.
 * The radius closes to two thirds of the separation each frame and cannot go
 * under what it was at the lock, so it settles at that distance within a few
 * frames and holds it. Height is not in the orbit block at all: the elevation
 * spring after it (0x4A0030 → `0x4A0900`) holds the camera at the row's own
 * ceiling, **column 1 = 824, which is 17.6° above level**, and the common tail
 * keeps it 768 off the ground like everything but the TR cam.
 *
 * The row's distance, 3000, is not read by this handler — the radius comes off
 * the separation and the stamp instead. One thing NOT modelled: the y is also
 * clamped to `[cam+0x80]`/`[cam+0x82]`, the ±12288 the setter stamps, which is
 * the map's own vertical bounds rather than anything about a grenade.
 */
const FLIGHT_CEILING = 824
/** `sub cx,0Ah` at 0x4a3d88 — of 4096, per exe frame. */
const FLIGHT_ORBIT = ((10 / 4096) * 2 * Math.PI) / FRAME_SECONDS
/** 0x300 of 4096 either side of the bearing it locked at (0x4a3db2). */
const FLIGHT_SWING = (0x300 / 4096) * 2 * Math.PI
/** `cmp eax,10h` at 0x4a3d3a: the swing-behind is done under 1.4°. */
const FLIGHT_LOCKED = (0x10 / 4096) * 2 * Math.PI
/** `fadd st,st` then `fmul [0x4BD6D0]` — two thirds of the separation. */
const FLIGHT_CLOSE = 2 / 3
/** `cmp eax,2710h` at 0x4a3d71. */
const FLIGHT_FAR = 10000
/**
 * **THE LENS KEEPS ITS DISTANCE, AND IT KEEPS IT UPWARDS.** `[play]`,
 * 2026-08-25: "давай сделаем у нас пару метров дистанцию — пусть вверх тупо
 * камера уходит."
 *
 * The original has NOTHING of this, and that was read to be sure of it
 * (docs/history/view.md): its chase distance is a symmetric spring with a
 * five-unit dead zone, the whole camera module contains no collision query at
 * all, and its one obstacle test walks GROUND samples and raises the pitch —
 * the camera climbs a ridge and never steps aside. So a body thrown into the
 * lens is a case with no original behind it, and this is the remake's own
 * answer to it.
 *
 * A couple of metres in the only scale this game has is a couple of PIGS: the
 * body is 320 units tall (lib/game/obstacles.ts), so the lens keeps 640 and
 * buys the shortfall by RISING — straight up, exactly as asked, rather than
 * backing off, which would fight every rig's own framing.
 *
 * **It guards the views a subject can come AT, and only those**: `watch` (a
 * thrown body, a bullet), `pursue` (a grenade in flight) and `ride`. A rig's
 * own standing distance is left alone — the melee view is decoded at 581 units
 * off the pig, inside this keep on purpose, and lifting it would be inventing
 * a framing over a read one.
 */
export const NEAR_KEEP = 2 * PIG_HEIGHT

/**
 * **THE SHAKE, and it is the exe's own** (0x4A0520 + 0x49FEA0, called from the
 * blast at 0x43AE06): the amplitude falls QUADRATICALLY with the distance from
 * the camera to the bang and is nothing at all past `SHAKE_REACH`, and every
 * frame jitters all three axes by up to ±amplitude and takes `SHAKE_DECAY` off
 * it. `amp = (10000 − min(d²/26844, 10000)) / 100`, then `Shake(max(amp/2, 1),
 * 2)` — and `Shake` doubles what it is handed, so the amplitude really is that
 * 0..100.
 *
 * The decay is two a frame at the exe's own thirtieth, written as a rate so it
 * does not change with ours. The jitter is drawn with `Math.random`, which is
 * allowed HERE and nowhere the rules can see it: a camera is not part of the
 * battle and lockstep never has to agree about one (CLAUDE.md).
 */
export const SHAKE_REACH = 16384
const SHAKE_FALL = 26844
const SHAKE_TOP = 10000
const SHAKE_DECAY = 2 / FRAME_SECONDS

/** What the yaw spring gets through in a frame. The family's own third
 * (0x4BD6C8, 0x4BD6D0); `0x4A0870`'s own arithmetic is not transcribed. */
const FLIGHT_TURN = 1 / 3

/**
 * **THE CAMERA DOES NOT LOOK AT THE GRENADE.** Play, 2026-09-01: "вроде у нас
 * щас 1 граната в центре экрана — а в оригинале по другому." Right, and the
 * head of mode 0x0D is where it lives — the part this file had never read,
 * because the orbit was found in the middle of the arm and the first hundred
 * and eighty instructions were left behind it.
 *
 * `[cam+0x64]`, `[cam+0x66]`, `[cam+0x68]` are an AIM POINT the handler keeps
 * of its own, and 0x4a3ed1 hands THAT to `0x4A0B50` as what to look at — not
 * the subject. Every frame it is sprung toward the flight, and the vertical is
 * not sprung toward the flight at all (weapons/fire/shot-camera-modes.md
 * § …and the AIM POINT). It samples the ground under the subject (0x4a3b69)
 * and wants a height a third of the way from that ground up to the subject
 * (0x4a3ba8); the aim point's height moves a sixth of the way to that each
 * frame (0x4a3bc2, the constant 0.166667), and its x and z a third of the way
 * to the subject's (0x4a3bf0, 0x4a3c17, the constant 0.333).
 *
 * So the aim point chases the grenade a THIRD of the way each frame on the
 * flat, and climbs at a SIXTH toward a height that is itself only a third of
 * the way up from the ground beneath it. A high lob therefore leaves the
 * middle of the frame and rises out of the top of it while the camera pans up
 * behind — and when a CLUSTER bursts and the tracked shot becomes one of the
 * bomblets, the aim sweeps across rather than cutting.
 *
 * The fractions are per EXE FRAME and this rig is stepped at the display's
 * rate, so they are carried as continuous rates the way `FLIGHT_ROOM` is:
 * `-ln(1 - f)` a frame is `-ln(1 - f) / FRAME_SECONDS` a second.
 */
const AIM_CHASE = -Math.log(1 - 1 / 3) / FRAME_SECONDS
const AIM_RISE = -Math.log(1 - 1 / 6) / FRAME_SECONDS
/** …and how far up from the ground the aim reaches for — `[0x4BD698]`. */
const AIM_LIFT = 1 / 3

/**
 * **THE FLIGHT IS WATCHED FROM A LITTLE FURTHER OUT than the exe watches it.**
 * `[play]`, 2026-08-25: "у гранаты камера отдаляется чутка при полёте, чтобы
 * лучше было видно." The orbit's own radius is the separation the camera
 * locked at, which is however close it happened to be standing when the throw
 * left the hand — often right over the thrower's shoulder, where the grenade
 * fills the frame and the ground it is falling towards does not.
 *
 * So the ride widens by a quarter, and it EASES there rather than stepping:
 * `FLIGHT_ROOM_RATE` is how much of the remaining widening is taken a second,
 * so the pull-back reads as the camera giving way to the throw.
 *
 * It is stable against its own feedback, which is why the number cannot be
 * anything: the radius is re-floored every frame at `separation ×
 * FLIGHT_CLOSE`, and the separation is measured from where this room already
 * put the camera. `FLIGHT_ROOM × FLIGHT_CLOSE` must stay under 1 — at 1.25 ×
 * ⅔ it is 0.83 and the floor never bites, at 1.5 it would walk the camera out
 * to `FLIGHT_FAR` over a few seconds.
 */
const FLIGHT_ROOM = 1.25
const FLIGHT_ROOM_RATE = 4

/**
 * **THE FLIGHT STAYS IN FRAME** — `[play]`, and the number is play's too.
 *
 * "Снаряд базуки вообще улетает за экран — надо сделать чтобы камера ехала
 * за ним, скажем максимум 20% от верха или низа экрана." The exe's aim point
 * (above) climbs a sixth a frame toward a THIRD of the flight's height, and
 * the camera itself rides 17.6° above the flight, so a high, fast shot — the
 * rocket at 500 a frame, a lob thrown steep — climbs straight out of the top
 * of the 53° frame while the lens is still looking at the ground under it.
 * Nothing in mode 0x0D bounds that (its only vertical limits are the
 * elevation spring's own and the map's ±12288), so this is the remake's rule
 * over the exe's: the aim point is lifted (or lowered) just enough that the
 * flight never sits closer than this fraction of the screen's HEIGHT to its
 * top or bottom edge. Written into the aim's own state, so the spring lets
 * it back down at its own rate and there is no cut when the limit releases.
 * An ordinary grenade peaks about 9° above the axis and never touches it
 * (`e2e/002/grenade-aim.spec.ts`); the rocket does, and
 * `e2e/002/bazooka-aim.spec.ts` measures the ceiling holding.
 */
const FRAME_KEEP = 0.2

/**
 * How far above or below the look axis the flight may sit, in radians, for
 * a camera of vertical `fov` degrees: the edge is `tan(fov/2)`, and the
 * band the flight is kept inside is the middle `1 − 2·FRAME_KEEP` of it.
 */
const frameLimit = (fov: number): number =>
  Math.atan((1 - 2 * FRAME_KEEP) * Math.tan((fov * Math.PI) / 360))

/**
 * **THE DEATH DRIFTS BACK.** `[play]`, 2026-08-25: "при смерти камера отъезжает
 * назад потихоньку." The camera still arrives at the dying pig's face (the
 * `face` rig, three/battle.ts's `dyingWatch`); what it does then is give the
 * body room, a fraction of the view's own distance a second, up to a ceiling
 * so a long death does not end up watching from the next hill.
 *
 * Both are the remake's own — `[CHECK — remake]`, and the exe's mode 16 does
 * not move at all.
 */
export const DYING_DRIFT = 0.5
export const DYING_DRIFT_MAX = 2.2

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

/** The look above the subject of a view whose mode's own is not built here:
 * the `0` every `SetMode` writes first (0x49F794). Mode 4's is `HAND_LOOK`
 * and mode 0's, on a crate the camera rides (`ride`), `CHASE_LOOK`. */
const NO_LOOK = 0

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
const RIG: Record<
  View,
  {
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
> = {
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
  // Mode 0x0A, all four of its row's and its handler's numbers: 5000 from the
  // look point at 45° above level, 45° round, and the look point 1024 ahead
  // of the pig (lib/game/jetCamera.ts). The common tail still holds it off the
  // ground.
  jet: {
    close: (JET_RANGE * Math.cos(JET_PITCH)) / BACK,
    lift: null,
    pitch: JET_PITCH,
    ahead: JET_AHEAD,
    turn: JET_TURN,
    look: NO_LOOK,
    floor: true
  },
  // …and mode 0x0A on the HOMING MISSILE: the same row and handler, the look
  // point 1024 ahead of the missile's own position with nothing added above
  // it (0x4A44B6..0x4A4514) — the pig's `GAZE` is the remake's own, and a
  // missile has no body to frame.
  rideJet: {
    close: (JET_RANGE * Math.cos(JET_PITCH)) / BACK,
    lift: null,
    pitch: JET_PITCH,
    ahead: JET_AHEAD,
    turn: JET_TURN,
    gaze: 0,
    look: NO_LOOK,
    floor: true
  },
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
    /** How far the sights have drifted off the pig's own facing, radians.
     * Only the scope reads it, and only the sights move — the model stands
     * where it stands (lib/game/wobble.ts). */
    yaw?: number,
    /** Where the scope's eye is: the world point the pig's HAND bone puts
     * `SCOPE_MOUNT` at, handed in because only the scene can pose a
     * skeleton. Game space, Y-down. Ignored by every other view. */
    eye?: { x: number; y: number; z: number } | null,
    /**
     * How much of the view's own distance to stand off, 1 being the rig's own.
     * The DEATH view is the one caller that moves it (`DYING_DRIFT`): the
     * camera comes to the face and then walks slowly backwards out of it,
     * which is play's word — "при смерти камера отъезжает назад потихоньку".
     * It multiplies the distance and nothing else, so the height and the gaze
     * point stay the view's own.
     */
    pull?: number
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
    /** The frame, for the shake's decay — absent, the rattle simply does not
     * wear off this frame. */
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
   * A BLAST went off at `at` (game space): shake the lens. The exe's own
   * reaction to an explosion and the only one it has (`SHAKE_REACH`).
   */
  shake(at: { x: number; y: number; z: number }): void
  /**
   * **PURSUE a thrown thing: swing in behind it, then ride round it.** The
   * exe's mode 0x0D, which is what asking for 0x0B gets you — the constants
   * above have the read.
   *
   * `heading` is where the thing is going: the exe asks the SUBJECT for its own
   * facing, and a projectile's is its flight. No line-of-sight swing here,
   * unlike `ride` — the sideways drift play reported was half the dodge and
   * half a rig that had no orbit in it.
   */
  pursue(at: { x: number; y: number; z: number }, heading: number, delta: number | null): void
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
   * 0x49474F..0x49475E), whose look eases up from 0x46.
   */
  ride(at: { x: number; y: number; z: number }, heading: number, delta: number | null): void
  /**
   * **THE PRESS VIEW**, camera mode 0x10: fire pressed with a mine, a charge
   * or a hero or scout skill, and the camera slides round to a low
   * three-quarter view of the pig acting it out. Where it goes and how it
   * glides are lib/game/pressCamera.ts; this only carries them into the
   * scene's axes and frames.
   *
   * `at` is the pig's ORIGIN in game space — the point the exe's mode looks
   * at, its body position (lib/game/body.ts) — `heading` the pig's, and
   * `inside` whether it is in a building or vehicle, which doubles the
   * distance.
   */
  press(at: { x: number; y: number; z: number }, heading: number, inside: boolean, delta: number | null): void
  /**
   * **THE TARGETING VIEW**, camera mode 9: 34 HOMING MISSILE in hand, and the
   * camera up over the field. Where it stands and looks is the engine's own,
   * stepped a frame at a time with the exe's arithmetic (lib/game/targetView.ts,
   * lib/game/homingAim.ts); this only carries it into the scene's axes. No
   * spring of this rig's, and no ground floor: mode 9 never calls the common
   * tail (`weapons/fire/targeting-camera.md`).
   *
   * **…and THE BLAST VIEW, camera mode 2**, which the engine steps the same
   * way and in the same frame (lib/game/blastView.ts, lib/game/blastCamera.ts):
   * its own ground floor is in the handler, not here.
   */
  target(pose: TargetPose, delta: number | null): void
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

export function createChase(
  camera: THREE.PerspectiveCamera,
  query: TerrainQuery,
  /**
   * What the view cannot pass, in game space. Optional, and only `ride` uses
   * it — the ordinary chase does not dodge, because a pig you are driving is
   * where you already know it is. Null keeps the old behaviour exactly.
   */
  blocked: Blocked | null = null
): Chase {
  /** Smoothed camera position (world space). */
  const at = new THREE.Vector3()
  let snapped = false
  let wait = 0
  /**
   * The orbit's own four fields, and they are mode 0x0D's: whether the camera
   * has swung in behind the flight yet (`[cam+0x5C]`), the bearing it stands at
   * (`[cam+0x78]`), the one it locked at (`[cam+0xB6]`) and how far out
   * (`[cam+0x7A]`). `chasing` is the remake's own — the exe enters the mode
   * once and knows it, where this rig is asked frame by frame.
   */
  let chasing = false
  let orbiting = false
  let bearing = 0
  let origin = 0
  let radius = 0
  /** How much of `FLIGHT_ROOM` the flight's camera has taken so far — 1 at the
   * throw, easing out while it rides (see FLIGHT_ROOM). */
  let room = 1
  /** …and the flight camera's AIM POINT, `[cam+0x64..0x68]` — what it actually
   * looks at, which is never quite the grenade (`AIM_CHASE`). */
  const aim = new THREE.Vector3()
  /** How hard the lens is still shaking, world units (`SHAKE_REACH`). */
  let shaking = 0
  /** Whether the press view had the camera last frame, and the look above the
   * pig the view it took over from left behind, radians — which fades out
   * (lib/game/pressCamera.ts, `pressLookFades`). */
  let pressing = false
  let tilt = 0
  /** Where the barrel cam has the camera and its look, while it has it
   * (lib/game/barrelCam.ts); null under every other view, so the next barrel
   * cam starts from wherever the camera then stands. */
  let barrelled: BarrelCamPose | null = null
  /** The follow views' look above the subject, the exe's `[cam+0x6C]` in
   * 4096ths (lib/game/handLook.ts). The views that do not go through `follow`
   * build no look of their own and leave it at none. */
  let above: Look = restingLook(NO_LOOK)

  /**
   * **KEEP THE LENS OFF THE SUBJECT, BY GOING UP** (`NEAR_KEEP`). Applied to
   * the WANTED position, so the ordinary easing carries the rise and it is a
   * lift rather than a jump; the flat distance is never touched, so a rig's
   * own framing survives it. Both vectors are three-space.
   */
  const keepClear = (position: THREE.Vector3, target: THREE.Vector3): void => {
    const flat = Math.hypot(position.x - target.x, position.z - target.z)
    if (flat >= NEAR_KEEP) return
    const over = target.y + Math.sqrt(NEAR_KEEP * NEAR_KEEP - flat * flat)
    if (position.y < over) position.y = over
  }

  /**
   * One frame of the SHAKE: jitter where the camera has already been put and
   * take the decay off. Called after the position is written and before the
   * look, so the subject stays centred while the world rattles round it.
   */
  const rattle = (delta: number | null): void => {
    if (shaking <= 0) return
    camera.position.x += (Math.random() * 2 - 1) * shaking
    camera.position.y += (Math.random() * 2 - 1) * shaking
    camera.position.z += (Math.random() * 2 - 1) * shaking
    shaking = Math.max(0, shaking - SHAKE_DECAY * (delta ?? 0))
  }
  /** To ±π, which is the exe's `& 0xFFF` read as a signed turn. */
  const wrapAngle = (a: number): number =>
    a - Math.PI * 2 * Math.round(a / (Math.PI * 2))

  /** One frame of the look above the subject toward the mode's own `wanted`
   * (lib/game/handLook.ts); `snap` puts it there outright. */
  const lookToward = (wanted: number, delta: number | null, snap: boolean): void => {
    above = snap ? restingLook(wanted) : easeLook(above, wanted, (delta ?? 0) / FRAME_SECONDS)
  }

  /** Aimed at the subject with the look added to the pitch, in the vertical
   * plane through both (0x4A0E14..0x4A0E35): the common tail, which modes 0
   * and 4 both end in (`scanner/plates-up.md`). The camera is already at `at`. */
  const aimWithLook = (target: THREE.Vector3): void => {
    const flat = Math.hypot(target.x - at.x, target.z - at.z)
    const lean = lookRadians(drawnLook(above))
    if (lean === 0 || flat === 0) camera.lookAt(target)
    else
      camera.lookAt(
        new THREE.Vector3(target.x, at.y + flat * Math.tan(Math.atan2(target.y - at.y, flat) + lean), target.z)
      )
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
   * Both heights are held against the VISIBLE surface rather than the
   * ground, so a shore whose seabed runs on under the water sheet neither
   * drags the gaze below the waterline nor sinks the camera under it — from
   * beneath, an opaque sheet is the whole view.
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
    pull: number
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
    // and the jetpack views.
    const from = at.heading + (stand.turn ?? 0)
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
    // `pull` stands the rig further off without touching what it looks at —
    // the death's slow drift out of the face (see `follow`).
    const reach = back * stand.close * pull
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
    // NOT `keepClear` here: a rig's own distance is a decoded number and the
    // melee view really does stand 581 units off the pig, inside the keep. The
    // minimum is for a subject that comes AT the lens on its own — a thrown
    // body, a grenade in flight — so it lives in `watch`, `pursue` and `ride`.
    return { position, target }
  }

  return {
    follow(stance, nodeY, rise, delta, view, aim = 0, yaw = 0, eye = null, pull = 1) {
      chasing = false
      pressing = false
      barrelled = null
      const { position, target } = want(stance, nodeY, rise, view, aim, yaw, eye, pull)
      // The look above the subject: a snap has no old view to ease from, and
      // the scope, bolted to the hand, has none at all.
      lookToward(RIG[view].look, delta, delta === null || !snapped || view === 'scope')
      // The scope SNAPS. Easing a first-person view is motion sickness: the
      // whole point of it is that the barrel and the frame are the same thing.
      if (delta === null || !snapped || view === 'scope') {
        at.copy(position)
        snapped = true
      } else if (wait <= 0) {
        at.lerp(position, 1 - Math.exp(-6 * delta))
      }
      camera.position.copy(at)
      rattle(delta)
      aimWithLook(target)
    },
    watch(point, delta = null) {
      chasing = false
      pressing = false
      barrelled = null
      above = restingLook(NO_LOOK)
      // Mode 1 in full: the position is left alone — `at` is not touched, so
      // whatever view the throw was made from is still standing there and the
      // next `follow` carries on from it — and only the aim moves.
      //
      // **Except when the subject comes at the lens.** `[play]`, and the exe
      // has no answer of its own (`NEAR_KEEP`): a body thrown at a camera that
      // never moves would end up inside it, so the one thing this mode does
      // with its position is RISE. It never comes back down here — the next
      // `follow` eases it home, which is the mode's own "carry on from where
      // it stands".
      const look = new THREE.Vector3(point.x, -point.y, -point.z)
      keepClear(at, look)
      camera.position.copy(at)
      rattle(delta)
      camera.lookAt(look)
    },
    seat(eye, look, delta) {
      chasing = false
      pressing = false
      barrelled = null
      above = restingLook(NO_LOOK)
      at.set(eye.x, -eye.y, -eye.z)
      snapped = true
      camera.position.copy(at)
      // The shake runs in every mode (0x49FEB0, after the handler).
      rattle(delta)
      camera.lookAt(new THREE.Vector3(look.x, -look.y, -look.z))
    },
    pursue(point, heading, delta) {
      pressing = false
      barrelled = null
      above = restingLook(NO_LOOK)
      // Where the camera stands round the thing, and how far. `bearing` runs
      // from the SUBJECT out to the camera, which is the sense `0x44E620` is
      // called in (0x4a3e04); the flight's own heading is where the camera
      // wants to be BEHIND, hence the half turn.
      const away = Math.atan2(at.x - point.x, -at.z - point.z)
      const separation = Math.hypot(at.x - point.x, -at.z - point.z)
      // The mode is ENTERED where the camera already stands — the setup arm
      // stamps its position and its distance and moves nothing (0x49f912).
      if (!chasing) {
        chasing = true
        orbiting = false
        bearing = away
        radius = separation
        room = 1
        // Seeded on the subject, the way the setter's own setup arm seeds the
        // smoothing memory (0x49fcfe). It LAGS from the next frame on; what
        // it must not do is start somewhere else and lurch.
        aim.set(point.x, -point.y, -point.z)
      }
      if (!orbiting) {
        // Phase one: swing round to behind the flight, a third of what is left
        // each frame, and stop being told what to do the moment it is there.
        const gap = wrapAngle(heading + Math.PI - bearing)
        bearing = wrapAngle(bearing + gap * FLIGHT_TURN)
        if (Math.abs(gap) <= FLIGHT_LOCKED) {
          orbiting = true
          origin = bearing
          radius = separation
          // The widening starts where the lock leaves the camera, so it is a
          // drift out of the ride and never a step into it.
          room = 1
        }
      } else {
        // …and phase two rides round, one way, held inside its window.
        bearing = wrapAngle(bearing - FLIGHT_ORBIT * (delta ?? 0))
        const swung = wrapAngle(bearing - origin)
        if (Math.abs(swung) > FLIGHT_SWING) bearing = origin + Math.sign(swung) * FLIGHT_SWING
        radius = Math.min(FLIGHT_FAR, Math.max(radius, separation * FLIGHT_CLOSE))
        // …and gives the throw its room while it does (FLIGHT_ROOM).
        room += (FLIGHT_ROOM - room) * (1 - Math.exp(-FLIGHT_ROOM_RATE * (delta ?? 0)))
      }
      // Only the ORBIT is widened: in the swing phase the reach IS the live
      // separation, and multiplying that would measure the next frame from a
      // camera this one had already pushed out — the distance would run away.
      const reach = orbiting ? radius * room : separation
      const position = new THREE.Vector3(
        point.x + Math.sin(bearing) * reach,
        -point.y + reach * Math.tan(elevationOf(FLIGHT_CEILING)),
        -(point.z + Math.cos(bearing) * reach)
      )
      // The common tail still holds it off the ground — mode 0x12 is the one
      // view exempt from that and this is not it.
      position.y = Math.max(position.y, -query.surface(position.x, -position.z) + CLEARANCE)
      const eye = new THREE.Vector3(point.x, -point.y, -point.z)
      // **AND THE AIM CHASES, IT DOES NOT LOCK** (`AIM_CHASE`): a third of the
      // way to the flight on the flat each frame, a sixth of the way toward a
      // height that is a third up from the GROUND under it. So the grenade
      // rides above the middle of the frame on the way up.
      const ground = -query.surface(point.x, -point.z)
      const flat = 1 - Math.exp(-AIM_CHASE * (delta ?? 0))
      const rise = 1 - Math.exp(-AIM_RISE * (delta ?? 0))
      aim.x += (eye.x - aim.x) * flat
      aim.z += (eye.z - aim.z) * flat
      aim.y += (ground + (eye.y - ground) * AIM_LIFT - aim.y) * rise
      // The lens is kept off the SUBJECT and not off the aim: the point of
      // that rule is not to end up inside the thing being watched.
      keepClear(position, eye)
      // …and the flight is kept IN FRAME (`FRAME_KEEP`): the elevation the
      // lens would take to the aim against the elevation to the flight, and
      // the aim lifted or lowered until the two are within the band.
      const toAim = Math.hypot(aim.x - position.x, aim.z - position.z)
      const toEye = Math.hypot(eye.x - position.x, eye.z - position.z)
      if (toAim > 1 && toEye > 1) {
        const limit = frameLimit(camera.fov)
        const eyeUp = Math.atan2(eye.y - position.y, toEye)
        const aimUp = Math.atan2(aim.y - position.y, toAim)
        if (eyeUp - aimUp > limit) aim.y = position.y + toAim * Math.tan(eyeUp - limit)
        else if (aimUp - eyeUp > limit) aim.y = position.y + toAim * Math.tan(eyeUp + limit)
      }
      at.copy(position)
      snapped = true
      camera.position.copy(at)
      rattle(delta)
      camera.lookAt(aim)
    },
    ride(point, heading, delta) {
      chasing = false
      pressing = false
      barrelled = null
      // Mode 0's look, 0x46 above the crate (0x49FCF8), eased from the old
      // mode's (0x49F78C..0x49F790); the turn's mode 4 hands it the camera.
      lookToward(CHASE_LOOK, delta, delta === null || !snapped)
      // Swing round whatever is in the way. THE REMAKE'S OWN — the original
      // has no line-of-sight test anywhere in its camera code, which was
      // checked (lib/game/sightline.ts says where) — and play asked for it
      // because watching a grenade through a wall is no use.
      const seen = blocked
        ? clearHeading(point, heading, BACK, LIFT, blocked)
        : heading
      const target = new THREE.Vector3(point.x, -point.y, -point.z)
      const position = new THREE.Vector3(
        point.x - Math.sin(seen) * BACK,
        -point.y + LIFT,
        -(point.z - Math.cos(seen) * BACK)
      )
      // The ground still has a say: a bullet skimming a slope must not put the
      // camera inside it.
      const floor = -query.surface(position.x, -position.z) + CLEARANCE
      position.y = Math.max(position.y, floor)
      keepClear(position, target)
      if (delta === null || !snapped) {
        at.copy(position)
        snapped = true
      } else {
        at.lerp(position, 1 - Math.exp(-6 * delta))
      }
      camera.position.copy(at)
      rattle(delta)
      aimWithLook(target)
    },
    press(point, heading, inside, delta) {
      chasing = false
      barrelled = null
      above = restingLook(NO_LOOK)
      // The press view's own frame is the game's ground plane with height UP;
      // the scene's is three's, z the game's negated (the root's half turn).
      const look: Spot = { x: point.x, y: -point.y, z: point.z }
      const ground = (x: number, z: number): number => -query.surface(x, z)
      const next = (from: Spot, frames: number): Spot =>
        pressEase(from, pressSpot(from, look, heading, ground, inside), frames)
      let eye: Spot = { x: at.x, y: at.y, z: -at.z }
      if (delta === null || !snapped) {
        // Nowhere to glide from — a new pig, a warp: put it where the glide
        // would come to rest.
        eye = { x: look.x, y: look.y, z: look.z - 1 }
        for (let frame = 0; frame < 200; frame++) {
          const moved = next(eye, 1)
          if (moved.x === eye.x && moved.y === eye.y && moved.z === eye.z) break
          eye = moved
        }
        tilt = 0
      } else {
        if (!pressing) {
          // The look above the pig the old view left: the angle between where
          // the lens points now and the pig, kept and faded.
          const forward = camera.getWorldDirection(new THREE.Vector3())
          const flat = Math.hypot(look.x - at.x, look.z + at.z)
          tilt = Math.asin(forward.y) - Math.atan2(look.y - at.y, flat)
        }
        const frames = delta / FRAME_SECONDS
        eye = next(eye, frames)
        tilt = pressLookFades(tilt, frames)
      }
      pressing = true
      at.set(eye.x, eye.y, -eye.z)
      snapped = true
      camera.position.copy(at)
      rattle(delta)
      // Aimed at the pig, with what is left of the old view's look above it.
      const flat = Math.hypot(look.x - at.x, look.z + at.z)
      const target = new THREE.Vector3(
        look.x,
        at.y + flat * Math.tan(Math.atan2(look.y - at.y, flat) + tilt),
        -look.z
      )
      camera.lookAt(target)
    },
    barrel(hinge, heading, aim, delta) {
      chasing = false
      pressing = false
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
      camera.position.copy(at)
      // The shake runs in every mode (0x49FEB0, after the handler).
      rattle(delta)
      const pitch = (barrelled.pitch / 4096) * 2 * Math.PI
      const reach = 1000
      // Forward is (sin h, cos h) in the game's ground plane.
      camera.lookAt(
        new THREE.Vector3(
          at.x + Math.sin(barrelled.heading) * Math.cos(pitch) * reach,
          at.y + Math.sin(pitch) * reach,
          at.z - Math.cos(barrelled.heading) * Math.cos(pitch) * reach
        )
      )
    },
    target(pose, delta) {
      chasing = false
      pressing = false
      barrelled = null
      above = restingLook(NO_LOOK)
      // The view's frame is the game's ground plane with height UP; three's
      // z is the game's negated. Its yaw is the exe's, forward `(cos a, sin a)`
      // on the ground, and its pitch the angle above level, in 4096ths.
      at.set(pose.camera.x, pose.camera.y, -pose.camera.z)
      snapped = true
      camera.position.copy(at)
      // The shake runs in every mode (0x49FEB0, after the handler).
      rattle(delta)
      const yaw = (pose.yaw * 2 * Math.PI) / 4096
      const pitch = (pose.pitch * 2 * Math.PI) / 4096
      const reach = 1000
      camera.lookAt(
        new THREE.Vector3(
          at.x + Math.cos(yaw) * Math.cos(pitch) * reach,
          at.y + Math.sin(pitch) * reach,
          at.z - Math.sin(yaw) * Math.cos(pitch) * reach
        )
      )
    },
    /**
     * A BANG at `at` (game space): shake the lens by what the exe would
     * (`SHAKE_REACH`). The loudest one wins — a second blast inside the first
     * one's ring does not add to it, which is the exe's own write rather than
     * an accumulation.
     */
    shake(at) {
      const d = Math.hypot(
        camera.position.x - at.x,
        camera.position.y + at.y,
        camera.position.z + at.z
      )
      const fall = Math.min((d * d) / SHAKE_FALL, SHAKE_TOP)
      const amp = (SHAKE_TOP - fall) / 100
      if (amp > shaking) shaking = amp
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
      chasing = false
      pressing = false
      barrelled = null
    }
  }
}
