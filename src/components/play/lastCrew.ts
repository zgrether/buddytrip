/** The crew the next game begins with, on this phone: the one last picked in + Start, or at Start. `NO_CREW` is one too. */
const key = (accountId: string) => `pmdf.startCrew.v1:${accountId}`;
export const lastCrew = (accountId: string) => localStorage.getItem(key(accountId));
export const rememberCrew = (accountId: string, crewId: string) => localStorage.setItem(key(accountId), crewId);

/** The game + New crew at Start began. The crew made from it is the next game's too; one made from any other game isn't. */
const MAKING = "pmdf.startNewCrew.v1";
export const makingCrewFrom = (gameId: string) => sessionStorage.setItem(MAKING, gameId);
export function rememberMade(accountId: string, gameId: string, crewId: string) {
  if (sessionStorage.getItem(MAKING) !== gameId) return;
  sessionStorage.removeItem(MAKING);
  rememberCrew(accountId, crewId);
}
