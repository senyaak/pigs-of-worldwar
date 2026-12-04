// WHICH CLOUD a gas canister lets go — the effect id its stream and its pop
// spawn, which is also what the cloud's touch does to a pig.
//
// The projectile update's every-5th-frame dispatcher sends each gas kind to an
// arm of its own: kind 26 (24 FREEZE) to 0x436628, spawning effect 0x5D off its
// own row, and kind 28 (26 POISON) to 0x4366d6, spawning 0x5E. The pop is one
// last cloud of the same id. `Pig::OnHitObject` then has an arm per id: 0x5D
// at 0x477919, 0x5E at 0x477b25 (`weapons/gas.md` in the disasm repo, § The
// stream and § FREEZE). 25 MADNESS's 0x5F is not built.
//
// Its own module because both the rows (lib/game/grenade.ts) and the stream
// (lib/game/gas.ts) name it, and the stream imports the rows.

export enum GasCloud {
  /** 24 FREEZE: twenty points flat at the first touch of a throw, and the bit
   * that makes the side miss the pig's next turn (lib/game/freeze.ts). */
  Freeze = 0x5d,
  /** 26 POISON: fifteen flat, and the bit that bites ten a turn
   * (lib/game/poison.ts). */
  Poison = 0x5e
}
