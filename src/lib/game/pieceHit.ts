// A PROJECTILE'S TOUCH ON A PIECE OF SCENERY: what a gun's round and a fire-rain
// droplet do to the breakable they end on.
//
// `[exe]` `Projectile::OnHit` hands a body of any class but the pig, the
// projectile and the effect its row's damage whole, through the body's own
// TakeDamage (0x43832D; `damage/dummy.md` § What reaches it in the disasm
// repo). The breakable's is 0x48D990, lib/game/pieceDamage.ts; this takes the
// points off the piece in the battle's list and says what came of it.
//
// Pure.

import type { Emit } from './events'
import { PieceHit, takeDamage } from './pieceDamage'
import type { Target } from './targets'

/**
 * Take `points` off the piece at `at` of `standing`, and off the list if that
 * broke it. A fixed piece refuses the touch before its number is made
 * (0x48D999), and so does any piece a hit of nothing (0x48D9A9). `rings` is
 * whether a piece of metal is heard.
 */
export function hitPiece(standing: Target[], at: number, points: number, rings: boolean, emit: Emit): void {
  const piece = standing[at]
  const hit = takeDamage(piece, points)
  if (hit === PieceHit.Refused) return
  emit({ kind: 'damaged', at: piece, amount: points, structure: piece.printsHit, metal: rings && piece.metal })
  if (hit !== PieceHit.Broke) return
  standing.splice(at, 1)
  emit({ kind: 'broke', target: piece.id, at: { x: piece.x, y: piece.y, z: piece.z }, bog: piece.bog })
}
