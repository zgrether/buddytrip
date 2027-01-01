import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fits, type CrewFit } from "@/lib/gameCrew";
import { CREW_COLORS, CREW_MARKS, CREW_ROLES, type CrewColor, type CrewMark } from "@/lib/storedNames";
import { answerOrThrow, changedOrThrow, doneOrThrow } from "../lib/dbRefusal";
import { emailCheck } from "../lib/emailCheck";
import { inviteSaved, wouldSend } from "../lib/sendInvites";
import { rowsOrThrow } from "../lib/rowOrThrow";
import { refuseStopped } from "../lib/stoppedEmails";
import { authedProcedure, router } from "../trpc";

/**
 * A game with no crew gets one (P2-08; GAME_LOOP.md section 5b): one of mine, or a new one made from the game. Only
 * the person whose game it is can, and it can't be undone. The database says so (migration 015).
 */

const game = z.object({ gameId: z.uuid() });
const name = z.string().trim().min(1).max(80);
const email = z.string().trim().max(320);

interface MyCrew {
  id: string;
  name: string;
  color: CrewColor;
  mark: CrewMark;
  archived_at: string | null;
  deleted_at: string | null;
  people: { id: string; name: string }[];
}

/** The crews I'm a member of now. */
const crewsOf = (supabase: SupabaseClient, me: string) =>
  supabase.from("people").select("id, crew:crews!people_crew_id_fkey!inner(id, name, color, mark, archived_at, deleted_at, people:people!people_crew_id_fkey(id, name))")
    .eq("account_id", me).eq("state", "member").in("crew.people.state", ["member", "pending"]).order("created_at").order("name", { referencedTable: "crew.people" })
    .overrideTypes<{ id: string; crew: MyCrew }[], { merge: false }>();
/** Which of the names is who in each. When I'm playing, no name is me. */
const fitting = (mine: Awaited<ReturnType<typeof crewsOf>>, names: { id: string; name: string }[], playing: boolean): CrewFit[] =>
  rowsOrThrow(mine, "crews").filter(({ crew }) => !crew.archived_at && !crew.deleted_at).map(({ id: myId, crew: { people, id, name, color, mark } }) => {
    const others = people.filter((p) => p.id !== myId);
    return { id, name, color, mark, myPersonId: myId, count: people.length, some: others.slice(0, 3).map((p) => p.name), seats: fits(names, playing ? others : people) };
  });

/** The same, for a game's typed names. */
async function crewsFor(supabase: SupabaseClient, me: string, gameId: string): Promise<CrewFit[]> {
  const [players, mine] = await Promise.all([
    supabase.from("game_players").select("id, name, account_id").eq("game_id", gameId).order("seat").overrideTypes<{ id: string; name: string | null; account_id: string | null }[], { merge: false }>(),
    crewsOf(supabase, me),
  ]);
  const seats = rowsOrThrow(players, "players");
  const names = seats.filter((p) => p.account_id !== me).map((p) => ({ id: p.id, name: p.name ?? "" }));
  return fitting(mine, names, seats.some((p) => p.account_id === me));
}

/** Whether I've said Not now on any game of mine. One that has gone in a crew since is still mine, as the one who made it. */
async function saidNotNow(supabase: SupabaseClient, me: string): Promise<boolean> {
  const found = await Promise.all([
    supabase.from("games").select("id").eq("crew_declined", true).eq("owner_account_id", me).limit(1),
    supabase.from("games").select("id, by:people!games_created_by_fkey!inner(account_id)").eq("crew_declined", true).eq("by.account_id", me).limit(1),
  ]);
  return found.some((games) => rowsOrThrow<{ id: string }>(games, "games").length > 0);
}

