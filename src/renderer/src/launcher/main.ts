// THE LAUNCHER'S PAGE: the box's three lists filled, and its two buttons
// (src/main/launcher.ts; `[exe]` `library/display-mode.md` § The launcher).
//
// It is a standard dialog box of Windows (`DialogBoxParamA`, 0x4812A9), so its
// keys are a dialog's: Tab goes round the controls, the arrows work a list,
// ENTER is Start, the box's default button, unless Quit has the focus, and ESC
// is Quit, whose id is the one a dialog sends for ESC.

import { DETAIL_LABELS, DISPLAY_MODES, modeLabel } from '../../../lib/game/launchSettings'
import type { LaunchSettings, LauncherOffer } from '../../../lib/game/launchSettings'
import { DetailLevel } from '../../../lib/game/detailLevel'
import { byId } from '../ui/dom'

declare global {
  interface Window {
    launcher: {
      offer(): Promise<LauncherOffer>
      start(settings: LaunchSettings): void
      quit(): void
    }
  }
}

const adaptor = byId<HTMLSelectElement>('adaptor')
const mode = byId<HTMLSelectElement>('mode')
const detail = byId<HTMLSelectElement>('detail')
const quit = byId<HTMLButtonElement>('quit')

/** The levels in the list's order, which is also what each is stored as. */
const LEVELS = [DetailLevel.High, DetailLevel.Medium, DetailLevel.Low] as const

const fill = (list: HTMLSelectElement, labels: readonly string[], selected: number): void => {
  list.replaceChildren(...labels.map((label) => new Option(label)))
  list.selectedIndex = selected
}

const { adaptors, settings, picture } = await window.launcher.offer()
fill(adaptor, adaptors, settings.adaptor)
fill(
  mode,
  DISPLAY_MODES.map(modeLabel),
  DISPLAY_MODES.findIndex((one) => one.width === settings.mode.width && one.height === settings.mode.height)
)
fill(
  detail,
  LEVELS.map((level) => DETAIL_LABELS[level]),
  LEVELS.indexOf(settings.detail)
)
if (picture !== null) {
  const image = byId<HTMLImageElement>('picture')
  image.src = picture
  image.hidden = false
}

const start = (): void =>
  window.launcher.start({
    adaptor: adaptor.selectedIndex,
    mode: DISPLAY_MODES[mode.selectedIndex],
    detail: LEVELS[detail.selectedIndex]
  })

const go = byId<HTMLButtonElement>('start')
go.addEventListener('click', start)
// The first of the template's tab stops has the focus when the box comes up.
go.focus()
quit.addEventListener('click', () => window.launcher.quit())
window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') window.launcher.quit()
  else if (event.code === 'Enter' || event.code === 'NumpadEnter') {
    // Before the focused control answers it too: a button would click itself.
    event.preventDefault()
    if (document.activeElement === quit) window.launcher.quit()
    else start()
  }
})
