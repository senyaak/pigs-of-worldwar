// THE DEBRIEF — the end-of-mission page, and it is the ORIGINAL's now: not a
// frontend record but the battle's own 640×480 screen (0x4845E0), drawn from
// the loose BMPs in `Language/Tims/debrief/` with gtext's words
// (`debrief/notes.md` in the disasm repo, read 2026-08-17).
//
// Five rows, always, each carrying a FACE — the pig's own of the nine, its
// WOUNDED twin if it went down but gets up, `r_i_p` if it is gone for good,
// the plain face for a pig that never took the field (ui/debriefRows.ts) —
// with the team's uniform laid over the living, the name under, and the class
// badge(s) under that. The right column is MISSION RESULTS over the verdict:
// LEVEL COMPLETE with its token, SURVIVAL BONUS with a token or the word
// NONE, SPECIAL BONUS with the level's own tokens greyed where unearned — or,
// lost, the single line MISSION FAILED! over the `pigbkpc2` backdrop, which
// is the whole failure screen.
//
// What is OURS: the exe pays with SPACE and offers no menu — a loss simply
// sets the same level up again — while ours asks CONTINUE or RETRY in
// gtext's own words (181/193), because a player unhappy with a WIN may take
// the field again too (`[play]`, `campaign.ts` holds the un-written result).
// The tokens are the exe's own: `chars\propoint.mad` spinning as a 3D object
// in the page's own camera and light (`debrief/token.md`, three/tokenScene.ts).
// The two fonts are BIG and GameChars where the exe builds its own gtext pair
// (0x480D10, unread which files — `[CHECK — remake]`).

