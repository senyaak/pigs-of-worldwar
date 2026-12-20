// THE PLATES over the pigs: name and health beside a beating heart, in the
// team's colour, with an arrow back to the pig for one that stands beside it.
// When they are up is lib/game/platesUp.ts and where each stands is
// lib/game/plateSpread.ts; this paints them.

import { FRAME_SECONDS } from '../../../../lib/game/ballistics'
import { healthLine } from '../healthLine'
import { BATTLE_STRETCH, loadFont } from '../font'
import type { Font } from '../font'
import { tinted } from '../sprites'
import type { Sprite } from '../sprites'
import type { DashFrame, HudCore, TeamPaint } from './frame'
import { AUTHORED_HEIGHT, LAYOUT, PLATE_FONT } from './layout'
import type { DashState } from './dash'
import { HeartTint, heartTintOf } from '../../../../lib/game/heartTint'
import { PLATE_WIDTH, POINTER_HEIGHT, POINTER_WIDTH, placePlates } from '../../../../lib/game/plateSpread'
import type { PlacedPlate } from '../../../../lib/game/plateSpread'
import { FULLY_IN } from '../../../../lib/game/platesUp'
import type { PigPlate } from '../../contracts/overlay'

/** The bake a plate's heart is drawn in — the plain one until the tinted ones
 * are ready. */
const heartFor = (dash: DashState, tint: HeartTint, plain: Sprite): Sprite => {
  if (tint === HeartTint.Frozen && dash.coldHeart) return dash.coldHeart
  if (tint === HeartTint.Poisoned && dash.sickHeart) return dash.sickHeart
  return plain
}

/**
 * Every whole offset within `radius` screen pixels of a glyph, the centre left
 * out — the outline's own stamp (`LAYOUT.plate.outline`). Built once per radius
 * and kept, because the plate is drawn for every pig on the screen and the set
 * is twenty-four wide at a radius of two.
 */
const rings = new Map<number, readonly (readonly [number, number])[]>()
const aroundBy = (radius: number): readonly (readonly [number, number])[] => {
  const had = rings.get(radius)
  if (had) return had
  const out: [number, number][] = []
  const r = Math.max(1, Math.round(radius))
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx !== 0 || dy !== 0) out.push([dx, dy])
    }
  }
  rings.set(radius, out)
  return out
}

/**
 * The heart's PULSE — play remembers it beating ("и сердечко пульсирует").
 *
 * The RATE is the exe's one read swell, borrowed whole: the lit portrait's
 * angle steps 100 of 4096 a frame (0x41D365, ui/playerScreen.ts uses the same
 * pair), so a beat is about a second and a half. The DEPTH is `[CHECK —
 * remake]` there and stays it here. The pulse is a scale about the heart's own
 * centre — the lines around it are laid out on the resting size, so nothing
 * else on the plate breathes with it.
 */
const PULSE_STEP = (100 / 4096) * Math.PI * 2
const PULSE_DEPTH = 0.12

/** The letters and the arrow in a team's colour, null until they are painted. */
const paintFor = (core: HudCore, colour: readonly [number, number, number]): TeamPaint | null => {
  const { teamPaint, teamLoads, dash } = core
  const key = colour.join(',')
  const had = teamPaint.get(key)
  if (had) return had
  if (!teamLoads.has(key) && dash.white) {
    teamLoads.add(key)
    // No metrics: the battle's letters carry no tracking — the exe's
    // frontend flag is CLEAR in a mission (ui/font.ts, Metrics).
    void Promise.all([
      loadFont(PLATE_FONT, { colour: [colour[0], colour[1], colour[2]], stretch: BATTLE_STRETCH }),
      tinted(dash.white.pointer, [colour[0], colour[1], colour[2]])
    ]).then(([font, pointer]) => {
      teamPaint.set(key, { font, pointer })
    })
  }
  return null
}

