/** Where the screens of one game live. */
export const HOME = "/";
export const YOU = "/you";
export const gamePath = (gameId: string) => `/game/${gameId}`;
export const settingsPath = (gameId: string) => `${gamePath(gameId)}/settings`;

/** + Start's steps, as `useOverlay` names them: it opens over any page. */
export const START = "start";
export const START_CREW = "start.crew";
const WHO = "start.who";
/** In place of a crew's id. */
export const NO_CREW = "none";
export const whoStep = (sheetId: string, crewId: string | null) => `${WHO}.${sheetId}.${crewId ?? NO_CREW}`;

/** Golf's own steps. The course picker opens over the first, and the handicaps over the last. */
export const GOLF_STEPS = ["how", "course", "who", "options", "handicaps"] as const;
export type GolfStep = (typeof GOLF_STEPS)[number];
const GOLF = "start.golf";
export const golfStep = (step: GolfStep, crewId: string | null) => `${GOLF}.${step}.${crewId ?? NO_CREW}`;

export type StartAt = { step: "what"; crews: boolean } | { step: "who"; sheetId: string; crewId: string } | { step: "golf"; on: GolfStep; crewId: string };
/** Where + Start is, or null when it isn't open. */
export function startAt(open: string | null): StartAt | null {
  if (open === START || open === START_CREW) return { step: "what", crews: open === START_CREW };
  if (open?.startsWith(`${GOLF}.`)) {
    const [step, crewId] = open.slice(GOLF.length + 1).split(".");
    const on = GOLF_STEPS.find((s) => s === step);
    return on && crewId ? { step: "golf", on, crewId } : null;
  }
  const [sheetId, crewId] = open?.startsWith(`${WHO}.`) ? open.slice(WHO.length + 1).split(".") : [];
  return sheetId && crewId ? { step: "who", sheetId, crewId } : null;
}
