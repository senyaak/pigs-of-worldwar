# The particle memory: where an effect's particles lie, and what they find there

Every effect's particles, and a cloud's records, lie in one block of 81,920 bytes
(`effects/memory.md` in the disasm repo, 0x486950, 0x486AB0, 0x4873C0). The memory is
`lib/game/effectMemory.ts`, the array in it `lib/game/particleSlots.ts`, and who asks for
one `lib/game/effectList.ts`. The slots the effects themselves live in are
[effect-pool.md](effect-pool.md).

- `[exe]` **An effect asks for all its particles at once, 40 bytes each, whatever it lays**
  (0x4880D5): one for a blast's own effect or a ring, thirty for a jet, a hundred and
  twenty for a jetpack's (the count table, 0x487D34..0x488088). A cloud, a hoof's puff and
  a charge's fuse ask for records besides, 20 bytes each (0x489289, 0x48C0A0). An array
  goes into the first gap from the start that is longer than it: one of its very length
  will not do (0x4869CC..0x4869DB). `unit/effectMemory.spec.ts`.
- `[exe]` **With no place for an array the new effect shows none of it, and the oldest
  effect loses its own.** The oldest that is not a kept one is stripped of its particles
  and its cloud there and then (0x4873C0), its ring is not drawn any more either
  (0x489C4B..0x489C54), and it goes after its next update. The room it
  leaves is not looked at: the search goes on from where it stood, so it fails all four
  times (0x486A18..0x486A3A), and it is the next effect that has the room. The new effect
  is made all the same, holds its slot, and goes after its own next update (0x48A5AA); a
  cloud with no place for its records rolls none of them (0x48C0A5..0x48C0B4). An original
  defect ([exe-fixes.md](exe-fixes.md)). `unit/effectMemory.spec.ts` fills the memory for it.
- `[measured]` **No scene is known to fill it.** Fifty effects have 1,638 bytes each before
  they do, and only a splash (2,000), a flame thrower's trail (2,400), a jetpack's two
  (4,800 and 3,600) and the chimney smoke 0x3A (2,400; 0x488059, 0x48800C) ask for more. The
  highest byte used in a scene that can be played was 59,240, a flame thrower fired over
  water, and 71,880 in one that cannot, blasts, splashes, streamers and markers thrown
  without end over twelve kept flames. The chimneys are in none of these, being not built
  ([#928](https://github.com/senyaak/pigs-of-worldwar/issues/928)). Their smoke is kept and
  lasts all battle, but no shipped map has a prop that makes 0x3A, and only ROAD and EYRIE
  have one of the smaller kind 0x3B (1,600): by sum, not measured, 60,840 and 73,480. That
  is no proof that no scene fills it: a cloud built in its own parent's slot
  asks for 22,800 at once ([effect-pool.md](effect-pool.md)) and none of these scenes had
  one. The scenes and their figures are in `effects/memory.md` § How full it gets.
- `[exe]` **It is never cleared, and one effect in particular shows it: the one made in the
  slot a swamp death's thrower of streamers has left.** The thrower, effect 0x03, ends
  marked (0x48838B), and the Init of the next effect in its slot reads the mark before it
  writes it (0x488104, 0x48816C): it does not reset its particles and starts with the
  thrower's count of one. An original defect ([exe-fixes.md](exe-fixes.md)). What comes of
  it is what lies where its array is placed (`effects/pool.md` § `[+0xA0]`):
  - particles that are out, what most effects leave: it plays as it should and is never
    over, and stands unseen in its slot until the pool takes that;
  - memory nothing has used: an effect of one particle, a ring, a cloud or a blast's own,
    is as it should be; any other finds no slot for its particles, shows nothing, and is
    never over;
  - a burst over particles that are out shows one puff fewer, and is never over either;
  - particles still up when their effect was deleted: they are seen again, where they were
    and as old as they were, and each that goes out counts against the new effect, which
    is over that much sooner.

  In a quiet battle the effect is the death's own second cloud, the near-black one: the
  first death's is as it should be, a later one's can stand unseen or be cut short. Any pig
  hurt, breathing or steaming in the frame after the streamers has the slot instead, and
  its puff may not show. `unit/effectLeftovers.spec.ts`.
- `[exe]` **The other field a slot hands on is never seen**: the combat flag `[+0x6C]`,
  which only effect 0x03 leaves unwritten, does nothing in any case found
  (`effects/pool.md` § `[+0x6C]`), and is not built.
- `[gap]` **The memory starts empty in every battle.** The exe carries it over from one
  battle to the next, as it does the order of the free slots, so a battle's first swamp
  death can already meet an older battle's particles. Here two machines in one battle have
  to start alike, and one of them may have played another battle before.
- `[gap]` **A particle that runs past its array is counted and not laid anywhere.** The
  exe's search for a free one has no end (0x48A890) and writes over whatever lies behind
  the array; what that does was not read (`effects/pool.md` § Still open;
  [pigs-disasm#1061](https://github.com/senyaak/pigs-disasm/issues/1061)).
- `[gap]` **Two cases that end or break the exe do neither here.** An effect stripped by a
  child of its own in its own update goes on with no array and reads from address 0
  (0x48A6AB..0x48A6AE); here it is over. A fuse with no place for its records writes
  through the null pointer (0x48B880); here it does not burn. Both need a full memory
  ([exe-fixes.md](exe-fixes.md)).
- `[gap]` **Only what an array of particles can show is kept of the contents**: a particle
  for every 40 bytes, and of a cloud's records every second one, with no colour. A night
  hoof's leftover records need them all
  ([#763](https://github.com/senyaak/pigs-of-worldwar/issues/763)).
- `[gap]` **The effects not built yet ask for nothing**
  ([#1695](https://github.com/senyaak/pigs-of-worldwar/issues/1695),
  [#1696](https://github.com/senyaak/pigs-of-worldwar/issues/1696),
  [#1697](https://github.com/senyaak/pigs-of-worldwar/issues/1697),
  [#928](https://github.com/senyaak/pigs-of-worldwar/issues/928)), so an array can lie
  lower here than in the exe, and what it finds there can differ.
