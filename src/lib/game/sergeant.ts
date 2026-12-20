// THE SERGEANT, and what he says at the end of a turn.
//
// The install ships `Speech/Sku1/Sarge/SGEN{CC}{VV}.wav` — 175 files, 21
// categories of eight short lines and a twenty-second of seven long ones — and
// nothing in the remake had ever opened the folder. Play named the moment
// first: "именно убить надо и тебя похвалят типо."
//
// The player's memory is right and the arm is decoded. `0x43B850` is
// `Sound::PlaySargeSpeech`, `__thiscall` with five stack arguments, and it
// builds its own path (speech/sarge-builder.md). There are 22 SECTIONS, and a
// section past them is CLAMPED to 0 with a complaint (0x43b8cb, 0x43b8d5). A
// range whose top is -1 means the line is given WHOLE (0x43b8e9); otherwise a
// line is picked at random, evenly, from the range (0x43b8ee). A line past
// EIGHT spills into the next category, eight lower (0x43b90d, 0x43b912), which
// is how 13 and 14 are one pool of sixteen; the file number is the section
// plus one (0x43b920), put into `speech\sku1\sarge\SGEN%02d%02d.wav` (0x43ba22).
//
// **No language.** The pig voices carry one (`01EN0201.wav`) and the training
// instructor carries one (`tr1_en01.wav`); this builder never reads the language
// table at 0x4C2988, and the shipped names have no room for it. One set,
// English, for every nation.
//
// Pure: a turn's tally in, a line out.

/**
 * Which SECTION each moment passes — the argument, not the file number. The
 * file's category is `section + 1` (see `sargeFile`).
 *
 * Only the two this module decides are named. The others are decoded and
 * HEARD (play, 2026-08-20): 1 and 3 are this same pair at the START of a turn,
 * 4..9 are an OBJECT being finished — 4, 5 and 6 the supply crate, the
 * medical crate and the medal it makes (lib/game/scriptDrop.ts), 7 a medal
 * taken back off `[pig+0x1DE]` (lib/game/medalTally.ts), 8 and 9 the link
 * partner's — 10 and 11 are the two hints latched per battle (`sargeHint`
 * below), 12 is the "hurry up" pool of SIXTEEN that spans
 * files 13 and 14, 14..20 are the MULTIPLAYER praise and commiseration chosen
 * by the acting pig's skin (both in lib/game/sargeMultiplayer.ts), and 21 is
 * the squad screen's promotion hint (lib/game/promotionHint.ts) and its last
 * line the MARDY PIGS campaign's (0x427097). The call sites are in
 * `docs/history/turns.md`; what he actually says is in `docs/todo.md` P1.
 */
export const SARGE_LOST = 0
export const SARGE_WON = 2

/** How many lines a section holds, and where the spill goes (0x43b90d). */
export const SARGE_LINES = 8
/** 22 sections, and the exe complains and falls back to 0 past them. */
export const SARGE_SECTIONS = 22

/**
 * The floor under his beat, in seconds — the exe's own `[0x520878] −
 * [ctrl+0x4B8] <= 0x7D`, 125 milliseconds (0x490CBD).
 *
 * It is not a nicety: the beat is released by asking whether he is still
 * talking, and the answer travels from the sound domain through a poll a frame
 * or two behind (contracts/sound.ts). Without a floor the turn would hand over
 * before the first of those frames and the line would be cut by the handover
 * that follows it.
 */
export const SARGE_FLOOR = 0.125

/**
 * What a turn did, counted the way the exe counts it: six death sites all
 * increment the same globals, and every one of them is cleared at the START of
 * a turn (0x48FD92) as well as at level init.
 *
 * `kills` is `[0x537F14]`, deaths on any side but the acting one; `losses` is
 * `[0x537F18]`, deaths on the acting side — and a pig that kills its own
 * counts for BOTH, because the comparison is `[dead+0x194] == [acting+0x194]`
 * and the other tally is stepped unconditionally after it.
 */
export interface TurnTally {
  kills: number
  losses: number
}

export const noTally = (): TurnTally => ({ kills: 0, losses: 0 })

/**
 * The exe's WIN OR LOSE VALUE (0x498620), which gates both lines — and it is
 * not about the kill at all, it is about TOTAL TEAM HEALTH. Its own debug
 * strings say so: "Current player health = %d. Min, Max Other Players' health
 * = %d, %d" and "The current player has a win or lose value of %d".
 *
 * 1 when the acting side has strictly the most, −1 when it has strictly the
 * least, 2 when it is level with both ends, 0 in between.
 */
export function winOrLose(own: number, others: readonly number[]): number {
  if (others.length === 0) return 2
  const most = Math.max(...others)
  const least = Math.min(...others)
  if (own > most) return 1
  if (own < least) return -1
  return own === most && own === least ? 2 : 0
}

/** A section and the line inside it, 1-based — what `sargeFile` turns into a
 * name. */
export interface SargeLine {
  section: number
  line: number
}

