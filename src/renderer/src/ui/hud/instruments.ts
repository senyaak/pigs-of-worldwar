// THE BRASS: the clock, and the power gauge with its lens. The dial with the
// weapon slot beside it is hud/dial.ts.

import type { DashFrame, HudCore } from './frame'
import { AUTHORED_HEIGHT, LAYOUT } from './layout'

// The clock, bottom right, and the seconds in its two windows. Over 99
// it pins at 99: the gauge has room for two digits and no more.
export const drawClock = (core: HudCore, frame: DashFrame): void => {
  const { dash } = core
  const { viewWidth, state, art, blit } = frame
  const { clock: CLOCK } = LAYOUT
  const clockX = viewWidth - CLOCK.width - CLOCK.margin.right
  const clockY = AUTHORED_HEIGHT - CLOCK.height - CLOCK.margin.bottom
  blit(art.get('clock01'), clockX, clockY)
  blit(art.get('clock02'), clockX + 64, clockY)
  blit(art.get('clock03'), clockX, clockY + 28)
  blit(art.get('clock04'), clockX + 64, clockY + 28)
  const shown = Math.min(99, Math.max(0, Math.ceil(state.seconds)))
  blit(dash.digits[Math.floor(shown / 10)], clockX + CLOCK.digits.x, clockY + CLOCK.digits.y)
  blit(dash.digits[shown % 10], clockX + CLOCK.digits.x + CLOCK.digits.step, clockY + CLOCK.digits.y)
}

// The POWER GAUGE, centred along the bottom, and up for as long as
// something in hand has one. Five tiles WHOLE — index 0 is the TIM's
// transparent colour, so their black is a hole — and then the SLIDER
// running along them, which is what the gauge actually is: `powg1` moves,
// nothing fills.
export const drawGauge = (core: HudCore, frame: DashFrame): void => {
  const { viewWidth, state, art, blit } = frame
  const { gauge: GAUGE } = LAYOUT
  if (state.charge !== null) {
    const gaugeX = Math.round((viewWidth - GAUGE.width) / 2)
    const gaugeY = AUTHORED_HEIGHT - GAUGE.height - GAUGE.margin.bottom
    for (let tile = 0; tile < 5; tile++) blit(art.get(`newpow${tile + 3}`), gaugeX + tile * 64, gaugeY)
    // …and the pair that sits above its left end.
    blit(art.get('newpow1'), gaugeX + GAUGE.cap.x, gaugeY + GAUGE.cap.y)
    blit(art.get('newpow2'), gaugeX + GAUGE.cap.x + 64, gaugeY + GAUGE.cap.y)
    const along = Math.min(1, Math.max(0, state.charge))
    const track = GAUGE.track
    const marker = GAUGE.slider.art
    const travel = track.to - track.from - marker.width + 1
    blit(
      art.get('powg1'),
      gaugeX + track.from - marker.x + travel * along,
      gaugeY + track.y
    )
    // …and the LENS at its left end, before the scale's own zero: the whole
    // `pcpie4`, or nothing — the exe has no half state (`library/lens.md`;
    // ui/battle/lines.ts `lensFor` for which skills light it).
    if (state.lens !== null) blit(art.get('pcpie4'), gaugeX + GAUGE.lens.x, gaugeY + GAUGE.lens.y)
  }
}
