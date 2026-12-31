import { TRPCError } from "@trpc/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase-admin";
import { sendEmail } from "@/lib/email";
import { roundIsIn } from "@/lib/golf";
import { inviteEmail, type InviteMail } from "@/lib/inviteEmail";
import type { EVENT_KINDS } from "@/lib/storedNames";
import { afterResponse } from "./afterResponse";
import { addressHash, addressKeyPrint } from "./addressHash";
import { stopLinks } from "./stopLink";
import { answerOrThrow, doneOrThrow } from "./dbRefusal";
import { readGame, resultMoved, resultOf, toGame } from "./playedGames";

/**
 * The worker (P1-21): does what the database queued in `events`. It runs with the service role, so only where
 * that key is set, which is Production.
 *
 * Two things start it. The schedule in the database calls `/api/worker` when something is due (migration 006),
 * and `nudgeWorker` runs it after the response of a request that queued something someone is waiting for.
 */

interface WorkerEvent {
  id: number;
  kind: (typeof EVENT_KINDS)[number];
  payload: Record<string, string>;
  status: "claimed" | "dead";
  attempts: number;
  last_error: string | null;
}
/** "postponed": it is back in the queue for later, so there is nothing to finish. */
type Handler = (admin: SupabaseClient, event: WorkerEvent) => Promise<void | "postponed">;

/** Null for a game deleted since. The database is still asked, so the event ends the way it would for any other. */
const rowOrNull = (admin: SupabaseClient, gameId: string) =>
  readGame(admin, gameId).catch((e) => {
    if (e instanceof TRPCError && e.code === "FORBIDDEN") return null;
    throw e;
  });

const HANDLERS: Partial<Record<WorkerEvent["kind"], Handler>> = {
  /** Deletes a crew for good, 30 days on. One that was brought back is left alone: `purge_crew` checks. */
  crew_purge: async (admin, { payload }) => {
    const { error } = await admin.rpc("purge_crew", { p_crew_id: payload.crewId });
    if (error) throw new Error(error.message);
  },
  /**
   * P5-04 puts the calculation here: work out the stage's rows, then `write_standings` with this event's id and
   * attempt. Until then an event ends with nothing written, and the stage's `standings_computed_at` stays null,
   * which is how P5-04 finds the stages to work out first.
   */
  standings_compute: async () => {},
  /**
   * A game that finishes by itself, or a correction nobody came back to, saved as Save scoring changes would. The
   * database says whether it's time, and again as it saves the result. A correction that changed nothing it closes
   * itself, and answers "never".
   */
  game_finish: async (admin, { id, attempts, payload }) => {
    const claim = { p_event_id: id, p_attempt: attempts };
    for (let tries = 1; ; tries++) {
      // Golf is due seven days after its last score once the round is in, and what that means is worked out here,
      // by the same rules as the screens. The database keeps the days.
      const row = await rowOrNull(admin, payload.gameId);
      const roundIn = !!row && roundIsIn(toGame(row));
      const step: "finish" | "later" | "never" | "lost" = answerOrThrow(await admin.rpc("game_finish_step", { ...claim, p_round_in: roundIn }), "game");
      if (step === "never") return;
      if (step !== "finish") return "postponed";
      if (!row) throw new Error("the game wasn't there to read");
      let result;
      try {
        result = resultOf(row);
      } catch (e) {
        // Nothing to store, such as every score cleared. Another try would find the same, so it stays open. In a
        // correction the next change queues another look.
        if (e instanceof TRPCError && e.code === "PRECONDITION_FAILED") return;
        throw e;
      }
      // No scores key: the database gives one only to a login. A score can't slip in all the same, because it calls
      // the ask off, or starts the days again, and finish_game_itself looks for that with the game held.
      const saved = await admin.rpc("finish_game_itself", { ...claim, p_version: result.version, p_scores_key: null, p_results: result.results, p_matches: result.matches, p_round_in: roundIn });
      // Someone scored (false), or changed the game, while this was worked out.
      if (tries < 3 && (saved.data === false || resultMoved(saved.error))) continue;
      doneOrThrow(saved, "game");
      if (saved.data === false) throw new Error("the game kept changing"); // not done: it goes back in the queue
      return;
    }
  },
  /**
   * One invite. What goes in it is read now, not when it was asked for, and it goes once however often this runs. In two
   * steps, because only we can make the hash the stop list is kept by: the database says where it goes, and gives the
   * words for that address's hash. With no key it throws, and is tried again.
   */
  email_send: async (admin, { id, attempts, payload }) => {
    const claim = { p_event_id: id, p_attempt: attempts };
    const where = await admin.rpc("invite_send_address", claim);
    doneOrThrow(where, "invite's address");
    const address = where.data as string | null;
    if (address === null) return; // they joined, were removed or had their email corrected: the database has dropped it
    const hash = addressHash(address);
    const read = await admin.rpc("invite_to_send", { ...claim, p_address_hash: hash, p_key_print: addressKeyPrint() });
    // The key is missing or isn't the one it has seen: in its own words, for whoever reads `last_error`.
    if (read.error?.code === "22023") throw new Error(read.error.message);
    doneOrThrow(read, "invite to send");
    const mail = read.data as InviteMail | null;
    if (!mail) return; // they said stop, or have had three today: dropped too
    if (mail.to !== address) throw new Error("the address changed as it was sent");
    const result = await sendEmail({ to: mail.to, ...inviteEmail(mail, stopLinks(hash)) }, `invite/${payload.inviteSendId}`);
    if (result.outcome === "wait") {
      doneOrThrow(await admin.rpc("postpone_event", { ...claim, p_until: result.until.toISOString(), p_reason: result.why }), "invite");
      return "postponed";
    }
    if (result.outcome === "refused") console.error(`[worker] email_send ${id} refused: ${result.why}`);
    doneOrThrow(await admin.rpc("end_invite_send", { ...claim, p_outcome: ENDED[result.outcome] }), "invite");
  },
};
const ENDED = { sent: "sent", held: "dropped", refused: "refused" } as const;

