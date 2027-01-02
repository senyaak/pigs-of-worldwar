// The battle's whole sound domain, assembled: the bank, the listener on the
// engine's events, the pig's own voice, and the console that rebinds them.
//
// It exists so that NOTHING outside `audio/` has to know a sound is being made.
// The scene used to build all four itself, which is what `npm run boundaries`
// now refuses: graphics draws, and this listens.
//
// The bank loads asynchronously — a battle's first frames are silent, and an
// install with no `Audio` folder is silent for good — so everything here asks
// for it through a getter rather than holding one.

import { SILENT, sharedBank } from './bank'
import { speechIsOn } from './mixer'
import type { Bank } from './bank'
import { createBattleSounds } from './battle'
import { createBattleAudio } from './battleAudio'
import { createEars, ofPig } from './ears'
import type { From } from './ears'
import { asideOf } from './placing'
import { createPigVoice } from './pigVoice'
import { sarge as theSarge } from './sarge'
import type { Sarge } from './sarge'
import type { PigVoice } from './pigVoice'
import { createSoundConsole } from './console'
import { createAmbience } from './ambience'
import { createClockTick } from './clockTick'
import { playMenuClick } from './menuClick'
import { createMusic, eventClip, trackFor, turnMusic, END_CLIP, END_VOLUME } from './music'
import type { Music } from './music'
import { playCue } from './battle'
import { deathNoise, turnNoise } from './pigNoise'
import type { Cue } from './battle'
import { EndCode } from '../../../lib/game/endOfGame'
import { handling } from '../../../lib/game/events'
import type { BattleBus, PigId } from '../../../lib/game/events'
import { PAUSE_PITCH } from '../../../lib/game/pauseMenu'
import type { VoiceRotations } from '../../../lib/game/voiceRotations'
import { speechOf } from '../../../lib/game/nations'
import type { SceneSound, SoundWorld } from '../contracts/sound'

/** The battle's sound bank — 99 numbered effects (lib/formats/srl.ts). */
export const GAME_SOUNDS = 'Audio/sfxday.srl'

export interface BattleSound extends SceneSound {
  /** Which of the sergeant's lines have been played (audio/sarge.ts). */
  sargeSpoken(): string[]
  /** Which music clips have been started, in order — a spec's only ear on the
   * level's track (audio/music.ts). */
  music(): number[]
  /** Where `pig` stands in its three voice lines — what a won mission puts
   * on the roster (audio/pigVoice.ts, lib/game/voiceRotations.ts). */
  rotations(pig: PigId): VoiceRotations
  /**
   * The pause has opened, on one machine (0x43A5F0 at 0x491FB0;
   * `anim/pause-sound.md`): every 2D effect is cut for good and every world
   * sound muted, playing on unheard (audio/ears.ts, `mute`); the turn clock's
   * tick stops, in a player's own turn (audio/clockTick.ts); a pig's or the
   * sergeant's line stops dead, its place kept (0x43CFC0(1) at 0x43A69F); and
   * the CD music pauses (0x43C6C0 at 0x43A6B7).
   */
  pauseOpened(): void
  /**
   * …and closed by CONTINUE or the pause button (0x43A6D0 at 0x491F0F,
   * 0x492166): the world sounds still playing come back (audio/ears.ts,
   * `unmute`), the held line carries on from where it stopped (0x43CFC0(0) at
   * 0x43A754), and the music plays on to the end of its piece (0x43C6D0 at
   * 0x43A764). Nothing the opening cut comes back.
   */
  pauseClosed(): void
  /**
   * …or left by ABORT, which writes mode 17 with no unmute (0x492289..0x4922DE):
   * nothing the pause stopped is given back. The line and the music are let go
   * here, so a line or a track the front end plays next is not held.
   */
  pauseAborted(): void
  /** SPEECH has been turned off in the pause: the line up is cut short, a pig's
   * or the sergeant's, held or not (0x43C270([mgr+0x148]) at 0x492406;
   * audio/pigVoice.ts). */
  speechOff(): void
  /**
   * The battle is left: every effect stops, a loop and a muted one among them
   * (0x43C430 at 0x47E466), and every line, the sergeant's and the pigs'
   * (0x43C5A0 at 0x47E471). The disc is not touched: what it plays goes on
   * until `dispose`.
   */
  left(): void
  /** …and its sound manager is freed, which stops the disc (0x439A25..0x439A33
   * at 0x47E6DA; lib/game/frontMusic.ts, `endsBattleMusic`). */
  dispose(): void
}

