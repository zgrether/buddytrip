import { TRPCError } from "@trpc/server";
import { CREW_REFUSAL_WORD, GAME_REFUSAL_WORD, inviteNoteLinkWords, lastOrganizerWords, NO_ACCESS_WORD } from "@/lib/vocabulary";
import { rowOrThrow } from "./rowOrThrow";

interface DbError {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

const WORDS: Record<string, string | undefined> = { ...CREW_REFUSAL_WORD, ...GAME_REFUSAL_WORD };

/**
 * A database refusal, in words. Our functions and triggers refuse with 55000 and a HINT that names the reason;
 * 42501 is no right to do it. Anything else is a failure, not a refusal: null.
 */
export function dbRefusal(error: DbError): TRPCError | null {
  if (error.code === "42501") return new TRPCError({ code: "FORBIDDEN", message: NO_ACCESS_WORD });
  if (error.code !== "55000" || !error.hint) return null;
  if (error.hint === "last_organizer") return new TRPCError({ code: "CONFLICT", message: lastOrganizerWords(error.details ?? "It") });
  if (error.hint === "invite_note_link") return new TRPCError({ code: "CONFLICT", message: inviteNoteLinkWords(error.details ?? "the link") });
  const words = WORDS[error.hint];
  return words ? new TRPCError({ code: "CONFLICT", message: words }) : null;
}

/** What a function or a one-row write returned; its refusal in words; or, when it failed, the retryable error every read uses. `none`: when nothing came back. */
export function answerOrThrow<T>(result: { data: T; error: DbError | null }, what: string, none: { code: TRPCError["code"]; message: string } = { code: "INTERNAL_SERVER_ERROR", message: `Nothing came back for the ${what}. Try again.` }): NonNullable<T> {
  const refused = result.error && dbRefusal(result.error);
  if (refused) throw refused;
  return rowOrThrow(result, none, what);
}

/** The same for a call that returns nothing. */
export function doneOrThrow(result: { error: DbError | null }, what: string): void {
  answerOrThrow({ data: true, error: result.error }, what);
}

/** An UPDATE a policy hides changes no row and is no error. Here that is a refusal. */
export function changedOrThrow(result: { count: number | null; error: DbError | null }, what: string): void {
  doneOrThrow(result, what);
  if (result.count === null) throw new Error(`the write to the ${what} didn't ask for a count`);
  if (result.count === 0) throw new TRPCError({ code: "FORBIDDEN", message: NO_ACCESS_WORD });
}
