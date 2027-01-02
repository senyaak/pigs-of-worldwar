// THE PIG MENU — kind 6: record 19 over the campaign's squad, PROMOTE / SWAP
// POSITION / RENAME, and record 32 over a MULTI-PLAYER side's, RENAME / SWAP
// POSITION (`frontend/pig-menu.md`).
//
// It is an OVERLAY, not a screen: the squad screen stays up and DIMS behind it
// (120 → 80 at 4 a tick in the exe) while the `swap` plaque — a sign on two
// posts — springs up from below the screen. Read end to end 2026-08-18
// (`frontend/notes.md`): the plaque at x 180 riding `2·scaleY` of one spring
// cell, the `swap01..03` medallion sliding 16 px a widget-frame down the rows
// and blinking script 1006 at rest, and the three words on their own boxes,
// which do NOT ride the box — they stand while the plaque rises under them.
//
// The PROMOTE row carries the pig's own price — fetext 71 + the `vp` token
// icon and the cost off the tree, or `-` for a HERO, which has no way up. The
// medallion is the whole highlight: the rows never change colour.
//
// This module owns the box's motion and its choices; what a choice DOES to
// the save is the composition root's (`main.ts` → `lib/game/promotion.ts`),
// handed in as answers so the menu knows which sound to make and whether to
// stay open.

import { BLINK_1006, widget } from './frames'
import { launch, spring, still } from './springs'
import type { SpriteSet } from './sprites'
import type { Font } from './font'
import { SILENT, type Bank } from '../audio/bank'
import { feText } from './barScreen'
import { promotionsFrom } from '../../../lib/game/ranks'

/** What a row of the menu does. */
export enum PigMenuChoice {
  Promote,
  Swap,
  Rename
}
/** A record of the kind: its rows, top to bottom, each a fetext id. The titles
 * are blank and the exe draws none. */
export type PigMenuRecord = readonly { text: number; does: PigMenuChoice }[]
/** Record 19, the campaign's. */
export const SQUAD_PIG_MENU: PigMenuRecord = [
  { text: 71, does: PigMenuChoice.Promote },
  { text: 72, does: PigMenuChoice.Swap },
  { text: 73, does: PigMenuChoice.Rename }
]
/** Record 32, a MULTI-PLAYER side's (0x42BC83..0x42BCE5 picks it). */
export const SIDE_PIG_MENU: PigMenuRecord = [
  { text: 125, does: PigMenuChoice.Rename },
  { text: 126, does: PigMenuChoice.Swap }
]

/** What answering PROMOTE did — decided by the composition root, which holds
 * the save. `cost` rides `promoted` for the coins that fall off the board. */
export type PromoteResult =
  | { kind: 'none' }
  | { kind: 'refused' }
  | { kind: 'promoted'; cost: number }
  | { kind: 'career' }

/**
 * The box's y — `[0x512960]`, parked at 500 below the screen, sprung to 0 and
 * launched back (0x41FD30 / 0x41FE20). Everything but the words rides
 * `2·scaleY` of it.
 */
const PARKED = 500
const ENTER_SPRING = { gain: 12, damping: 20, cap: 40 }
const LEAVE_LAUNCH = { accel: 14, cap: 70 }

/** The plaque: `swap` rows 0..245 at x 180, resting y 260. (The arm's third
 * blit — the same rows 212..245 a plaque-height lower — is dead art, below
 * the screen in every reachable state, and is not drawn.) */
const PLAQUE = { x: 180, y: 260, rows: 245 }

/** The medallion: x 230, y 347 + 16 a widget-frame, the frame walked to
 * 2·selected one step a tick — so a move slides it in two visible steps. */
const MEDALLION = { x: 230, y: 347, step: 16 }

/** The words' boxes, folded to pixels (kind 6's item boxes 32..34). */
const BOXES = [
  { x: 232, y: 357, width: 206 },
  { x: 232, y: 389, width: 206 },
  { x: 232, y: 422, width: 206 }
]

/** Between the PROMOTE words, the token icon and the price. `[CHECK — remake]`
 * — the exe composes `"  /0/S %d"` and its icon gap is the markup writer's. */
const PRICE_GAP = 6

/** Script 1006 on the medallion — `swap02`/`swap03` five ticks a side. Each
 * step of its walk but the last asks the shade for `swap01`, the dim one
 * (0x41F88F), and the last starts the script again (0x41F870). */
const MEDALLION_BLINK = BLINK_1006
const SHADES = ['swap01', 'swap02', 'swap03']

