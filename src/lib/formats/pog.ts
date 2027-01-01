// POG object placement reader (docs/formats.md). Pure, like the rest of
// src/lib/formats: it takes bytes.
//
// A map's `<NAME>.POG` lists everything standing ON the ground — trees,
// crates, bridges, pillboxes, the training ground's dummies — plus the pig
// spawn markers. Layout, verified across all 61 shipped files: a u16 count,
// `count` records of 94 bytes, then a trailing u16 that is 0 everywhere
// (GENMUD alone carries a 1 and six bytes of an unused second section).
//
// A record is two 16-byte NUL-padded names followed by 31 s16 fields. The
// first name is the model's base name in the map's own `<NAME>.MAD`, so a
// record and its geometry are paired by NAME rather than by any index. The
// second name is "NULL" in all 6322 shipped records.
//
// The `*_ME` names are the exception that proves the pairing: they are the
// only ones with no model in the map archive (631 GR_ME, 62 HV_ME, …), and
// their `type` runs 0..16 — the pig CLASS list. They are spawn markers, and
// the pig model comes from Chars/ as it always did.

/** What a record hands over when a pig collects it. */
export interface Contents {
  /**
   * Weapon id, or null on a health crate. The ids run 1..70 across the
   * shipped maps, which is the shape of the weapon list `gtext` holds from
   * index 96 (None, Trotter, Knife, Bayonet, …).
   */
  weapon: number | null
  /** Rounds for a weapon; health points for a health crate (20, 50, 100). */
  amount: number
}

/** A placed object, one POG record. */
export interface MapObject {
  /** Base name of the model in the map's .MAD (no extension). */
  name: string
  /** The record's own 1-based place in the file. */
  id: number
  /** Object type. On a `*_ME` spawn marker this is the pig class. */
  type: number
  /** World x, the game's own convention. */
  x: number
  /** ELEVATION, up-positive — the same space the PMG's heights are in, so
   * an engine working in the game's Y-down world negates it. It is the
   * model's ORIGIN, not its feet: every type sits a fixed amount above the
   * ground (a TREEG by 352, a CRATE1 by 96), which is that model's own
   * centre. */
  y: number
  /** World z: the file's own z, stored as it is. The file's z is the
   * world's, now that the map is no longer mirrored (`formats/pmg.ts`,
   * `TerrainBlock.z`); see `modelRotationY` below, and `objectFromFields`,
   * which stores it unchanged. */
  z: number
  /** Yaw about the vertical, radians, from the file's 4096ths of a turn. */
  yaw: number
  /** The other two stored angles, radians. Both are ~0 on every shipped
   * object — pitch is 0 or 4095 (a 4096th short of a full turn) and roll is
   * 0 everywhere — so nothing yet says which axis is which. */
  pitch: number
  roll: number
  /**
   * Which collision shape the object gets, 0..3 — the exe switches on it
   * through a four-entry jump table at 0x4AAFE0, reading it at 0x4a6236
   * alongside the three extents and passing all four to 0x4AA830.
   *
   * - **0, a BOX.** Each extent is halved (`sar eax,1` ×3 at 0x4aa8d7) into
   *   a half-extent vector and handed to 0x4125C0, then the body's mass
   *   properties are set from the same numbers.
   * - **1, NO box.** Only the mass properties (0x405650). The 94 records
   *   that carry it are every bridge and step piece and nothing else, so
   *   those are not obstacles in the collision world at all.
   * - **2 and 3** exist in the table — 2 sets a single float, the shape of
   *   a radius — and no shipped map uses either.
   */
  shape: number
  /** Collision box, full extents in world units. Stored as three counts of
   * 128 in the order (z, y, x) — measured: over 622 models whose x and z
   * extents differ, that order matches the model's own bounding box 272
   * times against 10 for (x, y, z). It is a COLLIDER, not the art: a tree's
   * is its trunk. An unseparated 90° yaw between model and box space would
   * look the same, since extents are unsigned. */
  box: { x: number; y: number; z: number }
  /**
   * Bitfield, both halves decoded.
   *
   * The HIGH byte is the side, one bit each — 0x100 through 0x2000, six of
   * them for the game's six nations, and how the spawn markers divide into
   * squads (lib/game/spawns.ts).
   *
   * The LOW byte is which games the record exists in. The loader
   * (0x4a58cb) drops the object unless bit 5 is set AND the bit for the
   * player count is: it clamps the count to 4, shifts the byte right by
   * count − 1 and tests bit 0. So bits 0..3 are one-, two-, three- and
   * four-player games — see `existsForPlayers`.
   *
   * Bit 6 of that same low byte is the PARACHUTE — see `parachutesIn`.
   */
  flags: number
  /**
   * What is written in the record for a pig to have, or null where nothing
   * is.
   *
   * Field 14 is a KIND tag, not a flag — the exe branches on 0, 1, 7, 13
   * and 19 at 0x4a624a, and CAMP alone uses 0, 19, 20, 21, 22 and 23. The
   * value 19 is the one that means "hands something over": 409 of CRATE1's
   * 411, 127 of CRATE2's 129, and a handful of SIGN and PROPOINT besides.
   * Field 15's HIGH byte is then the weapon, 0xFF on the health crates,
   * and field 16 the count.
   *
   * Field 15's LOW byte is NOT padding and is not decoded: CAMP's crates
   * carry 0, 3, 4, 5, 6 and 7 in it, health crates included. Read it off
   * `fields[15]` if it turns out to matter.
   *
   * A pickup with nothing written in it is a pickup all the same
   * (lib/game/obstacles.ts, `isPickup`), and a crate then hands over a roll
   * (lib/game/crateRoll.ts): every CRATE4, two CRATE1s and two CRATE2s.
   */
  contents: Contents | null
  /**
   * What a crate the LOAD makes holds, no file having a record of it: a
   * generated level's (lib/game/generated/crates.ts). Its skill is a skill id as
   * it stands, where a record's is a crate byte (`contents`). Absent on every
   * record of a file.
   */
  made?: { skill: number; amount: number }
  /** All 31 s16 fields exactly as stored, for the ones still undecoded. */
  fields: Int16Array
}

