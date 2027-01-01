// SELECT TEAM — record 3, the six armies, on the frontend's kind-2 layout.
//
// The layout, the reel, the lamp, the motion and the mouse are the KIND's,
// and MULTI-PLAYER wears them too: `ui/kindTwo.ts`. What is record 3's own is
// here — its six names, choosing an army, and the pig on its turntable.
//
// **The PIG on the turntable is BUILT** and it is a model, not a blit: the
// display block the original keeps (0x513034..0x513068) carries clip 27, the
// idle, and screen 3 draws on the pass's shared defaults. Its skins and its
// HAT follow the lit army - Team::SetNation is what the original calls on a
// changed row, on record 3 alone (0x427E0F) - and the hat hangs off bone 2,
// the head, the same decoded way three/heldWeapon.ts hangs a weapon off bone 5.

import { feText } from './barScreen'
import { byId } from './dom'
import { initKindTwo } from './kindTwo'
import type { KindTwoLayout, KindTwoMachinery } from './kindTwo'
import type { SpriteSet } from './sprites'
import { FRONT_END_COLOURS } from '../../../lib/game/missionColours'
import { SKIN_HATS, skinOf } from '../../../lib/game/nations'
import { NATIONS } from '../../../lib/game/teams'
import { Shade } from '../../../lib/game/textShade'
import { buildFrontendPig, HAT_ARCHIVE, IDLE_CLIP, NATION_SKINS, PIG_ART, PIG_DEPTH } from '../three/frontendPig'
import type { FrontendPig, Outfit } from '../three/frontendPig'
import { BodyModel, bodyModel } from '../../../lib/game/detailLevel'
import type { DetailInForce } from '../../../lib/game/detailLevel'
import { reportFailure } from '../failures/report'
import { CHAR_ARCHIVE, loadBodies } from './bodyArts'

/** Where the pig and its turntable sit — record 3's, not the kind's. */
const PIG_LAYOUT = {
  /**
   * Where the PIG is blitted, and it is **`[CHECK — remake]`**. The exe's own
   * numbers for it are WORLD coordinates in front of a camera — the pass's
   * defaults work out to (−20, −137, 1000) with 160 and 1280 beside them — so
   * they say nothing about a rectangle in 640×480. This one is placed by eye
   * against play's screenshot and is meant to be nudged:
   * `pow.screen.layout.team.pig.x -= 4`, then `pow.screen.print()`.
   */
  pig: { x: 60, y: 150, width: 220, height: 250 },
  /** The turntable the pig stands on — `standpc`, 205×126, and placed by eye
   * like the pig above it. **`[CHECK — remake]`**. */
  stand: { x: 68, y: 318 }
}

/** Row 0's skin, TOMMY'S TROTTERS'. */
const BRITISH = 0

/** fetext: the title, then the six armies. Record 3's own consecutive block. */
const TITLE_TEXT = 24
const ARMY_TEXT = 25

/** Where this screen's pieces sit: the kind's, plus record 3's pig. */
export type TeamLayout = KindTwoLayout & typeof PIG_LAYOUT

export interface TeamScreen {
  load(): Promise<void>
  leave(): void
  enter(): void
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  machinery(): KindTwoMachinery
  layout: TeamLayout
}

/** `detail` is the distances its pig's model is picked by: High's until a battle
 * has ended, the player's own after (lib/game/detailLevel.ts). */