/** The click of the medallion arriving on a row — the builder's own
 * (0x41F863), the same `click1` at 60 the menu dial makes. */
const ARRIVE = { name: 'CLICK1', gain: 0.6 }
/** Opening and every close — kind 6's arrive (60) and leave (100) sounds. */
const STEAM = 'STEAM1'
/** The promotion paid (80), and the refusal (100). */
const PROMO = { name: 'PROMO', gain: 0.8 }
const CRUNCH = { name: 'CRUNCH', gain: 1.0 }
/** CAREER PATH (kind 13) arriving — `hiss2` at 100. */
const HISS = { name: 'HISS2', gain: 1.0 }

export interface PigMenu {
  /** Open over the squad, always on its first row — `[+0x0C]=0`, the exe's reset. */
  open(slot: number, rank: number): void
  /** Gone at once, no leave and no handler — the squad screen re-entering. */
  reset(): void
  /** 'closed' is not on screen at all; the squad routes input here otherwise. */
  state(): 'arriving' | 'here' | 'leaving' | 'closed'
  /** What a select answers (`SelectAnswer`, input/controller.ts). */
  handle(action: string): boolean
  tick(): void
  draw(context: CanvasRenderingContext2D, sprites: SpriteSet, plain: Font): void
  use(bank: Bank): void
  /** The e2e window: the rows, PROMOTE's price on its own. */
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  /** The rows as mouse boxes, for the squad screen's own hit test
   * (ui/mouseRows.ts) — the words stand still, so the boxes do too. Empty
   * until the plaque is at rest: nothing half-arrived is clicked. */
  rows(): { x: number; y: number; width: number; height: number }[]
}

/** What PROMOTE needs of the screen under a menu that has the row. */
export interface PigPromotion {
  promote: (slot: number) => PromoteResult
  /** A promotion was paid — the squad drops a coin a point off its board. */
  onSpent: (cost: number) => void
  /** GRUNT's four ways: the menu has left and CAREER PATH takes its place. */
  onCareer: (slot: number) => void
}