const BATCH = 10;
/** Stop claiming here, so that the last batch ends inside the route's 60 seconds. */
const CLAIM_FOR_MS = 35_000;

export interface WorkerRun {
  done: number;
  failed: number;
  postponed: number;
  dead: number;
}

/** Works until nothing is due. An event can wait on another with its key, so an empty claim is the only end. */
export async function runWorker(admin: SupabaseClient = createAdminClient(), handlers = HANDLERS): Promise<WorkerRun> {
  const run: WorkerRun = { done: 0, failed: 0, postponed: 0, dead: 0 };
  const stopAt = Date.now() + CLAIM_FOR_MS;
  while (Date.now() < stopAt) {
    const events: WorkerEvent[] = answerOrThrow(await admin.rpc("claim_events", { p_limit: BATCH }), "events");
    if (events.length === 0) break;
    await Promise.all(events.map(async (event) => { run[await work(admin, handlers, event)]++; }));
  }
  return run;
}

async function work(admin: SupabaseClient, handlers: typeof HANDLERS, event: WorkerEvent): Promise<keyof WorkerRun> {
  const name = `${event.kind} ${event.id}`;
  // Claimed five times and never ended: the worker died on it each time.
  if (event.status === "dead") {
    console.error(`[worker] ${name} given up: ${event.last_error ?? "it never finished"}`);
    return "dead";
  }
  let error: string | null = null;
  try {
    const handler = handlers[event.kind];
    if (!handler) throw new Error(`nothing handles ${event.kind}`);
    if ((await handler(admin, event)) === "postponed") return "postponed";
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const ended = await admin.rpc("finish_event", { p_event_id: event.id, p_attempt: event.attempts, p_error: error });
  // Not ended: its claim runs out in five minutes and it goes again. The rest of the batch carries on.
  if (ended.error) error = `not ended: ${ended.error.message}`;
  if (error === null) return "done";
  console.error(`[worker] ${name} failed (try ${event.attempts}): ${error}`);
  return ended.data === "dead" ? "dead" : "failed";
}

/** After the response, do what this request queued. Never fails the request; the schedule is the backstop. */
export async function nudgeWorker(): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  await afterResponse(async () => {
    try {
      await runWorker();
    } catch (e) {
      console.error("[worker] nudge failed:", e);
    }
  });
}
