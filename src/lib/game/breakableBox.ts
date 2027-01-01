// THE BOX A BREAKABLE IS BUILT WITH — what the constructor 0x48D000 gives a
// piece by its kind before anything else sizes it (`objects/breakable-box.md`,
// the switch at 0x48D2CB: the bytes 0x48D638, the arms 0x48D5B8).
//
// A piece the map places is resized to its record's extents straight after
// (the loader's 0x4A6245), so this box matters only for a piece made during
// the battle, which keeps it: HIDE's decoy (0x47D2F6, lib/game/hide.ts) and a
// dead pig's boots (0x468634, lib/game/corpses.ts). The table holds the models
// the decoy can be (`DISGUISE_MODELS`), the boots, and nothing else.
//
// Pure data.

/** The box's three sides, along its own x, y and z: what each model's arm hands
 * `Object::MakeCollider` 0x4AA830, the x pushed first. The half-extents
 * `[shape+0x20]`, `[shape+0x24]`, `[shape+0x28]` are their halves. */
export const BUILT_SIDES: ReadonlyMap<string, readonly [number, number, number]> = new Map<
  string,
  readonly [number, number, number]
>([
  ['CRATE4', [0xc0, 0xc0, 0x100]], // kind 14, arm 0x48D307
  ['BUSH1', [0xc0, 0x140, 0xc0]], // kind 76, arm 0x48D32F
  ['BUSH2', [0x1c0, 0x1c0, 0x1c0]], // kind 77, arm 0x48D31B
  ['BUSH3', [0xc0, 0x140, 0xc0]], // kind 78, arm 0x48D32F
  ['TREEB', [0xc0, 0x200, 0xc0]], // kind 81, arm 0x48D354
  ['TREEG', [0xc0, 0x2c0, 0xc0]], // kind 82, arm 0x48D368
  ['TREEP', [0xc0, 0x5c0, 0xc0]], // kind 83, arm 0x48D37C
  ['TREEPA', [0x80, 0x580, 0x80]], // kind 84, arm 0x48D402
  ['TREEW', [0x100, 0x380, 0x100]], // kind 85, arm 0x48D390
  ['CACTUS', [0x80, 0x140, 0x80]], // kind 86, arm 0x48D3A4
  ['CACT2', [0x40, 0xc0, 0x80]], // kind 87, arm 0x48D3B8
  ['BOOTS', [0x40, 0x40, 0x80]] // kind 1, arm 0x48D2EA, the call 0x48D2F6
])

/** The half-extents in x and z, `[shape+0x20]` and `[shape+0x28]`, of the box
 * this model is built with. Throws for a model the table does not hold: only
 * a decoy's or the boots' is ever asked. */
export function builtHalves(model: string): [number, number] {
  const sides = builtSides(model)
  return [sides[0] / 2, sides[2] / 2]
}

/** The half-height `[shape+0x24]` of the box this model is built with, the
 * middle side's half: how far over the pig's soles a decoy's centre stands
 * (`weapons/espionage.md` § Where the decoy stands, 0x47D31B..0x47D3A6), and
 * half of what the boots are raised by (`damage/remains.md` § The boots' body).
 * Throws as `builtHalves` does. */
export function builtHalfHeight(model: string): number {
  return builtSides(model)[1] / 2
}

const builtSides = (model: string): readonly [number, number, number] => {
  const sides = BUILT_SIDES.get(model.toUpperCase())
  if (sides === undefined) throw new Error(`no built box for ${model}: neither a model HIDE stands nor the boots`)
  return sides
}