/**
 * What the sergeant says as the turn ends, or null for a turn he sits out.
 *
 * **The praise is gated on the SCORE as well as on the kill** (0x4983CD): you
 * are told well done for killing only while your side leads on health, and
 * commiserated for losing one only while it trails. A kill from behind is met
 * with silence, and so is a loss from in front. That is the arm, transcribed,
 * and it is why the line feels like a remark on the battle rather than on the
 * shot.
 *
 * `counters` is the exe's own rotation — one byte a section, stepped after the
 * call and wrapped past eight (0x498402) — so the eight lines come round in
 * order rather than at random. It is READ AND WRITTEN here.
 */
export function sargeAfterTurn(
  tally: TurnTally,
  value: number,
  counters: Map<number, number>
): SargeLine | null {
  const section = value === 1 && tally.kills > 0 ? SARGE_WON
    : value === -1 && tally.losses > 0 ? SARGE_LOST
    : null
  if (section === null) return null
  return take(section, counters)
}

/**
 * The two GOAD sections — files **02** and **04** — and they are the same pair
 * as 01/03 at the OTHER end of a turn. Read at 0x497F80, whose first three
 * tests name the moment: a flag that says he has already spoken this turn
 * (`[turn+0x537]`), and `[turn+0x510] == 4`, which is the START OF TURN card
 * (the same mode the side's music steps in, 0x491222).
 *
 * **The exe speaks over somebody ELSE's turn, and `[play]` OVERRIDES that.**
 * The arm wants the acting controller's kind to be 0 and a controller of kind
 * 2 — the local human, the value the music and the pig's own grunt both test
 * for (0x491208, 0x4724E5) — to exist beside it, so in the original these are
 * remarks made to you while the enemy moves. Play watched it and ruled the
 * other way, 2026-08-25: "генерал говорит с нпс в начале хода — такого не
 * должно быть — говорит только игрокам." He is the PLAYER's sergeant; a line
 * delivered over the machine's turn reads as him coaching the enemy.
 *
 * So the moment moves to the top of OUR turn, and the section mapping turns
 * over with it. The health value is the ACTING side's in both readings
 * (0x498656 takes `[turn+0x4fc]`'s own total and compares it to every other),
 * and the exe's acting side is the enemy: enemy ahead gets file 04, enemy
 * behind file 02, which is how the words read — "will you really let these
 * AMATEURS beat you" about a side that is LOSING, "a victory of legendary
 * proportions" about a hole you would have to climb out of. Now the acting
 * side is OURS, so the same words want the opposite sign: we are ahead means
 * the amateurs are behind (file 02), we are behind means the climb (file 04).
 */
export const SARGE_BEHIND = 1
export const SARGE_AHEAD = 3

/**
 * One turn in four. The exe rolls `rand()` and tests `al & 3`, speaking only
 * on nought (0x4981A9 for the one, 0x49821E for the other) — so the goad is
 * occasional rather than every single turn.
 */
export const SARGE_GOAD_ODDS = 4

/**
 * What he says as somebody else's turn STARTS, or null for a turn he sits out.
 *
 * `roll` is drawn only once the section is settled, because the exe rolls
 * inside the arm rather than before it — a battle's random stream has to be
 * touched in the same order on both machines to stay in lockstep.
 *
 * **Two gates are READ AND NOT APPLIED**, and they are counts of the squad by
 * the pig's own movement state (`[pig+0x2ec]`, the field 0x470C88 puts at 5
 * for a body in flight): file 04 wants the human side under a count of two and
 * at least one the other way (0x49818B, 0x49819B), file 02 wants three or more
 * of the acting side's (0x498210). Which way round the two routines 0x499070
 * and 0x4990A0 count — one totals the pigs whose state IS 8, the other the
 * pigs whose state is NOT — decides whether those read as "alive" or "lost",
 * and state 8 has exactly one writer in the image (0x468232), too little to
 * settle it. They are filters on top of the section, never the choice of it,
 * so leaving them out makes him speak MORE often, not wrongly.
 */
export function sargeAtTurnStart(
  /** Whether the side taking this turn is the PLAYER's — he says nothing over
   * anybody else's (see the section pair above, and `[play]`). */
  human: boolean,
  value: number,
  roll: () => number,
  counters: Map<number, number>
): SargeLine | null {
  if (!human) return null
  const section = value === 1 ? SARGE_BEHIND : value === -1 ? SARGE_AHEAD : null
  if (section === null) return null
  if (roll() >= 1 / SARGE_GOAD_ODDS) return null
  return take(section, counters)
}

/**
 * The two HINTS — files **11** and **12** — said by the same arm as the goad,
 * ahead of it (0x497F80, `turns/sarge-turn-start.md`): "there may be things
 * lying about, medals included" and "collect medals or you will not be
 * promoted".
 */
export const SARGE_LYING_ABOUT = 10
export const SARGE_PROMOTION = 11

/** Each hint's line is rolled from 1..8, `0x43B850(n, 1, 8, 100, 0)`
 * (0x4980DC, 0x49810E), not stepped like the goad's. */
