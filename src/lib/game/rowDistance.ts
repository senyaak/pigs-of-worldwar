// HOW FAR A CAMERA STANDS BY ITS ROW of the mode table while the acting pig is in a
// building or a vehicle: twice (0x4A09B3..0x4A09C9).
//
// `[exe]` the distance spring 0x4A0960 does it, for every mode that calls it but 9.
// It asks whether the ACTING pig has a carrier (0x4A0991..0x4A09A6), whatever the
// camera is on. The modes that call it, by their handlers in the table 0x4D95A0: 0,
// 3 once it glides, 4 once it glides, 6, 0x0A, 0x0F, 0x10 once it glides, 0x12 and
// 0x13. A cut in 3, 4, 0x10 or 0x13 reads its row itself and stands at the row's own
// distance (0x4A1B6E, 0x4A2217, 0x4A3780, 0x4A4AA0).

/** The distance held for a row's `distance`. */
export const rowDistance = (distance: number, carried: boolean): number => (carried ? 2 * distance : distance)
