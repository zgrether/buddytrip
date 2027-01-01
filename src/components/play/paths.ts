import { NO_CREW } from "@/lib/home";

/** Where the screens of one game live. */
export const HOME = "/";
export const YOU = "/you";
export const YOUR_GAMES = "/you/games";
export const CREWS = "/crews";
export const CREW_TABS = ["current", "stats", "history"] as const;
export type CrewTab = (typeof CREW_TABS)[number];
export const crewPath = (crewId: string, tab: CrewTab = "current") => `${CREWS}/${crewId}${tab === "current" ? "" : `/${tab}`}`;
/** The card over a crew's page, once, for someone who just joined it by an invite. */
export const CREW_WELCOME = "welcome";
export const crewJoinedPath = (crewId: string) => `${crewPath(crewId)}#${CREW_WELCOME}`;
export const crewSettingsPath = (crewId: string) => `${CREWS}/${crewId}/settings`;
export const crewMembersPath = (crewId: string) => `${CREWS}/${crewId}/members`;
export const crewPastPath = (crewId: string) => `${crewMembersPath(crewId)}/past`;
/** What an invite's link opens. */
export const INVITE = "/invite";
export const invitePath = (token: string) => `${INVITE}?token=${encodeURIComponent(token)}`;
/** The archived and the deleted ones. */
export const CREWS_ARCHIVED = `${CREWS}/archived`;
/** The crew an address is a page of, or null. */
export const crewOf = (path: string) => (path.startsWith(`${CREWS}/`) && path !== CREWS_ARCHIVED ? path.slice(CREWS.length + 1).split("/")[0] || null : null);
/** The crew's page an address is, and which tab of it, or null. */
export function crewAt(path: string): { crewId: string; tab: CrewTab } | null {
  const crewId = crewOf(path);
  const tab = crewId && CREW_TABS.find((t) => crewPath(crewId, t) === path);
  return tab ? { crewId, tab } : null;
}
export const gamePath = (gameId: string) => `/game/${gameId}`;
export const settingsPath = (gameId: string) => `${gamePath(gameId)}/settings`;

/** + Start's steps, as `useOverlay` names them: it opens over any page. */
export const START = "start";
export const START_CREW = "start.crew";
const WHO = "start.who";
export { NO_CREW };
const ASK = "crew";
/** `ask`: Which crew? is open over it. */
export const whoStep = (sheetId: string, crewId: string | null, ask = false) => `${WHO}.${sheetId}.${crewId ?? NO_CREW}${ask ? `.${ASK}` : ""}`;

/** Finish, asked first: on the sheet, and behind the gear. */
export const FINISH = "finish";

/** A game with no crew: Which crew?, who a typed name is, and a new one. */
export const GAME_CREW = "crew";
const CREW_WHO = "crew.who.";
export const crewWho = (playerId: string) => CREW_WHO + playerId;
export const CREW_NEW = "crew.new";
export const CREW_ICON = "crew.new.icon";
export const CREW_ADD = "crew.new.add";
const CREW_PERSON = "crew.new.person.";
export const crewPerson = (id: string) => CREW_PERSON + id;
const after = (open: string | null, step: string) => (open?.startsWith(step) ? open.slice(step.length) : null);
export const crewWhoAt = (open: string | null) => after(open, CREW_WHO);
export const crewPersonAt = (open: string | null) => after(open, CREW_PERSON);

/** Golf's own steps. The course picker opens over the first, the handicaps over the last, and Which crew? over the one with Start. */
export const GOLF_STEPS = ["how", "course", "who", "options", "handicaps", "crew"] as const;
export type GolfStep = (typeof GOLF_STEPS)[number];
const GOLF = "start.golf";
export const golfStep = (step: GolfStep, crewId: string | null) => `${GOLF}.${step}.${crewId ?? NO_CREW}`;

export type StartAt = { step: "what"; crews: boolean } | { step: "who"; sheetId: string; crewId: string; ask: boolean } | { step: "golf"; on: GolfStep; crewId: string };
/** Where + Start is, or null when it isn't open. */
export function startAt(open: string | null): StartAt | null {
  if (open === START || open === START_CREW) return { step: "what", crews: open === START_CREW };
  if (open?.startsWith(`${GOLF}.`)) {
    const [step, crewId] = open.slice(GOLF.length + 1).split(".");
    const on = GOLF_STEPS.find((s) => s === step);
    return on && crewId ? { step: "golf", on, crewId } : null;
  }
  const [sheetId, crewId, ask] = open?.startsWith(`${WHO}.`) ? open.slice(WHO.length + 1).split(".") : [];
  return sheetId && crewId ? { step: "who", sheetId, crewId, ask: ask === ASK } : null;
}