const NAME_SIZE = 16
export const FIELD_COUNT = 31
export const POG_RECORD_SIZE = NAME_SIZE * 2 + FIELD_COUNT * 2

/** The collision shape kinds field 11 selects (exe jump table 0x4AAFE0). */
export const SHAPE_BOX = 0
/** A bridge, ramp, step or roof piece: the arm at 0x4AA99A, which turns the
 * tilted kinds with their box's angle (lib/game/ramps.ts; objects/pog-format.md
 * § Field 11). */
export const SHAPE_PIECE = 1

/** Full circle, in the units the game stores angles in. */
const TURN = 4096
/** Field 14's value on every record that carries something. */
const CARRIES = 19
/** The weapon byte's "no weapon, this is health" value. */
const NO_WEAPON = 0xff

/**
 * The stored yaw as a rotation about the vertical: `yaw − π/2`.
 *
 * The half turn is CAMP's iron gate, which is the strongest witness on the
 * map: two records of the SAME model, 1280 apart along z (exactly its own
 * length) at yaws 1024 and 3072. On `yaw + π/2` both leaves stood half a
 * turn out, and because the two are one model the pair reads as having
 * swapped sides. Note that the SIGN cannot be tested on them — 90° and 270°
 * give the same rotation either way round — so this is the quarter turn
 * moving, not the sign.
 *
 * What it costs: CAMP's yaw-0 training dummy then faces AWAY from the green
 * path. That test is not evidence any more — after the map was un-mirrored
 * it was recalculated from the mirror hypothesis rather than re-measured,
 * so it confirms my own reasoning and not the data. Watch it in play.
 *
 * The quarter turn is measured — CAMP's yaw-0 training dummy only faces the
 * green path it is shot from at a quarter turn, the same one the pig's own
 * art needs (`objects/notes.md`).
 *
 * This was `−yaw − π/2`, which is exactly this angle NEGATED, and the
 * negation was the world being mirrored: a reflection in z turns every
 * facing `(x, z)` into `(x, −z)`, which is the turn about the vertical
 * running backwards. Fitting objects to a mirrored map therefore bought a
 * mirrored angle to match, and with the map the right way round
 * (`formats/pmg.ts`, `TerrainBlock.z`) both come back. The dummy still
 * faces its path and the bridge still forms one walkway, because the path
 * and the ditch mirrored with them.
 *
 * Every record but a vehicle and a pickup is turned by this. A vehicle's
 * constructor turns by the yaw NEGATED instead (0x499C76), a pickup's by the yaw
 * with no quarter off (0x46444D), and EVERYTHING that turns a record goes
 * through `lib/game/recordTurn.ts`, which picks between the three:
 * the art in `three/props.ts` and the collision box in
 * `lib/game/obstacles.ts`. They
 * were once two expressions of the same rule, and the box spent a while
 * turned differently from the model it belongs to — which reads in play as
 * an invisible wall a stride away from the gate that owns it.
 */
export const modelRotationY = (yaw: number): number => yaw - Math.PI / 2

const weaponOf = (packed: number): number | null => {
  const weapon = (packed >> 8) & 0xff
  return weapon === NO_WEAPON ? null : weapon
}
/**
 * Collision box extents are counts of this, in WORLD units.
 *
 * The extents match a model's own bounding box exactly on anything boxy
 * (`objects/notes.md`) — but in the model's units, and a
 * model is drawn at half size (`lib/game/scale.ts`). So the count's world
 * value is 64, not the 128 a 1:1 reading gave it. Both fit the archive
 * identically; what separates them is the ½ the engine scales every body
 * by. A pig's marker says 5×5×5 — 320 units, against a grunt model 651
 * tall halved to 325.
 */
export const BOX_UNIT = 64

