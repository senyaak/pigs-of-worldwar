// HOW A VIEW IS COME TO, which decides the row a record of the front end stands
// on: the navigation puts the record it opens on its first row (0x42DD97, in
// 0x42DCA0), and the back routine writes no row, so the record it goes back to
// keeps the one it had (0x42DBC1, 0x42DC54..0x42DC59; `frontend/confirm-box.md`
// in the disasm repo).

export enum Way {
  /** A navigation: the record opened is linked back to the one it left. */
  Forward,
  /** The back routine, which has followed the link already, or an overlay's
   * opening and closing, which navigates nowhere. */
  Unlinked
}
