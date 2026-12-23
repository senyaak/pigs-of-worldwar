// THE COUNT OF BODIES ON THE PHYSICS' AWAKE LIST, the exe's word `[0x4DE944]`:
// one up wherever a body is linked onto the list (0x410BD0) and one down
// wherever it is taken off (0x410C00) — the unlink the rest rule, the landings
// and a body's destructor all go through (`movement/pairing.md`,
// `movement/physics-teardown.md`). The wake reads it: a breakable woken while
// ten or more are awake breaks instead (0x4A978E..0x4A9796,
// `objects/breakable-wake.md` § The wake).
//
// The remake keeps no world list. Each body lives in the module that moves it,
// and that module already knows whether it is in the air, so the count is read
// off them — one counter a kind, each the exe's join and leave for that kind in
// the module's own words. A kind joins the count by one more line in `KINDS`
// and one more part in `AwakeParts`. docs/facts/awake-bodies.md.

import { PilotPhase } from '../jetpack'
import type { BattleCore } from './core'

/** What the count reads. */
export type AwakeParts = Pick<
  BattleCore,
  | 'game'
  | 'everyone'
  | 'state'
  | 'tumbles'
  | 'dropIn'
  | 'jetpack'
  | 'shots'
  | 'grenades'
  | 'guided'
  | 'homing'
  | 'indoors'
  | 'airDrops'
  | 'wokenCrates'
  | 'woken'
  | 'corpses'
>

/**
 * **A pig in the air**, from the wake of its throw, fall, airship drop or
 * canopy (0x470CFC, 0x470852, 0x47169D, 0x47179E) to the landing that takes it
 * off (0x47152D, 0x470963, 0x470BB5, 0x471820, 0x471C35): the rest rule never
 * puts it to sleep in between, every way into the flight clearing its bit 0x20
 * (`movement/flight-asleep.md`). The get-up after it is asleep.
 *
 * The acting pig's flight is `state.loco`'s and anybody else's `tumbles`'
 * (lib/game/battle/flight.ts); a pig still coming in by canopy is the drop's,
 * cut loose or not (lib/game/dropIn.ts); the jetpack's pilot under its canopy
 * the jetpack's — while it rides the pack its body is off the list (0x47C87B,
 * `objects/awake-unlink-callers.md`), and the canopy wakes it (0x435DB0 →
 * 0x47179E). A corpse a blast woke is counted here while its throw carries it,
 * and by `corpsesWoken` once it is down.
 */
const pigsInTheAir = ({ game, everyone, state, tumbles, dropIn, jetpack }: AwakeParts): number => {
  const acting = state.loco.airborne !== null ? 1 : 0
  const others = everyone().filter((pig) => pig !== game.currentPig && tumbles.aloft(pig)).length
  const pilot = jetpack.state().pilot
  const canopy = pilot !== null && pilot.phase === PilotPhase.Canopy ? 1 : 0
  return acting + others + dropIn.live().length + canopy
}

/**
 * **A projectile**, from the wake in its constructor (0x4322BF) until it is
 * gone (its body's destructor unlinks it, 0x410BA5) or its own contact handler
 * takes it off: the water's douse (0x437D4B), and a laid charge stilled where
 * it lands, on the ground or on a body (0x437FAE, 0x4384E8). The rest rule
 * never does: its bit 0x20 is cleared at 0x4322C7
 * (`objects/awake-unlink-callers.md`, `movement/prop-contact.md`). A grenade
 * lying on the ground with its fuse running is awake; a charge at rest is not,
 * and a sinking one is not.
 *
 * Every projectile of the remake is one of: a gun's round or a dart
 * (lib/game/bullets.ts), a lob — grenade, shell, charge, bomb or droplet
 * (lib/game/lobs.ts) —, the guided and the homing missile, the jetpack's pack.
 */
const projectilesInFlight = ({ shots, grenades, guided, homing, jetpack }: AwakeParts): number => {
  const rounds = shots.live().filter((shot) => shot.sink === null).length
  const lobs = grenades.all().filter((lob) => !lob.resting && !lob.doused).length
  const steered = guided.state().missile
  const seeking = homing.state().missile
  const pack = jetpack.state().pack
  const missiles = (steered !== null && !steered.sinking ? 1 : 0) + (seeking !== null && !seeking.sinking ? 1 : 0)
  return rounds + lobs + missiles + (pack !== null && !pack.doused ? 1 : 0)
}

/**
 * **A hull in the air**: born asleep, it is woken only by a pig walking home
 * that meets it (0x47740A) and put back to sleep by the rest rule
 * (`objects/hull-wake.md`; lib/game/battle/toss.ts, lib/game/hullFlight.ts).
 */
const hullsInTheAir = ({ indoors }: AwakeParts): number => indoors.all().filter((one) => one.flight !== null).length

/**
 * **A crate dropped under a canopy**, from the wake of its drop (0x4644CD,
 * 0x466037), through the end of the canopy, to its landing (0x46640E), or until
 * it is taken out of the air and finished (0x466717; its body's destructor unlinks it, 0x410BA5)
 * (`weapons/jetpack-shove-airborne.md` § 3, senyaak/pigs-disasm#541;
 * lib/game/airDrop.ts).
 */
const cratesUnderCanopy = ({ airDrops }: AwakeParts): number => airDrops.falling()

/**
 * **A pickup thrown by a blast, or fallen out of a wreck**: woken by the sweep
 * (0x40A309) or as it is made (0x49AFE0), onto the list at 0x4A97CE, until its
 * landing takes it off (0x46640E), or the rest rule on a roof (0x4154DA)
 * (`weapons/fire/phantom-sweep.md`, `objects/airship-crate-fall.md`;
 * lib/game/wokenCrates.ts).
 */
const cratesWoken = ({ wokenCrates }: AwakeParts): number => wokenCrates.awake()

/**
 * **A breakable piece knocked loose**, from its wake (0x4A97CE) until it is gone:
 * broken or worn out, it is deleted (0x4A8985) and its body's destructor unlinks
 * it (0x410BA5). The rest rule never puts it to sleep, its first awake update
 * clearing its bit 0x20 (0x48E77E) (`objects/woken-life.md`;
 * lib/game/wokenPieces.ts).
 */
const piecesKnockedLoose = ({ woken }: AwakeParts): number => woken.awake()

/**
 * **A corpse a blast woke**, lying where a lost turn left it: the sweep wakes it
 * (0x40A309 → the wake's link 0x4A97CE) and it does not fly, so no landing takes
 * it off (`damage/dying-body.md` § The one awake corpse found). On land the rest
 * rule puts it back to sleep (0x4154C4..0x4154DA); in wet water it stays on
 * through its whole clip until the dispatcher's unlink (0x4682CB → 0x4A9E50).
 * While the blast's throw carries it, the tumble has it, and it is counted with
 * the pigs in the air (lib/game/corpses.ts, `awake`).
 */
const corpsesWoken = ({ corpses }: AwakeParts): number => corpses.awake()

/** Every kind of body the remake has on the list. */
const KINDS: readonly ((parts: AwakeParts) => number)[] = [
  pigsInTheAir,
  projectilesInFlight,
  hullsInTheAir,
  cratesUnderCanopy,
  cratesWoken,
  piecesKnockedLoose,
  corpsesWoken
]

/** How many bodies are on the physics' awake list now: `[0x4DE944]`. */
export const awakeCount = (parts: AwakeParts): number => KINDS.reduce((sum, kind) => sum + kind(parts), 0)
