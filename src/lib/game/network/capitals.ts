// The capitals the network screens print in (0x431D90), the front end's letters
// having no small ones: a to z and nothing else, so an accented letter stays as
// it is (0x431DA1..0x431DA9; `frontend/network-lobby.md`, in the disasm repo).

export const capitals = (text: string): string => text.replace(/[a-z]/g, (letter) => letter.toUpperCase())
