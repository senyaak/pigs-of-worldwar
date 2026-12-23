# A pig's slots: their order and the cap at 99

- `[exe]` **The slots lie in rising skill order.** The exe re-sorts them
  (0x468F80, `skills/shockwave-held.md`) at seven places and no other
  (`skills/slot-resort.md`): a kit copied in, at the battle's start (0x466D10)
  and at a respawn (0x46748A); a new slot from a crate (0x4657CE); a slot spent
  to nothing (0x4697CC, and 0x47BDDE for the healing hands); a theft, on the
  thief whether the loot stacked, took a slot or vanished (0x47C652), and on the
  victim (0x47C6A9). A slot's byte +8 (`Slot.gained`) goes with it
  (0x46906D..0x469070). `resort` in `lib/game/inventory.ts`, called from `give`,
  `spend`, `outfit` (`lib/game/kits.ts`) and the theft
  (`lib/game/pickpocket.ts`).
- `[exe]` **A re-sort cuts an amount above 99 to 99** (0x469060..0x469067). A
  crate that adds to a slot already held re-sorts nothing, so that slot may hold
  more until the pig's next re-sort.
- `[exe]` **Who reads the order**: the theft's roll picks by place
  (0x47C4F6..0x47C504, `lib/game/pickpocket.ts`), the death spill takes the
  first four marked slots ([remains.md](remains.md)), the computer lists its
  deeds slot by slot (`lib/game/lister.ts`) and finds what a crate gave it by the
  first slot that changed (`lib/game/crateGain.ts`). The skill menu lists the
  slots in this order; the exe's own passes over them are not built yet
  ([vehicles/magazine-and-eject.md](vehicles/magazine-and-eject.md) § Not built
  yet, #407).

Specs `unit/inventory.spec.ts`, `unit/pickpocket.spec.ts`,
`unit/crateGain.spec.ts`; on the screen, `e2e/002/skill-menu.spec.ts`.
