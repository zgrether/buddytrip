/** Where the screens of one game live. */
export const HOME = "/";
export const START = "/start";
export const YOU = "/you";
/** In place of a crew's id. */
export const NO_CREW = "none";
export const whoPath = (sheetId: string, crewId: string | null) => `${START}/${sheetId}?crew=${crewId ?? NO_CREW}`;
export const gamePath = (gameId: string) => `/game/${gameId}`;
export const settingsPath = (gameId: string) => `${gamePath(gameId)}/settings`;