export const drawPlates = (core: HudCore, frame: DashFrame, base: Font, heart: Sprite): void => {
  const { dash } = core
  const { context, scale, delta, state, viewWidth } = frame
  const { plate: PLATE } = LAYOUT
  // The beat runs while the plates are hidden too — a heart that
  // restarts from zero every time the plate comes back would visibly
  // hiccup — and it counts the exe's frames the way the portrait's
  // swell does (25 a second, ui/playerScreen.ts).
  dash.heartBeat += (delta / FRAME_SECONDS) * PULSE_STEP
  const line = base.height
  const gap = base.measure(' ')
  const heartSize = {
    width: heart.width * PLATE.heart.scale,
    height: heart.height * PLATE.heart.scale
  }
  /**
   * A line of the plate: the BLACK OUTLINE first, then the letters over it.
   *
   * **Every offset within the radius, not a ring of eight.** A ring alone
   * is right at one pixel and wrong at any more: the eight points become
   * eight spokes with the letter's own edge showing between them, and
   * play asked for a thicker outline rather than a spikier one
   * ("обводка имён слишком тонкая - надо больше"). At two that is
   * twenty-four passes a line, which is why it is built once and kept.
   */
  const letters = (font: Font, text: string, x: number, y: number): void => {
    const off = PLATE.outline
    if (off > 0 && dash.plateOutline) {
      for (const [dx, dy] of aroundBy(off)) dash.plateOutline.draw(context, text, x + dx, y + dy)
    }
    font.draw(context, text, x, y)
  }

  /** The two lines, centred across the plate's box, the second a letter's
   * height under the first (0x45A700, 0x45A800, 0x45A878). */
  const words = (pig: PigPlate, at: PlacedPlate, font: Font): void => {
    const middle = at.x + PLATE_WIDTH / 2
    letters(font, pig.name, Math.round(middle - base.measure(pig.name) / 2), Math.round(at.y))
    const health = healthLine(pig.health, state.strings)
    if (health === null) return
    const wide = (health.heart ? heartSize.width + gap : 0) + base.measure(health.words)
    const left = Math.round(middle - wide / 2)
    const top = Math.round(at.y + line)
    if (!health.heart) {
      letters(font, health.words, left, top)
      return
    }
    // The BEAT: a swell about the heart's own centre. The line is laid
    // out on the resting size, so the letters beside it hold still.
    const swell = 1 + PULSE_DEPTH * Math.sin(dash.heartBeat)
    const beatWidth = heartSize.width * swell
    const beatHeight = heartSize.height * swell
    context.drawImage(
      heartFor(dash, heartTintOf(pig.frozen, pig.poisoned), heart).image,
      left + (heartSize.width - beatWidth) / 2,
      top + Math.round((line - heartSize.height) / 2) + (heartSize.height - beatHeight) / 2,
      beatWidth,
      beatHeight
    )
    letters(font, health.words, left + heartSize.width + gap, top)
  }

  /** The arrow back to the pig, turned so that its head is toward it. */
  const pointer = ({ x, y, mirrored, flipped }: NonNullable<PlacedPlate['pointer']>, art: Sprite): void => {
    context.save()
    context.translate(x + (mirrored ? POINTER_WIDTH : 0), y + (flipped ? POINTER_HEIGHT : 0))
    context.scale(mirrored ? -1 : 1, flipped ? -1 : 1)
    context.drawImage(art.image, 0, 0, POINTER_WIDTH, POINTER_HEIGHT)
    context.restore()
  }

  const screen = { width: viewWidth, height: AUTHORED_HEIGHT }
  const plated = state.pigs.map((pig) => ({ x: pig.x / scale, y: pig.y / scale, depth: pig.depth }))
  const { level, spread } = state.plates
  const stand = (at: PlacedPlate, pig: PigPlate, full: boolean): void => {
    const paint = paintFor(core, pig.colour)
    context.globalAlpha = full ? 1 : level / FULLY_IN
    words(pig, at, paint?.font ?? base)
    if (!full && at.pointer !== null && level === FULLY_IN && paint) pointer(at.pointer, paint.pointer)
  }
  context.save()
  context.scale(scale, scale)
  // A SWIMMER's own plate, at full strength whatever the rest are and over the
  // pig, with no other there to move it off (0x440D50)…
  for (const [index, pig] of state.pigs.entries()) {
    if (!pig.swimming) continue
    for (const at of placePlates([plated[index]], screen, false)) stand(at, pig, true)
  }
  // …and everybody's, the swimmers' again among them, at the fade.
  if (level > 0) for (const at of placePlates(plated, screen, spread)) stand(at, state.pigs[at.pig], false)
  context.restore()
}
