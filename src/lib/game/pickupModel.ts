// WHICH RECORDS ARE PICKUPS, by the model they are drawn as.
//
// `[exe]` The loader makes a pickup of every record of the names 20 to 25 of its
// table, whatever it holds (0x4A5B40..0x4A5B4C), and its kind `[obj+0x80]` is the
// name less 0x14 (0x4641D8, `skills/crate-makers.md`, `objects/pickup-box.md`).
//
// Pure, and it asks nothing of any other module.

/** The pickups, by the model that names their kind. */
export enum PickupModel {
  /** kind 0, a skill crate */
  Crate = 'CRATE1',
  /** kind 1, health */
  Health = 'CRATE2',
  /** kind 2, a skill crate */
  Crate4 = 'CRATE4',
  /** kind 3, the medal */
  Medal = 'PROPOINT',
  /** kinds 4 and 5, the drums */
  Drum = 'DRUM',
  Drum2 = 'DRUM2'
}

/** The models a pickup is drawn as, upper case — what the scene looks for. */
export const PICKUP_MODELS: ReadonlySet<string> = new Set(Object.values(PickupModel))

/** The pickup model a drawn record's name is, or null for anything else. */
export const pickupModelOf = (name: string): PickupModel | null => {
  const wanted = name.toUpperCase()
  return Object.values(PickupModel).find((model) => model === wanted) ?? null
}