import { SCREEN } from './barScreen'
import { byId } from './dom'
import { loadFont } from './font'
import type { Font } from './font'
import { controller } from '../input/controller'
import { trackRows } from './mouseRows'
import { loadDebriefSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { advanceSpin, startSpin, tokenPlaces } from './debriefTokens'
import { createTokenScene } from '../three/tokenScene'
import type { TokenScene } from '../three/tokenScene'
import { skinOf } from '../../../lib/game/nations'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { fallenCount } from '../../../lib/game/roster'
import { RowFace, debriefRows } from './debriefRows'
import type { SaveGame } from '../../../lib/game/save'
import type { Pig } from '../../../lib/game/roster'
import type { Pig as BattlePig } from '../../../lib/game/game'
import { specialsWon, survivalBonus } from '../../../lib/game/save'
import { bonusPoints, fieldedAt } from '../../../lib/game/missions'
import { careerOf, stepOf } from '../../../lib/game/ranks'
import { reportFailure } from '../failures/report'

/** gtext: the page's own words — the same ids the exe prints (0x484B90 on). */
const RESULTS_TEXT = 187
const FAILED_TEXT = 188
const COMPLETE_TEXT = 190
const SURVIVAL_TEXT = 191
const SPECIAL_TEXT = 192
const NONE_TEXT = 96

/** The faces: `Facepc1..9` by identity, `facepcw1..9` wounded, `r_i_p` gone. */
const FACES = Array.from({ length: 9 }, (_, i) => `Facepc${i + 1}`)
const WOUNDED = Array.from({ length: 9 }, (_, i) => `facepcw${i + 1}`)
const RIP = 'r_i_p'

/** The class badges, by career, and the two pips a step wears. */
const BADGE: Record<string, string> = {
  heavy: 'pcHeavy',
  espionage: 'pcSniper',
  engineer: 'pcEngine',
  medic: 'pcMedic',
  commando: 'pcCmmndo',
  hero: 'pcLegend'
}
const PIPS = ['pcPip1', 'pcPip2']

/** The uniforms in FILE order — which is SKIN order, so `skinOf` picks one
 * (lib/game/nations.ts). */
const UNIFORMS = ['unifeng', 'unifusa', 'uniffren', 'unifgerm', 'unifruss', 'unifjap', 'uniflard']

const DEBRIEF_ART = [
  'Pigbkpc1', 'Pigbkpc2',
  ...FACES, ...WOUNDED, RIP,
  ...Object.values(BADGE), ...PIPS,
  ...UNIFORMS
]

/**
 * The token — `chars\propoint.mad`, the map's own PROPOINT model, built once
 * (0x482A00) and drawn live over the page each frame (three/tokenScene.ts).
 */
const TOKEN_ARCHIVE = 'Chars/PROPOINT.MAD'
const TOKEN_MODEL = 'propoint'

/**
 * Where everything lands — the exe's own numbers (0x4849A7..0x484D1A): five
 * rows with the portrait pitch 74 and the name pitch 73, which really do
 * differ by one; the right column centred on x 456. The tokens are not here:
 * the exe stands them in world coordinates (ui/debriefTokens.ts). There is
 * nothing here for the two KEYS: the backdrop paints
 * their bar itself, which is why the remake's own CONTINUE/RETRY rows are
 * gone.
 */
const LAYOUT = {
  team: { x: 320, y: 5 },
  rows: {
    // `top` is the ROW's own line, the exe's `y = 0x4D + 0x4A·i` = 77 + 74·i
    // (debrief/notes.md), and the face is drawn at `top − lift`. It used to
    // say 65 — a number that already HAD the lift taken out — so the draw
    // subtracted the 12 twice and every portrait hung 12 px above its gold
    // niche on the backdrop, chewing the frame's crossbar (play: "портреты
    // смещены — надо чтобы как на экране отряда"). At 77 the face's own
    // content (7 px of inner padding) lands on y 72, the niche's top row.
    face: { x: 82, top: 77, pitch: 74, lift: 12 },
    uniform: { x: 86, drop: 8 },
    rip: { x: 94, drop: 12 },
    name: { x: 215, top: 90, pitch: 73 },
    badge: { x: 215, drop: 24 }
  },
  column: {
    x: 456,
    results: 84,
    complete: 140,
    failed: 226,
    survival: 225,
    none: 260,
    special: 305
  }
}

const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

export type DebriefLayout = typeof LAYOUT

const cloneLayout = (): DebriefLayout => ({
  team: { ...LAYOUT.team },
  rows: {
    face: { ...LAYOUT.rows.face },
    uniform: { ...LAYOUT.rows.uniform },
    rip: { ...LAYOUT.rows.rip },
    name: { ...LAYOUT.rows.name },
    badge: { ...LAYOUT.rows.badge }
  },
  column: { ...LAYOUT.column }
})

/** A picture of `Language/Tims/debrief/`, by its file name. */
export type DebriefArt = string

/** What one row of the last paint blitted: the face (or `r_i_p`), the
 * uniform over it (none over `r_i_p`), the name under it. */
export type DebriefRowDrawn = {
  face: DebriefArt
  uniform: DebriefArt | null
  name: Pig['name']
}

export interface DebriefScreen {
  load(): Promise<void>
  leave(): void
  enter(): void
  /** The mission's outcome and the save AS THE MISSION FOUND IT — position
   * still on the played mission, the squad carrying its `fell` marks — and
   * the five pigs' medal tallies, summed signed (`squadTally`,
   * lib/game/medalTally.ts). */
  show(won: boolean, save: SaveGame, tally: BattlePig['medals']): void
  /** Draw the page now with the tokens at `angle`, or with none, and with the
   * five rows or without — a spec's way to read the tokens or the rows off
   * the canvas against the page without them. */
  paintAt(angle: number, tokens: boolean, rows: boolean): void
  /** The rows the last paint blitted, in order (a debug read, not a paint
   * check: the canvas says whether they landed). */
  drawn(): DebriefRowDrawn[]
  layout: DebriefLayout
}

/**
 * The three ways off the page, and the backdrop names all of them: a win is
 * left with CONTINUE or RETRY, a loss with RETRY or EDIT SQUAD.
 */
export function initDebrief(handlers: {
  onContinue: () => void
  onRetry: () => void
  onEditSquad: () => void
}): DebriefScreen {
  const canvas = byId<HTMLCanvasElement>('debrief-screen')
  const layout = cloneLayout()
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let art: SpriteSet | null = null
  /** The PROPOINT tokens' scene — null while the model is not loaded. */
  let tokens: TokenScene | null = null
  /** The page's one angle, zeroed when the page opens (0x4845EE). */
  let spin = startSpin()
  /** The clock's whole milliseconds at the last turn of the spin. */
  let clock = 0
  let big: Font | null = null
  let small: Font | null = null
  let strings: string[] = []
  let loaded = false
  let visible = false

  let won = false
  let save: SaveGame | null = null
  /** The special bonus medals a win is paid: the debrief's signed sum, BAY's
   * free one and the five tallies, a medal taken back one less — the row's
   * `collected` (`specialsWon`, lib/game/save.ts; 0x48488B, 0x484CEB). */
  let earned = 0
  let selection = 0

  const gameText = (index: number): string => strings[index] ?? ''

  /**
   * TWO KEYS, AND THE PAGE ALREADY NAMES THEM. Both are the exe's own: SPACE
   * closes the screen the ordinary way (0x47ED88 stores 0x20), ESCAPE closes
   * it too but makes 0x484EB5 return `won ? 0 : 2` — and a debrief that
   * returns 0 rolls the whole mission back (0x482B95), which is what turns
   * ESCAPE into a REPLAY on a win and SPACE into one on a loss. The four
   * outcomes are exactly the four words painted into the two backdrops. No
   * other key does anything here, RETURN and BACKSPACE included
   * (`debrief/close-keys.md`).
   */
  controller.onAction((action) => {
    if (!visible) return
    if (action === 'menuSelect') {
      if (won) handlers.onContinue()
      else handlers.onRetry()
    } else if (action === 'menuEscape') {
      if (won) handlers.onRetry()
      else handlers.onEditSquad()
    }
  })
  controller.bindKeyboard(() => visible, { Space: 'menuSelect', Escape: 'menuEscape' })
  // **THE MOUSE DRIVES THIS PAGE TOO** (play: "реплей мишн без эвента
  // мышки"). The two "buttons" are words PAINTED INTO the backdrop's key bar
  // — y 438..466 of the 640×480 art, the left word the SPACE action, the
  // right the ESCAPE one (`debrief/notes.md`) — and the remake's own drawn
  // rows were built once and deliberately taken out for doubling them. So
  // the mouse gets two invisible boxes over the bar's halves, firing exactly
  // what the key under each word fires.
  trackRows(
    canvas,
    () =>
      visible
        ? [
            { x: 0, y: 438, width: SCREEN.width / 2, height: 28 },
            { x: SCREEN.width / 2, y: 438, width: SCREEN.width / 2, height: 28 }
          ]
        : [],
    (row) => {
      if (!visible) return
      if (row === 0) (won ? handlers.onContinue : handlers.onRetry)()
      else if (row === 1) (won ? handlers.onRetry : handlers.onEditSquad)()
    }
  )

  const centredAt = (font: Font, text: string, centre: number): number =>
    Math.round(centre - font.measure(text) / 2)

  const write = (
    context: CanvasRenderingContext2D,
    font: Font,
    text: string,
    centre: number,
    y: number
  ): void => font.draw(context, text, centredAt(font, text, centre), y)

  /** The rows the last paint blitted (`drawn`). */
  let rowsDrawn: DebriefRowDrawn[] = []

  const draw = (angle: number, withTokens: boolean, withRows: boolean): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !big || !small || !save) return
    const sprites = art
    const smallFont = small

    // The backdrop says the verdict before a word does (0x484819).
    context.drawImage(sprites.get(won ? 'Pigbkpc1' : 'Pigbkpc2').image, 0, 0)
    write(context, big, save.name, layout.team.x, layout.team.y)

    // FIVE ROWS, ALWAYS, and the fielded count only picks the portrait
    // (ui/debriefRows.ts, 0x484B77, 0x4849C0..0x4849C5): 3 on the first
    // mission, 5 after — a pig past it is on the page with its plain face,
    // uniform, name and badge.
    const uniformName = UNIFORMS[skinOf(save.nation)] ?? UNIFORMS[0]
    const uniform = sprites.get(uniformName)
    rowsDrawn = []
    if (withRows) debriefRows(save.squad, won, fieldedAt(save.position)).forEach(({ pig, face: wears }, i) => {
      const faceTop = layout.rows.face.top + layout.rows.face.pitch * i
      const nameTop = layout.rows.name.top + layout.rows.name.pitch * i
      // The portrait is the slot's `+0x3C`, `faces[state·9 + face]`
      // (`debrief/notes.md`; a Team Lard pig's is its row's).
      const face = pig.face % 9
      if (wears === RowFace.Rip) {
        context.drawImage(
          sprites.get(RIP).image,
          layout.rows.rip.x,
          faceTop - layout.rows.face.lift + layout.rows.rip.drop
        )
        rowsDrawn.push({ face: RIP, uniform: null, name: pig.name })
      } else {
        const picture = wears === RowFace.Plain ? FACES[face] : WOUNDED[face]
        context.drawImage(
          sprites.get(picture).image,
          layout.rows.face.x,
          faceTop - layout.rows.face.lift
        )
        context.drawImage(
          uniform.image,
          layout.rows.uniform.x,
          faceTop - layout.rows.face.lift + layout.rows.uniform.drop
        )
        rowsDrawn.push({ face: picture, uniform: uniformName, name: pig.name })
      }
      write(context, smallFont, pig.name, layout.rows.name.x, nameTop)

      // The badge, or the badge-and-pip pair straddling the same centre
      // (0x484A81/0x484AF7). A GRUNT wears none.
      if (pig.rank !== 0) {
        const badge = sprites.get(BADGE[careerOf(pig.rank)] ?? 'pcHeavy')
        const badgeY = nameTop + layout.rows.badge.drop
        const step = stepOf(pig.rank)
        if (step > 0) {
          const pip = sprites.get(PIPS[step - 1] ?? PIPS[0])
          context.drawImage(
            badge.image,
            Math.round(layout.rows.badge.x - (3 * badge.width) / 4),
            badgeY
          )
          context.drawImage(pip.image, Math.round(layout.rows.badge.x - pip.width / 4), badgeY)
        } else {
          context.drawImage(badge.image, Math.round(layout.rows.badge.x - badge.width / 2), badgeY)
        }
      }
    })

    // The right column (0x484B90..0x484D1A).
    const centre = layout.column.x
    write(context, big, gameText(RESULTS_TEXT), centre, layout.column.results)
    if (!won) {
      // MISSION FAILED! — and that is the whole failure column.
      write(context, big, gameText(FAILED_TEXT), centre, layout.column.failed)
    } else {
      // The page's own count of the fallen, an empty slot among them
      // (`fallenCount`, 0x484879..0x484897). Boot camp never reaches this
      // page (`showsDebrief`, 0x47E61F), so every win drawn here pays its
      // LEVEL COMPLETE token.
      const survived = survivalBonus(save.position, fallenCount(save.squad))
      write(context, small, gameText(COMPLETE_TEXT), centre, layout.column.complete)
      write(context, small, gameText(SURVIVAL_TEXT), centre, layout.column.survival)
      if (!survived) write(context, small, gameText(NONE_TEXT), centre, layout.column.none)
      // SPECIAL BONUS: the level's own tokens, the unearned greyed — and what
      // earns one is a PROMOTION POINT walked into on the field
      // (lib/game/scenery.ts), or BAY's free one, and a medal taken back
      // costs one (`specialsWon`). `bonusPoints` is the exe's
      // own table and is DISPLAY ONLY: the award counts what was actually
      // earned, so a row is as long as the greater of the two and a point
      // that was taken is never left off it.
      const available = Math.max(bonusPoints(save.position), earned)
      if (available > 0) {
        write(context, small, gameText(SPECIAL_TEXT), centre, layout.column.special)
      }
      // The tokens stand in the page's 3D world, the unearned ones of the row
      // see-through, all turned by the page's one angle (ui/debriefTokens.ts).
      if (tokens && withTokens) {
        const places = tokenPlaces({ finishing: true, survival: survived, row: available, earned })
        context.drawImage(tokens.render(places, angle), 0, 0)
      }
    }

    // NOTHING IS DRAWN FOR THE KEYS. The backdrop already paints the bar —
    // `[SPACE] CONTINUE [ESCAPE] RETRY` on the win page, `[SPACE] RETRY
    // [ESCAPE] EDIT SQUAD` on the loss — so a menu of our own put CONTINUE
    // and RETRY on the screen a second time, the selected row landing over
    // the art's own ESCAPE box. Play saw both at once.
  }

  let frame = 0
  let ticked = 0
  const paint = (now: number): void => {
    frame = requestAnimationFrame(paint)
    const due = Math.floor((now - ticked) / TICK_MS)
    if (due <= 0) return
    ticked += Math.min(due, MOST_TICKS) * TICK_MS
    // The spin runs on the wall clock, whole milliseconds, whatever the frame
    // rate (0x484D40..0x484D80).
    const at = Math.floor(now)
    advanceSpin(spin, at - clock)
    clock = at
    draw(spin.angle, true, true)
  }
  const run = (on: boolean): void => {
    if (on && loaded && frame === 0) {
      ticked = performance.now()
      clock = Math.floor(ticked)
      frame = requestAnimationFrame(paint)
    }
    if (!on && frame !== 0) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }

  return {
    async load() {
      if (loaded) return
      try {
        const [sprites, bigFont, smallFont, text] = await Promise.all([
          // The badges and pips ship on a BLACK field, not magenta — punched
          // on black, or a medic's little cross drowns in a 52×24 black
          // plate (play, mission 2: "иконка медика имеет чёрный фон").
          loadDebriefSprites(DEBRIEF_ART, [...Object.values(BADGE), ...PIPS]),
          loadFont('BIG'),
          loadFont('GameChars'),
          window.api.loadGameText('gtext')
        ])
        art = sprites
        big = bigFont
        small = smallFont
        if (text.ok) strings = text.strings
        else reportFailure("loading the debrief's words", text.error)
        // The token: the map's own PROPOINT model, built once.
        const propoint = await window.api.loadModel(TOKEN_ARCHIVE, TOKEN_MODEL)
        if (propoint.ok) {
          tokens = createTokenScene(propoint.model, propoint.textures, SCREEN.width, SCREEN.height)
        } else reportFailure("loading the debrief's token", propoint.error)
      } catch (error) {
        reportFailure('loading the debrief', error)
        return
      }
      loaded = true
      run(visible)
    },
    leave() {
      visible = false
      run(false)
    },
    enter() {
      visible = true
      // Every opening starts the spin over (0x4845EE).
      spin = startSpin()
      draw(spin.angle, true, true)
      run(true)
    },
    show(outcome, state, tally) {
      won = outcome
      save = state
      earned = specialsWon(state.position, tally)
    },
    paintAt(angle, withTokens, withRows) {
      draw(angle, withTokens, withRows)
    },
    drawn() {
      return rowsDrawn
    },
    layout
  }
}