const readName = (data: Uint8Array, offset: number): string => {
  let name = ''
  for (let i = 0; i < NAME_SIZE; i++) {
    const byte = data[offset + i]
    if (byte === 0) break
    name += String.fromCharCode(byte)
  }
  return name
}

/** The flags bit that has to be set for a record to be placed at all. */
const PLACED = 0x20
/** The most players the loader distinguishes; it clamps to this. */
export const MOST_PLAYERS = 4

/**
 * Whether a record is in a game of this many players — the loader's own
 * test at 0x4a58cb, and what makes BOOM's ten markers on one side into
 * five: SN_ME snipers for the one-player campaign, GR_ME grunts for
 * everything else, standing on the very same spots.
 */
export function existsForPlayers(object: MapObject, players: number): boolean {
  const low = object.flags & 0xff
  if ((low & PLACED) === 0) return false
  return (low >> (Math.min(players, MOST_PLAYERS) - 1)) % 2 === 1
}

/** Bit 6 of the flags' low byte: on a spawn marker its pig DROPS IN under a
 * canopy (`parachutesIn`), on any other record the piece is FIXED
 * (`isFixed`). */
const BIT_6 = 0x40

/**
 * Whether this record's pig parachutes into the level instead of standing
 * on its marker from the first frame.
 *
 * The object loader saves the bit per marker (exe 0x4a5f11,
 * `mov al,[esi+3Ah]; shr al,6; and al,1`) and its closing pass over the pigs
 * it built (0x4a676e) lifts the flagged ones 3072–3583 units above their own
 * marker before handing them to `Pig::StartParachuting`.
 *
 * On the campaign maps it picks out exactly one side of five — the player's,
 * with the enemy already on the ground when the level opens — and the
 * skirmish arenas set it on all four sides or on none. It is per MARKER
 * rather than per side, and four maps use that: GUNS lands 4 of 5, LIBERATE
 * 3 of 5, MEDIX 2 of 6, RIDGE 1 of 5.
 *
 * Only the spawn-marker branch of the loader reads it so (record types
 * 0x1C5..0x1D0, gated at 0x4a5ce1); on the 315 ordinary records that carry
 * it the same bit is the FIXED bit, `isFixed`.
 *
 * Full derivation and the proof over all 61 shipped maps:
 * `parachute/notes.md`.
 */
export const parachutesIn = (object: MapObject): boolean =>
  (object.flags & BIT_6) !== 0

/**
 * **Whether the map marks this record FIXED** — the same bit 6 of field 13's
 * low byte, which the loader copies into the object's `[obj+0x28]` for every
 * record that does not build a pig (0x4A6162..0x4A616A; a pig gets 0 at
 * 0x4A614C). A breakable with it takes no damage (lib/game/pieceDamage.ts),
 * and the wake and the nudge refuse it (`objects/fixed-bit.md`). On the
 * shipped maps 315 records carry it: 307 breakables, most of them bridges, on
 * 35 maps, six PROPOINT, one CRATE1 and TWIN's PILLBOX (`objects/fixed-bit.py`).
 */
export const isFixed = (object: MapObject): boolean =>
  (object.flags & BIT_6) !== 0

/**
 * One record out of its two halves: the model's name and the 31 fields as
 * stored. What `parsePog` does to every record of a file, and what a map
 * built in code (lib/game/provingGround.ts) does to the fields it writes —
 * so a built record and a read one are decoded by the same lines.
 */
export function objectFromFields(name: string, fields: Int16Array): MapObject {
  const angle = (units: number): number => (units / TURN) * Math.PI * 2
  return {
    name,
    id: fields[3],
    type: fields[7],
    x: fields[0],
    y: fields[1],
    // Stored as-is: the file's z IS the world's, now that the map is no
    // longer mirrored. See `modelRotationY` above.
    z: fields[2],
    pitch: angle(fields[4]),
    yaw: angle(fields[5]),
    roll: angle(fields[6]),
    shape: fields[11],
    box: { x: fields[10] * BOX_UNIT, y: fields[9] * BOX_UNIT, z: fields[8] * BOX_UNIT },
    flags: fields[13],
    contents: fields[14] === CARRIES ? { weapon: weaponOf(fields[15]), amount: fields[16] } : null,
    fields
  }
}

export function parsePog(data: Uint8Array): MapObject[] {
  if (data.byteLength < 2) throw new Error(`POG is ${data.byteLength} bytes, too short for a count`)
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const count = view.getUint16(0, true)
  const end = 2 + count * POG_RECORD_SIZE
  if (end > data.byteLength) {
    throw new Error(`POG says ${count} objects (${end} bytes), file has ${data.byteLength}`)
  }

  const objects: MapObject[] = []
  for (let i = 0; i < count; i++) {
    const base = 2 + i * POG_RECORD_SIZE
    const fields = new Int16Array(FIELD_COUNT)
    for (let f = 0; f < FIELD_COUNT; f++) fields[f] = view.getInt16(base + NAME_SIZE * 2 + f * 2, true)
    objects.push(objectFromFields(readName(data, base), fields))
  }
  return objects
}