export function initPigMenu(record: PigMenuRecord, handlers: {
  /** The menu has left on SWAP POSITION: the squad arms the second pick. */
  onSwap: (slot: number) => void
  /** The menu has left on RENAME: the name entry opens. */
  onRename: (slot: number) => void
  /** Null under a record with no PROMOTE. */
  promotion: PigPromotion | null
}): PigMenu {
  /** Each row and the box it stands in. */
  const rows = record.map((row, at) => ({ ...row, box: BOXES[at] }))
  let bank: Bank = SILENT
  let slot = 0
  let rank = 0
  let selection = 0
  let phase: 'arriving' | 'here' | 'leaving' | 'closed' = 'closed'
  let after: (() => void) | null = null
  const y = still(PARKED)
  /** Widget 16 — the medallion's row, in frames of 8 raw = 16 px. */
  const row = widget(0)
  /** Widget 17 — its shade: dimming on the slide, the blink at rest. */
  const shade = widget(1)

  /** What the lit pig's promotion costs, or null for a HERO. All the menu
   * needs for its own row is the number — the decision is the handler's. */
  const price = (): number | null => {
    const ways = promotionsFrom(rank)
    return ways.length > 0 ? Math.min(...ways.map((way) => way.cost)) : null
  }

  const close = (then: (() => void) | null): void => {
    phase = 'leaving'
    after = then
    bank.play(STEAM, { gain: 1.0 })
  }

  const choose = (): boolean => {
    const { does } = record[selection]
    const { promotion } = handlers
    if (does === PigMenuChoice.Promote && promotion !== null) {
      const result = promotion.promote(slot)
      if (result.kind === 'refused') bank.play(CRUNCH.name, { gain: CRUNCH.gain })
      else if (result.kind === 'promoted') {
        bank.play(PROMO.name, { gain: PROMO.gain })
        promotion.onSpent(result.cost)
        close(null)
      } else if (result.kind === 'career') {
        bank.play(HISS.name, { gain: HISS.gain })
        close(() => promotion.onCareer(slot))
      }
      // 'none' — a HERO: the exe's arm falls through to nothing at all, and
      // the select still answers its action. The one that answers nothing is a
      // GRUNT too poor for its four ways, whose action is taken back
      // (0x42BE7A); a pig with one way too dear keeps it (0x42BDDE → 0x42C095).
      return result.kind !== 'refused' || promotionsFrom(rank).length === 1
    }
    if (does === PigMenuChoice.Swap) {
      // The action's own steam over the close's, the exe's double.
      bank.play(STEAM, { gain: 1.0 })
      close(() => handlers.onSwap(slot))
      // Action 8 answers nothing (0x42C829): the steam is all of it.
      return false
    }
    bank.play(HISS.name, { gain: HISS.gain })
    close(() => handlers.onRename(slot))
    return true
  }

  const step = (by: number): void => {
    selection = (selection + by + record.length) % record.length
    row.goTo(2 * selection)
  }

  /** The plaque's furniture — the medallion and the words — kept a
   * function of its own so a refusal to draw part of a frame can never take
   * the rest with it (CLAUDE.md's bare-return trap). */
  const furniture = (
    context: CanvasRenderingContext2D,
    sprites: SpriteSet,
    plain: Font,
    ride: number
  ): void => {
    const medallion = sprites.get(SHADES[shade.frame()] ?? SHADES[0])
    context.drawImage(
      medallion.image,
      MEDALLION.x,
      MEDALLION.y + MEDALLION.step * row.frame() + ride
    )

    // The words stand still — they do not ride the box. All of them wear the
    // plain shade; the medallion is the highlight.
    rows.forEach(({ text, does, box }) => {
      const label = feText(text)
      if (does === PigMenuChoice.Promote) {
        const cost = price()
        const tail = cost === null ? '-' : String(cost)
        const icon = cost === null ? null : sprites.get('vp')
        const width =
          plain.measure(label) +
          PRICE_GAP * 2 +
          (icon ? icon.width + PRICE_GAP : 0) +
          plain.measure(tail)
        let x = Math.round(box.x + (box.width - width) / 2)
        plain.draw(context, label, x, box.y)
        x += plain.measure(label) + PRICE_GAP * 2
        if (icon) {
          context.drawImage(icon.image, x, box.y - 2)
          x += icon.width + PRICE_GAP
        }
        plain.draw(context, tail, x, box.y)
        return
      }
      plain.draw(
        context,
        label,
        Math.round(box.x + (box.width - plain.measure(label)) / 2),
        box.y
      )
    })
  }

  return {
    open(pig, pigRank) {
      slot = pig
      rank = pigRank
      selection = 0
      y.value = PARKED
      y.velocity = 0
      phase = 'arriving'
      after = null
      row.set(0)
      shade.play(MEDALLION_BLINK)
      // The open is `steam1` at 60 (0x4200D8); the click that asked for it is
      // the squad screen's own.
      bank.play(STEAM, { gain: 0.6 })
    },
    reset() {
      phase = 'closed'
      after = null
    },
    state: () => phase,
    handle(action) {
      if (phase === 'closed' || phase === 'leaving') return false
      if (action === 'menuUp') step(-1)
      else if (action === 'menuDown') step(1)
      else if (action === 'menuSelect') return choose()
      else if (action === 'menuBack' || action === 'menuEscape') close(null)
      return false
    },
    tick() {
      if (phase === 'arriving') {
        if (spring(y, 0, ENTER_SPRING)) phase = 'here'
      } else if (phase === 'leaving') {
        if (launch(y, PARKED, LEAVE_LAUNCH)) {
          phase = 'closed'
          const go = after
          after = null
          if (go) go()
        }
      }
      const stood = row.frame()
      if (row.tick()) {
        shade.play(MEDALLION_BLINK)
        bank.play(ARRIVE.name, { gain: ARRIVE.gain })
      } else if (row.frame() !== stood) shade.goTo(0)
      shade.tick()
    },
    draw(context, sprites, plain) {
      if (phase === 'closed') return
      // The exe's own fold: everything but the words rides 2·scaleY(y).
      const ride = 2 * Math.trunc((y.value * 480) / 820)

      const plaque = sprites.get('swap')
      context.drawImage(
        plaque.image,
        0, 0, plaque.width, PLAQUE.rows,
        PLAQUE.x, PLAQUE.y + ride, plaque.width, PLAQUE.rows
      )

      furniture(context, sprites, plain, ride)
    },
    use(it) {
      bank = it
    },
    selected: () => selection,
    rows: () =>
      phase === 'here'
        ? rows.map(({ box }) => ({ x: box.x, y: box.y - 6, width: box.width, height: 30 }))
        : [],
    labels: () => record.map((row) => feText(row.text)),
    values: () => {
      const cost = price()
      return record.map((row) => (row.does === PigMenuChoice.Promote ? (cost === null ? '-' : String(cost)) : null))
    },
    flipping: () => phase !== 'here'
  }
}
