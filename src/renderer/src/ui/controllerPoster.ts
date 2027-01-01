// CONTROLLER SETUP's poster, the picture each frame of its widget shows
// (`frontend/controller-setup.md`, `frontend/loader-tables.md`).
//
// **The last two stand the other way round than they are numbered.** The
// set's loader puts `pckey006` in the sixth place and `pckey005` in the
// seventh (0x4236F5, 0x4236FA), and the builder takes the picture by its place
// (0x41FA83). So the board turns past the player on `pckey006`, and comes to
// rest on `pckey005`, facing them with its cells under the words.

/** The poster's seven frames, rolled up (0) to unrolled (6). */
export const POSTER = ['pckey000', 'pckey001', 'pckey002', 'pckey003', 'pckey004', 'pckey006', 'pckey005']
/** The frame it rests on (0x42515A). */
export const UNROLLED = POSTER.length - 1