export const gameCrewRouter = router({
  /**
   * What a finished game asks. The one crew of mine that everyone in it is in (`crew_for_game`), or everyone but one
   * (`crew_but_one`: the player with no seat here is the guest), or to make a crew when there's neither, unless I've said Not now on any game of mine (Zach, 29 Dec). Nothing when more
   * than one has. After Not now the screen doesn't ask about that game at all.
   */
  suggest: authedProcedure.input(game).query(async ({ ctx: { supabase, user }, input: { gameId } }) => {
    const fit = async (ask: "crew_for_game" | "crew_but_one") => rowsOrThrow<{ crew_id: string; player_id: string; person_id: string }>(await supabase.rpc(ask, { p_game_id: gameId }), "crew");
    const [all, crews] = await Promise.all([fit("crew_for_game"), crewsFor(supabase, user.id, gameId)]);
    const offer = (found: typeof all) => {
      const crew = found.length > 0 && crews.find((c) => c.id === found[0].crew_id);
      if (!crew) return null;
      const { id, name, color, mark } = crew;
      return { ask: "add" as const, crew: { id, name, color, mark }, seats: found.map((f) => ({ id: f.player_id, personId: f.person_id })) };
    };
    const whole = offer(all);
    if (whole) return whole;
    if (crews.some((c) => c.seats.every((s) => s.people > 0))) return null;
    const butOne = crews.length > 0 && offer(await fit("crew_but_one"));
    if (butOne) return butOne;
    if (await saidNotNow(supabase, user.id)) return null;
    return { ask: "make" as const };
  }),

  /** Which crew? */
  crews: authedProcedure.input(game).query(({ ctx, input }) => crewsFor(ctx.supabase, ctx.user.id, input.gameId)),

  /** The same before the game is there: the names typed on Who's playing, and whether I'm playing. */
  crewsWith: authedProcedure
    .input(z.object({ names: z.array(z.object({ id: z.uuid(), name })).max(200), playing: z.boolean() }))
    .query(async ({ ctx, input }) => fitting(await crewsOf(ctx.supabase, ctx.user.id), input.names, input.playing)),

  /** Into a crew of mine. A seat with no person stays a name. Sent twice, the second does nothing. */
  put: authedProcedure
    .input(game.extend({ crewId: z.uuid(), seats: z.array(z.object({ id: z.uuid(), personId: z.uuid() })).max(200) }))
    .mutation(async ({ ctx, input }) => {
      doneOrThrow(await ctx.supabase.rpc("put_game_in_crew", { p_game_id: input.gameId, p_crew_id: input.crewId, p_seats: input.seats }), "game");
    }),

  /**
   * A new crew, which the game goes in. Everyone given an email is invited and emailed, and joins by tapping Join. Sent
   * twice, it answers the crew it made. A game that was in another crew already answers that one, and nobody is emailed.
   */
  make: authedProcedure
    .input(game.extend({
      /** Made on the phone, and how a crew made now is told from one the game already had. */
      crewId: z.uuid().default(() => crypto.randomUUID()),
      name, color: z.enum(CREW_COLORS), mark: z.enum(CREW_MARKS),
      /** `id` is the seat they take over: none for someone who wasn't in the game. */
      people: z.array(z.object({ id: z.uuid().optional(), name, email, role: z.enum(CREW_ROLES) })).max(200),
    }))
    .mutation(async ({ ctx, input }) => {
      await refuseStopped(ctx.user.id, input.people.map((p) => p.email));
      const crewId: string = answerOrThrow(
        await ctx.supabase.rpc("create_crew_from_game", { p_game_id: input.gameId, p_name: input.name, p_color: input.color, p_mark: input.mark, p_people: input.people, p_crew_id: input.crewId }),
        "crew",
      );
      if (crewId === input.crewId) await inviteSaved(ctx, crewId, input.people.map((p) => p.email));
      return { crewId };
    }),

  /** Not now: this game doesn't ask again, on any phone. */
  decline: authedProcedure.input(game).mutation(async ({ ctx, input }) => {
    changedOrThrow(await ctx.supabase.from("games").update({ crew_declined: true }, { count: "exact" }).eq("id", input.gameId).is("crew_id", null), "game");
  }),

  /** As `people.checkEmail`, for a crew that isn't made yet: from a game, or from the Crews tab. */
  checkEmail: authedProcedure.input(z.object({ gameId: z.uuid().optional(), email })).query(async ({ ctx, input: { gameId, email } }) => ({
    has: await (gameId
      ? emailCheck("email_has_account_for_game", { p_asker: ctx.user.id, p_game_id: gameId, p_email: email })
      : emailCheck("email_has_account_for_new_crew", { p_asker: ctx.user.id, p_email: email })),
    sends: wouldSend(email),
  })),
});