export function initTeamScreen(detail: DetailInForce, handlers: {
  /** The army the player settled on, 0..5 — the nation index
   * `lib/game/teams.ts` counts by, which is also `team+0x28E`. */
  onPick: (nation: number) => void
  /** BACKSPACE, the back routine. */
  onBack: () => void
  /** ESC: the main menu (0x47ED5F). */
  onEscape: () => void
}): TeamScreen {
  let names: string[] = []
  /** The pig on the turntable, and the skins it can wear — a nation is
   * fetched the first time it is lit and kept. Its own textures are the
   * British ones the model came with. */
  let pig: FrontendPig | null = null
  /** Whether the pig has been asked for — once, however often `load` runs. */
  let pigAsked = false
  const outfits = new Map<number, Outfit>()
  /** Which of its three models it stands on the turntable in. */
  const model = (): BodyModel => bodyModel(detail.distances, PIG_DEPTH)
  const pigLayout = {
    pig: { ...PIG_LAYOUT.pig },
    stand: { ...PIG_LAYOUT.stand }
  }

  /**
   * Put the lit army's uniform on the pig. The British one came with the
   * model; the other five are texture archives of their own, fetched the
   * first time they are lit and kept (`three/frontendPig.ts`).
   *
   * A skin that will not load leaves the pig in what it is wearing — the
   * screen is still usable, and the e2e suite treats `console.error` as a
   * failed run, so this warns.
   */
  const dress = async (nation: number): Promise<void> => {
    if (!pig) return
    const kept = outfits.get(nation)
    if (kept) {
      pig.reskin(kept)
      return
    }
    // TOMMY'S TROTTERS is never missing: its skins came with the model and are
    // put in `outfits` at load, so row 0 is returned to like any other. That
    // this used to be an early return was the bug play saw — the first pig
    // kept whichever nation it had just come from.
    const skin = NATION_SKINS[nation]
    if (skin === null || skin === undefined) return
    const [loaded, hat] = await Promise.all([
      window.api.loadTims(skin, FRONT_END_COLOURS),
      window.api.loadModel(HAT_ARCHIVE, SKIN_HATS[skinOf(nation)] ?? '', FRONT_END_COLOURS)
    ])
    if (!loaded.ok) {
      reportFailure("loading a nation's skins", loaded.error)
      return
    }
    // A hat that will not load leaves the pig bare-headed rather than in the
    // wrong nation's skins.
    const outfit: Outfit = {
      textures: loaded.images,
      hat: hat.ok ? { model: hat.model, textures: hat.textures } : null
    }
    if (!hat.ok) reportFailure(`loading the hat ${SKIN_HATS[skinOf(nation)]}`, hat.error)
    outfits.set(nation, outfit)
    if (screen.selected() === nation) pig.reskin(outfit)
  }

  /** The pig on its turntable, blitted out of its own scene, `drop` below
   * its rest: it pops up from 1500 to 600 as the screen arrives and sinks to
   * 2000 as it leaves (ui/kindTwoMotion.ts, 0x418D74..0x418DE4). */
  const underlay = (context: CanvasRenderingContext2D, art: SpriteSet, drop: number): void => {
    context.drawImage(art.get('standpc').image, pigLayout.stand.x, pigLayout.stand.y + drop)
    // A canvas with no width cannot be drawn from at all — it throws, and a
    // throw in here stops the screen's own tick, which is how a hidden host
    // once left the whole screen frozen mid-entrance. Its host sits outside
    // this panel now (index.html); this is the belt as well as the braces.
    if (pig && pig.canvas.width > 0 && pig.canvas.height > 0) {
      const at = pigLayout.pig
      context.drawImage(pig.canvas, at.x, at.y + drop, at.width, at.height)
    }
  }

  const screen = initKindTwo({
    canvas: byId<HTMLCanvasElement>('team-screen'),
    title: TITLE_TEXT,
    count: NATIONS,
    scroll: null,
    opens: 0,
    // Record 3 switches the pig display on, in its selection change
    // (0x427E0F..0x427E3A, `frontend/multi-player-rows.md`).
    pig: true,
    rows: (lit) =>
      Array.from({ length: NATIONS }, (_, i) => ({
        text: names[i] ?? '',
        shade: i === lit ? Shade.Lit : Shade.Plain
      })),
    underlay,
    onEnter: () => {},
    onTick: () => {},
    onStep: (nation) => void dress(nation),
    choose: (nation) => () => handlers.onPick(nation),
    sideways: () => {},
    onBack: handlers.onBack,
    onEscape: handlers.onEscape
  })
  const layout: TeamLayout = Object.assign(screen.layout, pigLayout)

  return {
    ...screen,
    enter() {
      // A battle may have ended since it was last up.
      if (pig) pig.wear(model())
      screen.enter()
    },
    async load() {
      await screen.load()
      // The six armies are named in fetext, and so are their pigs — one block
      // of ten from 166 each (lib/game/teams.ts). The BARS use the screen's
      // own labels at 25..30, which are the same six words.
      names = Array.from({ length: NATIONS }, (_, i) => feText(ARMY_TEXT + i))
      if (pigAsked) return
      pigAsked = true

      // The PIG comes second and separately: it is a model, it is slower than
      // the art, and a screen without one is still the screen. Anything that
      // goes wrong leaves it out rather than taking the list down with it.
      try {
        const [built, clips] = await Promise.all([
          loadBodies([PIG_ART], BRITISH, FRONT_END_COLOURS),
          window.api.loadClips(CHAR_ARCHIVE)
        ])
        if (!built.ok) throw new Error(built.error)
        const [arts] = built.arts
        // The British skins come WITH the model, so they are the one nation
        // that needs no archive of its own — kept here so row 0 can be
        // returned to like any other. Its HAT still comes out of FHATS.
        const britishHat = await window.api.loadModel(HAT_ARCHIVE, SKIN_HATS[0], FRONT_END_COLOURS)
        if (!britishHat.ok) reportFailure(`loading the hat ${SKIN_HATS[0]}`, britishHat.error)
        if (!clips.ok) reportFailure("loading the team screen pig's animations", clips.error)
        outfits.set(0, {
          textures: arts[BodyModel.Finest].textures,
          hat: britishHat.ok ? { model: britishHat.model, textures: britishHat.textures } : null
        })
        pig = buildFrontendPig(
          byId<HTMLDivElement>('team-pig'),
          { width: PIG_LAYOUT.pig.width, height: PIG_LAYOUT.pig.height },
          {
            arts,
            skeleton: built.skeleton,
            idle: clips.ok ? (clips.clips[IDLE_CLIP] ?? null) : null
          }
        )
        pig.wear(model())
        await dress(screen.selected())
      } catch (error) {
        reportFailure("loading the team screen's pig", error)
      }
    },
    layout
  }
}
