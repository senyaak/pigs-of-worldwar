// THE ACTING MACHINE'S INPUT, AS RECORDS: one a step, three to a message, each
// message carrying the last fifteen; the flush at the end of a turn; and the
// receiver's reckoning of what it missed (`frontend/network-messages.md`
// § The send and `frontend/network-battle-sync.md` § The acting side's input,
// in the disasm repo).
//
// What a record CARRIES is the remake's (docs/netplay.md § The battle): the
// exe's holds the input word, the analogue dword and the battle clock, the
// remake's whatever one frame of the acting machine's battle needs to be run
// again elsewhere. How records are numbered, slotted, sent and taken back in is
// the exe's, and so are its two defects: the flush restarts the slot index
// while the numbers run on, and a receiver that missed the flush then replays
// stale records (docs/facts/exe-fixes.md).
//
// Pure: the sender's and the receiver's state, and what each step of either
// does to it.

/** The payload's ring: the slot index counts 0..14 and wraps
 * (0x461211..0x461229). */
export const RECORD_SLOTS = 15

/** One message in three goes out: the count runs 0, 1, 2 and wraps, and the
 * record that brings it back to 0 is sent (0x4611B9..0x4611CB, 0x461283..0x4612A3). */
export const RECORDS_A_MESSAGE = 3

/** The first number a battle's records carry: 0x461920 sets `[net+0x4A4]` to 1
 * (0x461980) and every sender's last number to 0 (0x46193A..0x461954). */
export const FIRST_SEQUENCE = 1

/** One record: its number, its sender's place in the players, and what it
 * carries (0x4611D8..0x46120E). */
export interface InputRecord<P> {
  sequence: number
  position: number
  entry: P
}

/** What a type 4 or 5 carries: the fifteen slots, and which holds the newest
 * (`+0x28`, 0x4611D5). */
export interface RecordBlock<P> {
  newest: number
  slots: (InputRecord<P> | null)[]
}

/** The sending machine's records. */
export interface RecordSender<P> {
  /** The slot the next record goes into, `[0x51D7A0]`. */
  slot: number
  /** Records since the last message went out, `[0x51D7A4]`. */
  count: number
  /** The next record's number, `[net+0x4A4]`. */
  sequence: number
  slots: (InputRecord<P> | null)[]
}

export const freshSender = <P>(): RecordSender<P> => ({
  slot: 0,
  count: 0,
  sequence: FIRST_SEQUENCE,
  slots: Array.from({ length: RECORD_SLOTS }, () => null)
})

const blockOf = <P>(sender: RecordSender<P>, newest: number): RecordBlock<P> => ({
  newest,
  slots: sender.slots.map((one) => (one === null ? null : { ...one }))
})

/**
 * One record put in (the send's type 4 arm, 0x4611B9..0x46122B): the count
 * goes up, the record takes the slot with the next number and the sender's
 * position, and the slot index moves on. Answers the block to send when the
 * count came back to 0, else null: the message is held back
 * (0x461283..0x4612A3).
 */
export function putRecord<P>(sender: RecordSender<P>, position: number, entry: P): RecordBlock<P> | null {
  sender.count = (sender.count + 1) % RECORDS_A_MESSAGE
  const at = sender.slot
  sender.slots[at] = { sequence: sender.sequence, position, entry }
  sender.sequence++
  sender.slot = (sender.slot + 1) % RECORD_SLOTS
  return sender.count === 0 ? blockOf(sender, at) : null
}

/**
 * The flush, type 5, which `Game::NextTurn` sends when the turn that ends was
 * this machine's (0x48F4C9): with records held back, the block as it stands
 * goes out, the newest still named (0x461169..0x46118C). Then the count and
 * the slot index both go back to 0 (0x46118F..0x461195) while the numbers run
 * on, which is the defect.
 *
 * `keepSlot` is the patch (`flushSlot`, lib/game/patches.ts): the count goes
 * back to 0 and the slot index runs on, so consecutive numbers stay in
 * consecutive slots, which is what the receiver's reckoning assumes.
 */
export function flushRecords<P>(sender: RecordSender<P>, keepSlot: boolean): RecordBlock<P> | null {
  const held = sender.count === 0 ? null : blockOf(sender, (sender.slot + RECORD_SLOTS - 1) % RECORD_SLOTS)
  sender.count = 0
  if (!keepSlot) sender.slot = 0
  return held
}

/** Whose turn it is, as the receiver asks: no game or no acting side at all,
 * a side played at another machine (kind 1, `army/team-kind.md`), or any
 * other. */
export enum Acting {
  Nobody,
  Remote,
  Other
}

/** What a block does at the receiver: the records to put in the ring of the
 * side at the sender's position, in order, the sender's last number after
 * them, and whether the acting side is taken as departed. */
export interface Taken<P> {
  position: number
  push: InputRecord<P>[]
  last: number
  departed: boolean
}

/**
 * The receiver, 0x4614F0 (read whole to 0x461636). `last` is the number last
 * kept from the newest record's sender (`[net+0x30C + 4·position]`).
 *
 * - With nobody acting, nothing (0x461523..0x461533).
 * - The newest is the one expected: put in only while the acting side is
 *   another machine's, and only then is its number kept
 *   (0x4615F8..0x46161C).
 * - Records were missed: the expected one's slot is reckoned as the newest's
 *   less the difference of the numbers, plus 15 when that is negative
 *   (0x461544..0x46154F). Still negative, more than fifteen missed: the acting
 *   side is taken as departed (0x461557..0x46155A). Older than expected, a
 *   repeat: dropped (0x461567). Otherwise every slot from the reckoned one is
 *   put in, whoever acts, each one's number kept, until the next expected
 *   number passes the newest's; coming round to the reckoned slot again takes
 *   the acting side as departed (0x46156F..0x4615DF). The reckoning assumes
 *   consecutive numbers in consecutive slots: after a flush that was missed,
 *   the slots before the newest hold records of the batch before it, and
 *   they go in first.
 */
export function takeRecords<P>(block: RecordBlock<P>, last: number, acting: Acting): Taken<P> {
  const newest = block.slots[block.newest]
  if (newest === null) return { position: -1, push: [], last, departed: false }
  const position = newest.position
  const expected = last + 1
  const nothing: Taken<P> = { position, push: [], last, departed: false }
  if (acting === Acting.Nobody) return nothing
  if (expected === newest.sequence) {
    if (acting !== Acting.Remote) return nothing
    return { position, push: [newest], last: newest.sequence, departed: false }
  }
  let start = expected - newest.sequence + block.newest
  if (start < 0) start += RECORD_SLOTS
  if (start < 0) return { ...nothing, departed: true }
  if (expected > newest.sequence) return nothing
  const push: InputRecord<P>[] = []
  let kept = last
  let at = start
  for (;;) {
    const record = block.slots[at]
    // A slot nothing was ever written to holds zeroes in the exe's block:
    // number 0, which ends nothing, so the loop goes on to the next. The exe
    // puts its zero word in; the remake has no record there to put in.
    const sequence = record === null ? 0 : record.sequence
    if (record !== null) push.push(record)
    kept = sequence
    at = (at + 1) % RECORD_SLOTS
    if (at === start) return { position, push, last: kept, departed: true }
    if (kept + 1 > newest.sequence) return { position, push, last: kept, departed: false }
  }
}
