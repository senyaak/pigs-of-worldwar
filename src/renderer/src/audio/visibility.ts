// THE SOUND FOLLOWS THE WINDOW: hidden, it is held; shown, it goes on.
//
// The browser stops calling for frames when nobody can see the page, so an
// alt-tabbed battle stands still by itself — and the sound, which runs on a
// clock of its own, played on over it. Play's report: "в игре при альт-табе
// останавливается — пуля например не летит дальше пока не вернусь, а вот
// инструктор говорит дальше" (docs/facts/pause.md). So the one context is
// held while the page is hidden and let go when it is shown, through the
// same suspend the pause uses (audio/bank.ts, `hideAudio`): the sergeant
// picks his line up mid-word.
//
// It is NOT the pause. Nothing of the battle's own is stopped here — no menu,
// no flag — so it is the same in a game of more than one player, where play's
// rule is "в мп вообще никаких остановок".

import { hideAudio } from './bank'

/** The part of a document this reads: whether it is hidden, and when that
 * changes. */
export type Watched = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>

/** Hold the sound while `page` is hidden, from now on; returns the unbind. */
export function followVisibility(page: Watched): () => void {
  const follow = (): void => hideAudio(page.visibilityState === 'hidden')
  follow()
  page.addEventListener('visibilitychange', follow)
  return () => page.removeEventListener('visibilitychange', follow)
}