/**
 * Subscribe the whole of sound to `bus`. Nothing is returned that draws, and
 * nothing that draws is needed to build it.
 *
 */
export function createBattleSound(
  bus: BattleBus,
  parts: {
    /** Whether this is the TRAINING GROUND, where the exe plays the
     * sergeant's sign-off instead of the end-of-mission track (0x48fb08). */
    training?: boolean
    /** Where each pig the campaign fields stands in its lines, off the save;
     * every other pig starts fresh (audio/pigVoice.ts). */
    rotations?: ReadonlyMap<PigId, VoiceRotations>
    /** Whether the training instructor is talking (audio/speech.ts): no pig
     * line starts under him, as under the sergeant (audio/pigLines.ts). */
    instructor: () => boolean
  }
): BattleSound {
  let bank: Bank = SILENT
  /**
   * A cue asked for BEFORE the bank arrived, held rather than dropped.
   *
   * The battle's very first turn begins the frame the opening drop lands, and
   * on a slow load that is still inside the bank's own `await` — so the one
   * bank noise a first turn makes, the computer pig's hum (audio/pigNoise.ts),
   * would simply be lost. One slot, not a
   * queue: nothing else here fires that early, and a backlog played all at
   * once the moment the bank lands would be worse than silence.
   */
  let waiting: { cue: Cue; from: From } | null = null
  void sharedBank(GAME_SOUNDS).then((loaded) => {
    bank = loaded
    if (waiting) {
      playCue(ears, waiting.cue, waiting.from)
      waiting = null
    }
  })
  /** Play it, or hold it for the bank to arrive. */
  const cue = (which: Cue, from: From): void => {
    if (bank === SILENT) waiting = { cue: which, from }
    else playCue(ears, which, from)
  }
  // …and the console gets at it, because half the table is a name pick that
  // only play can settle: `pow.sfx.list()`, `pow.sfx.set('jump', …)`.
  if (window.pow) window.pow.sfx = createSoundConsole(() => bank)

  /** Where every effect of the battle is heard from, ducked under any line in
   * the air: a pig's, the sergeant's, the instructor's (0x43BB10;
   * audio/ears.ts). Asked only as a sound is played, and the voices are built
   * below. */
  const ears = createEars(() => bank, {
    speaking: () => voice.saying() || sarge.saying() || parts.instructor()
  })
  const sounds = createBattleSounds(ears)
  const audio = createBattleAudio(ears)
  bus.on(audio.listen)
  bus.on(sounds.listen)
  /** The pigs' own barks. `Pig::Fire` says one every shot and every swing,
   * walking twelve lines in rotation (audio/pigVoice.ts) — and a pig DIES on
   * a line too: the exe speaks category 04/05 the moment the dying clip
   * starts (0x46f947, the state 6→7 edge — exactly what `dying` announces),
   * unless it drowned or was poisoned, whose noise is the gurgle or P_SICK
   * instead (audio/pigNoise.ts, played by audio/battleAudio.ts).
   *
   * …and none of them starts while the sergeant or the training instructor
   * is talking, or with SPEECH off (audio/pigLines.ts).
   *
   * Each is heard from its pig, by the scene's camera (audio/linePlace.ts). */
  let world: SoundWorld | null = null
  const voice: PigVoice = createPigVoice(
    parts.rotations ?? new Map(),
    {
      sergeant: () => theSarge().saying() || parts.instructor(),
      speechOn: speechIsOn
    },
    (pig) => {
      if (world === null) return null
      const at = world.where(ofPig(pig))
      return at === null ? null : asideOf(at, world.listener())
    }
  )
  bus.on(
    handling({
      bark: ({ pig, voice: who, origin }) => voice.fire(pig, who, speechOf(origin)),
      dying: (death) => {
        if (deathNoise(death).speaks) voice.death(death.pig, death.voice, speechOf(death.origin))
      }
    })
  )

  /** The level's MUSIC — a side's four tracks, one a turn (audio/music.ts). */
  const music: Music = createMusic()

  /**
   * THE SERGEANT, and the one thing he says that is built: well done for a
   * KILL, bad luck for a LOSS, at the end of the turn that did it. The rules
   * pick the line (lib/game/sergeant.ts); this speaks it.
   *
   * BORROWED rather than made: there is one of him, installed with the console
   * at the app's own start (audio/sarge.ts), and a battle only hands him a
   * moment to speak at.
   */
  const sarge: Sarge = theSarge()
  /** …and the war beyond the map's edge, which is a CLOCK rather than a
   * listener: nothing on the field causes it (audio/ambience.ts). */
  const ambience = createAmbience(ears)
  bus.on(handling({ sergeant: ({ section, line }) => sarge.play(section, line) }))
  /** The turn clock's tick and its run-out (audio/clockTick.ts). */
  const clock = createClockTick(ears)
  bus.on(clock.listen)

  /**
   * THE TOP OF A TURN, which is one moment with two halves and a fork between
   * them — the exe's `Pig::React(7)` (0x472320, case 7) splitting on the
   * acting side's kind (0x4724E2; `army/team-kind.md`: 0 the local human, 1 a
   * remote one, 2 the computer):
   *
   * - **a human's pig SPEAKS**, a line its own health picks out of category
   *   01 (audio/pigVoice.ts), at half volume from inside a vehicle or a
   *   building (0x47255B, audio/pigNoise.ts);
   * - **the computer's pig only HUMS** — P_HMMM, no words — and the side's
   *   MUSIC steps, which is the one place a level's track is asked for
   *   (0x491208 → 0x491240, audio/music.ts `turnMusic`).
   *
   * So the thing you hear on your own turn is your pig, and the thing you
   * hear on the computer's is a hum and the music.
   *
   * **A POISONED pig makes neither noise**: P_SICK in place of the line or
   * the hum (0x47262C, 0x4725B4), and its line's rotation is not stepped
   * (audio/pigNoise.ts). The music is the mode's, not the pig's, and steps
   * all the same.
   *
   * **A turn the sergeant opened with a hint or a goad has none of it**
   * (0x48FBC7), and its line's rotation is not stepped.
   */
  bus.on(
    handling({
      turnBegan: (turn) => {
        if (!turn.opens) return
        const { pig, origin, health, voice: who } = turn
        const noise = turnNoise(turn)
        if (noise.speaks) voice.turn(pig, who, health, noise.volume, speechOf(origin))
        else cue(noise.cue, ofPig(pig))
        const steps = turnMusic(turn)
        if (steps) music.turn(steps.side, steps.skin)
      },
      // …and the same noise again when SELECT PIG's pick is made: `React(7)`
      // on the picked pig (0x4927EF, 0x491516), without the music, which is
      // the card's alone (0x491208).
      pigPicked: (picked) => {
        const noise = turnNoise(picked)
        if (noise.speaks) voice.turn(picked.pig, picked.voice, picked.health, noise.volume, speechOf(picked.origin))
        else cue(noise.cue, ofPig(picked.pig))
      },
      // **A PIG COMING IN FROM OFF THE FIELD takes the seventh set** — the four
      // tracks no side owns, rolled `rand()&3` (0x49742F). A crate coming down has
      // the aeroplane and no music (`objects/pickup-turn.md`). The roll is the
      // WALL CLOCK's, not the battle's stream: music is not simulation and
      // must never touch the lockstep rng (docs/ai.md).
      arrived: () => music.play(eventClip(Math.random())),
      // The PREGAME CARD's clicks are the pause menu's own (0x43A780 at 0x64,
      // volume 0x50)…
      pregameClicked: () => playMenuClick(PAUSE_PITCH.plain),
      // **THE BATTLE'S OPENING plays one of the same four tracks**, once a battle,
      // off the training ground, where the instructor speaks instead
      // (0x496BBE..0x496C25; ui/battle/paint.ts). Under the pregame card it waits
      // for PLAY THIS LEVEL, and the level is silent of music till then (0x496C58).
      battleOpened: () => {
        if (!parts.training) music.play(eventClip(Math.random()))
      },
      // …and the END OF THE GAME. Only a win has music: Track31, where the
      // training ground plays the sergeant's sign-off instead (0x48FB08,
      // ui/battle/record.ts). The loss, and a game of several players with
      // nobody left, play the empty range 2..2 (0x48FA6F): what was playing
      // stops (0x43C605) and nothing follows (`anim/cd-music.md` § Every
      // play).
      missionOver: ({ end }) => {
        if (end !== EndCode.Won) music.stop()
        else if (!parts.training) music.play(END_CLIP, END_VOLUME)
      }
    })
  )
  // …and the console drives it, because WHICH set of four a side owns is the
  // one thing about the music that has not been read (audio/music.ts) and only
  // an ear can settle it: `pow.music.play(7)` to hear any of the thirty.
  if (window.pow) {
    window.pow.music = {
      play: (clip) => (music.play(clip), clip),
      turn: (side) => (music.turn(side), side),
      stop: () => music.stop(),
      now: () => {
        const clip = music.playing()
        return { clip, track: clip === null ? null : trackFor(clip), played: music.played() }
      },
      started: () => music.started()
    }
  }

  const left = (): void => {
    waiting = null
    // STOPPED, not disposed: he outlives the battle, and the console keeps
    // him between missions.
    sarge.stop()
    ears.silence()
    voice.dispose()
  }

  return {
    music: () => music.played(),
    rotations: (pig) => voice.rotations(pig),
    attend(now) {
      world = now
      ears.attend(now)
    },
    follow: sounds.follow,
    reset: sounds.reset,
    clockTick: clock.update,
    gasHissing: audio.gasHissing,
    stepped(engineSteps) {
      ears.update(engineSteps)
      // …and the pig's line after the effects, as the manager's update has
      // it (0x43C2D6..0x43C2F5, then 0x43C2FE..0x43C329).
      voice.update(engineSteps)
      ambience.update(engineSteps)
    },
    pauseOpened() {
      ears.mute()
      clock.pauseOpened()
      voice.hold()
      sarge.hold()
      music.pause()
    },
    pauseClosed() {
      ears.unmute()
      voice.resume()
      sarge.resume()
      music.resume()
    },
    pauseAborted() {
      voice.speechOff()
      sarge.stop()
      music.stop()
    },
    speechOff() {
      voice.speechOff()
      sarge.stop()
    },
    played: () => bank.played(),
    heard: ears.heard,
    spoken: () => voice.spoken(),
    sargeSaying: () => sarge.saying(),
    speechOn: speechIsOn,
    /** Every line of his played, in order — a spec's only ear on him. */
    sargeSpoken: () => sarge.spoken(),
    saying: () => voice.saying(),
    speakers: () => voice.speakers(),
    left,
    dispose() {
      left()
      music.dispose()
      // The BANK is borrowed the same way the sergeant is — `sharedBank` is
      // one promise for the whole app, and disposing it here is what play
      // heard as "перезапуск миссии ломает звуки": the second battle got the
      // same Bank object back with its `disposed` flag already up, and every
      // `play()` returned early for ever. Its buffers are a cache, not a
      // battle's property; nothing of it needs putting away.
    }
  }
}