export const SARGE_HINT_LINES = 8

/** After its first time a hint comes again one turn in four: `rand() & 3`,
 * spoken on nought (0x49812E). */
export const SARGE_HINT_ODDS = 4

/** The two command opcodes that pay a medal, and so make file 11's "medals
 * lying about" — 2 when its object is finished, 8 when its pig reaches the
 * drop point (0x4980A8, 0x4980AE). 14, the medal behind a group, is not one
 * of them. */
export const MEDAL_OPCODES: readonly number[] = [2, 8]

/** The battle's two latches, the exe's `[game+0x53A]` and `[game+0x53B]`:
 * zeroed only by the game's constructor, once a battle (0x48F408, 0x48F40E),
 * and set by each hint's first time (0x4980ED, 0x498120). */
export interface HintLatches {
  lyingAbout: boolean
  promotion: boolean
}

export const noHints = (): HintLatches => ({ lyingAbout: false, promotion: false })

/** What the hints look at, gathered by the battle (lib/game/battle/hintField.ts). */
export interface HintField {
  /** Whether the side whose turn starts is the player's at this machine —
   * the exe's acting kind 0 (0x498009, `army/team-kind.md`). */
  ours: boolean
  /** How many PLAYERS the game is for, `[0x5206F0]`: more than one goes to
   * another arm, with neither hint (0x497FF6). */
  players: number
  /** The training ground, `[game+0x329]`: nothing at all is said (0x497F96). */
  training: boolean
  /** The first computer side: its pigs still on the map (state not 8,
   * 0x499070) and its pigs gone (state 8, 0x4990A0). Null when no side is the
   * computer's. */
  computer: { standing: number; gone: number } | null
  /** An object on the map still carrying an unspent command of a
   * `MEDAL_OPCODES` opcode (0x498090..0x4980C1). */
  medalCommand: boolean
  /** A PROPOINT on the map, placed (0x49805C..0x49808E). */
  point: boolean
}

/**
 * What hint he gives as a turn starts, or null to hand on to the goad.
 *
 * Only when the computer's first side is down to its LAST pig on the map with
 * at least one gone (0x498043, 0x498053). Then file 11 the first time a medal
 * command is live, else file 12 the first time a PROPOINT lies on the map,
 * each once a battle; else one turn in four, file 11 again while its gate
 * holds, else file 12 again while its own does. The roll is drawn whenever
 * the gate is passed and neither first time is said, whether or not either
 * flag is up (0x498129), so the stream is touched in the exe's order.
 *
 * Two gates over the WHOLE arm, the goad's included, are the caller's
 * (lib/game/battle/handover.ts, `announceTurn`): the sound manager's SPEECH
 * byte clear (`[[0x51BBD4]+0x18]`, 0x497FCE — the pause menu's switch,
 * written at 0x4923E1 and 0x492529) and a sergeant line still playing
 * (`0x43BB10() == 3`, 0x497FDC). Either one and this is not called at all.
 */
export function sargeHint(field: HintField, latches: HintLatches, roll: () => number): SargeLine | null {
  if (!field.ours || field.players !== 1 || field.training) return null
  const side = field.computer
  if (side === null || side.standing !== 1 || side.gone < 1) return null
  if (field.medalCommand && !latches.lyingAbout) {
    latches.lyingAbout = true
    return rolled(SARGE_LYING_ABOUT, roll)
  }
  if (field.point && !latches.promotion) {
    latches.promotion = true
    return rolled(SARGE_PROMOTION, roll)
  }
  if (roll() >= 1 / SARGE_HINT_ODDS) return null
  if (field.medalCommand) return rolled(SARGE_LYING_ABOUT, roll)
  if (field.point) return rolled(SARGE_PROMOTION, roll)
  return null
}

/** A line rolled from 1..8 inside the builder (0x43B8EE). */
const rolled = (section: number, roll: () => number): SargeLine => ({
  section,
  line: 1 + Math.floor(roll() * SARGE_HINT_LINES)
})

/** One step of a section's rotation: the line to say now, and the byte moved
 * on past it, wrapping after the eighth (0x498402). */
function take(section: number, counters: Map<number, number>): SargeLine {
  const at = counters.get(section) ?? 1
  counters.set(section, at + 1 > SARGE_LINES ? 1 : at + 1)
  return { section, line: at }
}

/**
 * The file a section and a line come to — the builder's own arithmetic
 * (0x43b90d..0x43ba22), spill and 1-based category and all.
 */
export function sargeFile(section: number, line: number): string {
  let category = section >= SARGE_SECTIONS ? 0 : Math.max(0, Math.trunc(section))
  let at = Math.max(1, Math.trunc(line))
  if (at > SARGE_LINES) {
    category++
    at -= SARGE_LINES
  }
  category++
  const two = (n: number): string => String(n).padStart(2, '0')
  return `Speech/Sku1/Sarge/SGEN${two(category)}${two(at)}.wav`
}
