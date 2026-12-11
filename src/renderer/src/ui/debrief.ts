// THE DEBRIEF — the end-of-mission page, and it is the ORIGINAL's now: not a
// frontend record but the battle's own 640×480 screen (0x4845E0), drawn from
// the loose BMPs in `Language/Tims/debrief/` with gtext's words
// (`debrief/notes.md` in the disasm repo, read 2026-08-17).
//
// The five fielded slots each carry a FACE — the pig's own of the nine, its
// WOUNDED twin if it went down but gets up, `r_i_p` if it is gone for good —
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
import { MENU_BINDINGS } from '../input/actions'
import { trackRows } from './mouseRows'
import { loadDebriefSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { advanceSpin, startSpin, tokenPlaces } from './debriefTokens'
import { createTokenScene } from '../three/tokenScene'
import type { TokenScene } from '../three/tokenScene'
import { skinOf } from '../../../lib/game/nations'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { RETURNING, SQUAD_SIZE, standingCount } from '../../../lib/game/roster'
import type { Pig } from '../../../lib/game/roster'
import type { SaveGame } from '../../../lib/game/save'
import { paysPoints, survivalBonus } from '../../../lib/game/save'
import { bonusPoints, fieldedAt } from '../../../lib/game/missions'
import { DebriefPicture, debriefBadgeOf } from '../../../lib/game/ranks'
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

/** The badge pictures — the six career badges and the two pips — by the
 * number the page's own table gives them (`debriefBadgeOf`, lib/game/ranks.ts). */
const BADGES: Record<DebriefPicture, string> = {
  [DebriefPicture.Heavy]: 'pcHeavy',
  [DebriefPicture.Sniper]: 'pcSniper',
  [DebriefPicture.Engineer]: 'pcEngine',
  [DebriefPicture.Medic]: 'pcMedic',
  [DebriefPicture.Commando]: 'pcCmmndo',
  [DebriefPicture.Legend]: 'pcLegend',
  [DebriefPicture.Pip1]: 'pcPip1',
  [DebriefPicture.Pip2]: 'pcPip2'
}

/** The uniforms in FILE order — which is SKIN order, so `skinOf` picks one
 * (lib/game/nations.ts). */
const UNIFORMS = ['unifeng', 'unifusa', 'uniffren', 'unifgerm', 'unifruss', 'unifjap', 'uniflard']

const DEBRIEF_ART = [
  'Pigbkpc1', 'Pigbkpc2',
  ...FACES, ...WOUNDED, RIP,
  ...Object.values(BADGES),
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

/** A fielded slot's fate — the exe's three states (0x48486F/0x4848CF). */
type Fate = 'stood' | 'returns' | 'gone'

/**
 * The five states, the exe's own arithmetic: on a WIN a downed pig gets up
 * unless more than RETURNING fell and it fell early (`fell < fallen − 2`, the
 * complement of 0x4509F1); on a LOSS every occupied slot is simply down.
 */
function fates(squad: Pig[], won: boolean, fielded: number): Fate[] {
  const fallen = SQUAD_SIZE - standingCount(squad)
  return squad.slice(0, fielded).map((pig) => {
    if (!won) return 'returns'
    if (pig.fell < 0) return 'stood'
    if (fallen > RETURNING && pig.fell < fallen - RETURNING) return 'gone'
    return 'returns'
  })
}

export interface DebriefScreen {
  load(): Promise<void>
  leave(): void
  enter(): void
  /** The mission's outcome and the save AS THE MISSION FOUND IT — position
   * still on the played mission, the squad carrying its `fell` marks. */
  show(won: boolean, save: SaveGame, earned: number): void
  /** Draw the page now with the tokens at `angle`, or with none — a spec's
   * way to read the tokens off the canvas against the page without them. */
  paintAt(angle: number, tokens: boolean): void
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
  /** Promotion points actually picked up on the field this mission. */
  let earned = 0
  let selection = 0

  const gameText = (index: number): string => strings[index] ?? ''

  /**
   * TWO KEYS, AND THE PAGE ALREADY NAMES THEM. Both are the exe's own: SPACE
   * closes the screen the ordinary way (0x47ED88 stores 0x20), ESCAPE closes
   * it too but makes 0x484EB5 return `won ? 0 : 2` — and a debrief that
   * returns 0 rolls the whole mission back (0x482B95), which is what turns
   * ESCAPE into a REPLAY on a win and SPACE into one on a loss. The four
   * outcomes are exactly the four words painted into the two backdrops.
   */
  controller.onAction((action) => {
    if (!visible) return
    if (action === 'menuSelect') {
      if (won) handlers.onContinue()
      else handlers.onRetry()
    } else if (action === 'menuBack') {
      if (won) handlers.onRetry()
      else handlers.onEditSquad()
    }
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)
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

  const draw = (angle: number, withTokens: boolean): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !big || !small || !save) return
    const sprites = art
    const smallFont = small

    // The backdrop says the verdict before a word does (0x484819).
    context.drawImage(sprites.get(won ? 'Pigbkpc1' : 'Pigbkpc2').image, 0, 0)
    write(context, big, save.name, layout.team.x, layout.team.y)

    // ONE ROW PER PIG THAT FOUGHT — `[play]`, and a divergence worth its
    // words. The exe draws five rows always (the loop's bound at 0x484B77 is
    // a literal 5) and calls the fielded count per row (0x4849C0) only to
    // swap the benched pigs' portrait for a plain one — their name and badge
    // still print. But the exe never shows this screen after boot camp at all
    // (0x47E61F sends map 10 straight to EndOfMission), so the screen a
    // player meets after the training ground is the remake's own, and play
    // ruled on it: "должен 1 свин быть показан а не 5". Rows follow the
    // count — 1 on the training ground, 3 on the first mission, 5 after.
    const fielded = fieldedAt(save.position)
    const states = fates(save.squad, won, fielded)
    const uniform = sprites.get(UNIFORMS[skinOf(save.nation)] ?? UNIFORMS[0])
    save.squad.slice(0, fielded).forEach((pig, i) => {
      const state = states[i]
      const faceTop = layout.rows.face.top + layout.rows.face.pitch * i
      const nameTop = layout.rows.name.top + layout.rows.name.pitch * i
      const face = pig.identity % 9
      if (state === 'gone') {
        context.drawImage(
          sprites.get(RIP).image,
          layout.rows.rip.x,
          faceTop - layout.rows.face.lift + layout.rows.rip.drop
        )
      } else {
        const picture = state === 'stood' ? FACES[face] : WOUNDED[face]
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
      }
      write(context, smallFont, pig.name, layout.rows.name.x, nameTop)

      // The class's pictures out of the page's own table (0x4D35C8): none,
      // one centred, or a pair straddling the same centre — the first at
      // x − ¾ of its width, the second at x − ¼ of its own (0x484A81,
      // 0x484AF7, 0x484B25). The second is a pip, or for class 16 the legend
      // again.
      const pictures = debriefBadgeOf(pig.rank).map((picture) => sprites.get(BADGES[picture]))
      const badgeY = nameTop + layout.rows.badge.drop
      const badgeX = layout.rows.badge.x
      if (pictures.length === 1) {
        const [badge] = pictures
        context.drawImage(badge.image, Math.round(badgeX - badge.width / 2), badgeY)
      } else if (pictures.length === 2) {
        const [first, second] = pictures
        context.drawImage(first.image, Math.round(badgeX - (3 * first.width) / 4), badgeY)
        context.drawImage(second.image, Math.round(badgeX - second.width / 4), badgeY)
      }
    })

    // The right column (0x484B90..0x484D1A).
    const centre = layout.column.x
    write(context, big, gameText(RESULTS_TEXT), centre, layout.column.results)
    if (!won) {
      // MISSION FAILED! — and that is the whole failure column.
      write(context, big, gameText(FAILED_TEXT), centre, layout.column.failed)
    } else {
      const losses = SQUAD_SIZE - standingCount(save.squad)
      // A token is drawn only where one is PAID: boot camp is worth zero
      // (`paysPoints`), so it completes its level and earns nothing for it.
      const pays = paysPoints(save.position)
      const survived = pays && survivalBonus(save.position, losses)
      write(context, small, gameText(COMPLETE_TEXT), centre, layout.column.complete)
      write(context, small, gameText(SURVIVAL_TEXT), centre, layout.column.survival)
      if (!survived) write(context, small, gameText(NONE_TEXT), centre, layout.column.none)
      // SPECIAL BONUS: the level's own tokens, the unearned greyed — and what
      // earns one is a PROMOTION POINT walked into on the field
      // (lib/game/scenery.ts). `bonusPoints` is the exe's own table and is
      // DISPLAY ONLY: the award counts what was actually picked up, so a row
      // is as long as the greater of the two and a point that was taken is
      // never left off it.
      const available = Math.max(bonusPoints(save.position), earned)
      if (available > 0) {
        write(context, small, gameText(SPECIAL_TEXT), centre, layout.column.special)
      }
      // The tokens stand in the page's 3D world, the unearned ones of the row
      // see-through, all turned by the page's one angle (ui/debriefTokens.ts).
      if (tokens && withTokens) {
        const places = tokenPlaces({ finishing: pays, survival: survived, row: available, earned })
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
    draw(spin.angle, true)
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
          loadDebriefSprites(DEBRIEF_ART, Object.values(BADGES)),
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
      draw(spin.angle, true)
      run(true)
    },
    show(outcome, state, points) {
      won = outcome
      save = state
      earned = points
    },
    paintAt(angle, withTokens) {
      draw(angle, withTokens)
    },
    layout
  }
}
