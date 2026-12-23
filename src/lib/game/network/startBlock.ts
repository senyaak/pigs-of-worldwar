// THE HOST'S START, read off the wire at a joiner.
//
// `[exe]` `frontend/network-lobby.md` § The start: the block is copied over the
// joiner's own as it comes (0x42EBF6..0x42EC00), both machines running the one
// program. Here the other may be another remake, an older one whose start had
// no `level` among them, and its battle would part from this one's: so what
// comes is checked whole, and a block that is none is answered by null, for the
// caller to say so and start nothing.
//
// Pure: what the line held in, a block or null out.

import { LevelSource } from '../generated/launch'
import type { StartLevel } from '../generated/launch'
import { ROW_STATES } from '../generated/customLevel'
import type { CustomStates } from '../generated/customLevel'
import { CODE_LENGTH } from '../generated/levelCode'
import type { StartBlock } from './wire'

/** A shape's fields before any of them is known to be right. */
type Unread<Shape> = Partial<Record<keyof Shape, unknown>>

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

/** Whether every row of CUSTOM LEVEL OPTIONS has a state it can stand on. */
const areStates = (value: unknown): value is CustomStates =>
  Array.isArray(value) &&
  value.length === ROW_STATES.length &&
  value.every((state, row) => Number.isInteger(state) && state >= 0 && state < ROW_STATES[row])

function readLevel(value: unknown): StartLevel | null {
  if (!isObject(value)) return null
  const { source, code, states }: Unread<StartLevel> = value
  if (source !== LevelSource.Listed && source !== LevelSource.Code && source !== LevelSource.Custom) return null
  if (typeof code !== 'string' || code.length > CODE_LENGTH || !areStates(states)) return null
  if (source !== LevelSource.Listed && code === '') return null
  return { source, code, states }
}

/** The block a start's line held, or null when it is none. */
export function readStart(value: unknown): StartBlock | null {
  if (!isObject(value)) return null
  const { map, deathMatch, seed, level }: Unread<StartBlock> = value
  if (typeof map !== 'string' || map === '' || typeof deathMatch !== 'boolean') return null
  if (typeof seed !== 'number' || !Number.isInteger(seed)) return null
  const read = readLevel(level)
  return read === null ? null : { map, deathMatch, seed, level: read }
}
