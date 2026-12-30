// A closed tab cannot send. Browser alerts come from the server, see WatchCenter.
export const away = {
  possible: false,
  allowed: async () => false,
  ask: async () => false,
  start: async (_ids: string[]) => {},
  stop: async () => {},
  onOpen: (_room: (room: string) => void) => () => {},
}
