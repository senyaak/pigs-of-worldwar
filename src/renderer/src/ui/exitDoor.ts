// THE FRONTEND'S EXIT DOOR: a battle launched off a menu.
//
// In the original a launch is a navigation onto record 22 GAME ENGINE, a
// kind-10 record with nothing on it, and the navigate arm refuses to move away
// from a kind-10 record: once there the frontend loop exits
// (`pigmap/notes.md`, 0x42C5A0). One choice is one battle, and a second press
// has no frontend left to land on.
//
// Here opening a battle takes a while — the map's files, its squads' art, the
// scene — and the screen that launched it stays up and listening until it is
// done. Without the door a second click on the bar, a double click's, began a
// second open over the first (senyaak/pigs-of-worldwar#147). So the door
// stands for record 22: while a launch is under way, another is refused. A
// launch that does not open leaves the frontend where it was, free to launch
// again — the one way out of the door the original never needs, because its
// launch cannot fail.

export interface ExitDoor {
  /**
   * Launch a battle: `open` loads it and answers whether it opened, `arrive`
   * shows it once it has. Refused, silently as the original's navigate arm
   * is, while another launch is under way.
   */
  launch(open: () => Promise<boolean>, arrive: () => void): void
  /** Whether a launch is under way. */
  launching(): boolean
}

export function createExitDoor(): ExitDoor {
  let launching = false
  return {
    launch(open, arrive) {
      if (launching) return
      launching = true
      void open()
        .then((opened) => {
          if (opened) arrive()
        })
        .finally(() => {
          launching = false
        })
    },
    launching: () => launching
  }
}
