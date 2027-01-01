import { z } from "zod";
import { countedHoles, strokeCard } from "@/lib/playedGame";
import { GOLF_FORMAT_IDS } from "@/lib/golf";
import type { FinishedGame, HomeItem } from "@/lib/home";
import { scoreText } from "@/components/parts/scoreText";
import type { CrewColor, CrewMark, CrewRole, PersonMark, PersonState } from "@/lib/storedNames";
import { holesOf } from "@/lib/strokePlayConfig";
import { requireAccess } from "../access";
import { answerOrThrow } from "../lib/dbRefusal";
import { LIVE_PARTS, toCard, type CardRow } from "../lib/gameCards";
import { FINISHED_PARTS, toFinished, type FinishedParts } from "../lib/finishedGames";
import { pageOf, rowsAfter } from "../lib/keyset";
import { rowsOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, router } from "../trpc";

/**
 * The Crews tab and a crew's page (P3-02; CREW_PAGES.md section 4). A trip's and a competition's games are on theirs, so
 * none of these has them.
 */

const crew = z.object({ crewId: z.uuid() });
/** As Home: each one has a live channel of its own. */
const OPEN_GAMES = 20;
/** The games that have a screen: on a score sheet, or a format of golf. */
const PLAYABLE = `sheet.not.is.null,game_type_id.in.(${GOLF_FORMAT_IDS.join(",")})`;

/** A finished game in a crew's History. */
export interface CrewGame extends Omit<FinishedGame, "crew"> {
  course: string | null;
  /** How many holes a round of stroke play was ranked on. Null for anything else. */
  holes: number | null;
  /** In the order they sat. `score` is their side's; null where there is only who won, or for someone with no result. */
  players: { id: string; personId: string | null; name: string; score: string | null; placed: boolean; first: boolean }[];
}

interface OpenRow extends CardRow {
  id: string;
  name: string | null;
  status: string;
  created_at: string;
  started_at: string | null;
}
interface HistoryRow extends FinishedParts {
  id: string;
  name: string | null;
  finished_at: string;
  config: Record<string, unknown>;
  scorecard_schema: Parameters<typeof holesOf>[0];
  course: { name: string } | null;
  scored: { count: number }[];
}
/** A crew's games: finished, on, or ready to score. One still being set up isn't one yet. */
const GAMES = "status.in.(active,complete),and(status.eq.pending,scoring_enabled.eq.true)";
interface Stats {
  games: number;
  rounds: number;
  since: string | null;
  people: { id: string; name: string; state: PersonState; played: number; won: number; rounds: number }[];
}

export const crewPageRouter = router({
  /** My crews, the one last played in first, with how many people wait for my yes, and how many are in Archived crews. */
  list: authedProcedure.query(async ({ ctx }) => {
    const [mine, deleted] = await Promise.all([
      ctx.supabase.rpc("my_crews"),
      ctx.supabase.from("crews").select("id").not("deleted_at", "is", null),
    ]);
    const rows = rowsOrThrow<{ id: string; name: string; color: CrewColor; mark: CrewMark; archived_at: string | null; people: number; others: string[]; played_at: string | null; waiting: number }>(mine, "crews");
    const crews = rows.filter((c) => !c.archived_at).map(({ id, name, color, mark, people, others, played_at, waiting }) => ({ id, name, color, mark, people, others, playedAt: played_at, waiting }));
    return { crews, archived: rows.length - crews.length + rowsOrThrow(deleted, "crews").length };
  }),

  /** Archived crews: mine that are archived, and the deleted ones I can still restore. Only an admin is shown a deleted one. */
  archived: authedProcedure.query(async ({ ctx }) => {
    const rows = rowsOrThrow(
      await ctx.supabase.from("crews").select("id, name, color, mark, archived_at, deleted_at, games(count)")
        .or("archived_at.not.is.null,deleted_at.not.is.null").or(GAMES, { referencedTable: "games" })
        .order("name").order("id")
        .overrideTypes<{ id: string; name: string; color: CrewColor; mark: CrewMark; archived_at: string | null; deleted_at: string | null; games: { count: number }[] }[], { merge: false }>(),
      "crews",
    );
    const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
    const one = ({ id, name, color, mark }: (typeof rows)[number], at: string) => ({ id, name, color, mark, at });
    return {
      archived: rows.flatMap((c) => (c.archived_at && !c.deleted_at ? [{ ...one(c, c.archived_at), games: c.games[0]?.count ?? 0 }] : [])).sort(newest),
      // Its games can't be read, so nothing is said about them.
      deleted: rows.flatMap((c) => (c.deleted_at ? [one(c, c.deleted_at)] : [])).sort(newest),
    };
  }),

  /** What ending it would do: how many games it has, and how many of those are on. */
  ending: authedProcedure.input(crew).query(async ({ ctx, input: { crewId } }) => {
    await requireAccess(ctx, "crew", crewId, "manage");
    const count = () => ctx.supabase.from("games").select("id", { count: "exact", head: true }).eq("crew_id", crewId);
    const [games, on] = await Promise.all([count().or(GAMES), count().or(GAMES).neq("status", "complete")]);
    rowsOrThrow({ ...games, data: [] }, "games");
    rowsOrThrow({ ...on, data: [] }, "games");
    return { games: games.count ?? 0, on: on.count ?? 0 };
  }),

  /** The Welcome card's three. The week is the last seven days. */
  numbers: authedProcedure.input(crew).query(async ({ ctx, input: { crewId } }) => {
    await requireAccess(ctx, "crew", crewId, "see");
    const count = () => ctx.supabase.from("games").select("id", { count: "exact", head: true }).eq("crew_id", crewId).is("trip_id", null).is("competition_id", null).or(PLAYABLE);
    const read = await Promise.all([
      count().eq("status", "complete"),
      count().eq("status", "active"),
      count().eq("status", "complete").gte("finished_at", new Date(Date.now() - 7 * 86_400_000).toISOString()),
    ]);
    for (const r of read) rowsOrThrow({ ...r, data: [] }, "games");
    const [played, on, week] = read.map((r) => r.count ?? 0);
    return { played, on, week };
  }),

  /** What is on, as Home has it: the live ones, and those nobody has scored in yet. */
  current: authedProcedure.input(crew).query(async ({ ctx, input: { crewId } }) => {
    await requireAccess(ctx, "crew", crewId, "see");
    const [games, me] = await Promise.all([
      ctx.supabase.from("games").select(`id, name, status, created_at, started_at, ${LIVE_PARTS}`)
        .eq("crew_id", crewId).is("trip_id", null).is("competition_id", null)
        .in("status", ["active", "pending"]).or("status.eq.active,scoring_enabled.eq.true").or(PLAYABLE)
        .order("status").order("created_at", { ascending: false }).order("id").limit(OPEN_GAMES)
        .overrideTypes<OpenRow[], { merge: false }>(),
      ctx.supabase.from("people").select("id, role, crew:crews!people_crew_id_fkey!inner(id, name, color, mark)")
        .eq("crew_id", crewId).eq("account_id", ctx.user.id).eq("state", "member")
        .overrideTypes<{ id: string; role: CrewRole; crew: NonNullable<HomeItem["crew"]> }[], { merge: false }>(),
    ]);
    const [mine] = rowsOrThrow(me, "crew");
    return {
      current: rowsOrThrow(games, "games").map((g): HomeItem => ({
        id: g.id, kind: "game", title: g.name, state: g.status, locked: false, startsOn: null, endsOn: null, at: g.started_at ?? g.created_at,
        crew: mine?.crew ?? null, gameTypeId: g.game_type_id, sheet: g.sheet, game: toCard(g, ctx.user.id, mine),
      })),
    };
  }),

  /** The finished ones, the newest first. `mine`: only those I played in. */
  history: authedProcedure
    .input(crew.extend({ mine: z.boolean(), cursor: z.object({ value: z.string(), id: z.uuid() }).nullish(), limit: z.number().int().min(1).max(50).default(30) }))
    .query(async ({ ctx, input: { crewId, mine, cursor, limit } }) => {
      await requireAccess(ctx, "crew", crewId, "see");
      const parts = `id, name, finished_at, config, scorecard_schema, course:courses!games_course_id_fkey(name), scored:score_entries(count), ${FINISHED_PARTS}` as const;
      let query = ctx.supabase.from("games").select(mine ? `${parts}, me:game_players!inner(person:people!inner(account_id))` : parts)
        .eq("crew_id", crewId).is("trip_id", null).is("competition_id", null).eq("status", "complete").or(PLAYABLE)
        .not("finished_at", "is", null).not("scored.value", "is", null);
      if (mine) query = query.eq("me.person.account_id", ctx.user.id);
      if (cursor) query = query.lte("finished_at", cursor.value).or(rowsAfter("finished_at", "down", cursor));
      const rows = rowsOrThrow(await query.order("finished_at", { ascending: false }).order("id").limit(limit + 1).overrideTypes<HistoryRow[], { merge: false }>(), "games");
      const { page, next } = pageOf(rows, limit, (g) => g.finished_at);

      // A round everyone finished was ranked on all its holes. One that somebody didn't is worth reading: it's rare.
      const strokes = page.filter((g) => g.game_type_id === "gtt_stroke_play");
      const holes = new Map(strokes.map((g) => [g.id, holesOf(g.scorecard_schema).length]));
      const short = strokes.filter((g) => (g.scored[0]?.count ?? 0) < g.players.length * holes.get(g.id)!);
      await Promise.all(short.map(async (g) => {
        const scores = rowsOrThrow<{ player_id: string; unit_label: string; value: number }>(
          await ctx.supabase.from("score_entries").select("player_id, unit_label, value").eq("game_id", g.id).not("value", "is", null).not("player_id", "is", null).limit(1000), "scores",
        );
        const round = {
          competitionId: null, config: g.config, scorecardSchema: g.scorecard_schema as Parameters<typeof strokeCard>[0]["scorecardSchema"],
          players: g.players.map((p) => ({ id: p.id, strokes: null })) as unknown as Parameters<typeof countedHoles>[0]["players"],
          scores: scores.map((s) => ({ unitId: s.player_id, label: s.unit_label, value: s.value, at: "" })),
        };
        holes.set(g.id, countedHoles(round, strokeCard(round)).length);
      }));

      return {
        games: page.map((g): CrewGame => {
          const { players, ...game } = toFinished(g);
          const results = new Map(g.results.map((r) => [(r.player_id ?? r.play_group_id)!, r]));
          return {
            ...game, id: g.id, title: g.name, at: g.finished_at, course: g.course?.name ?? null, holes: holes.get(g.id) ?? null,
            players: players.map((p) => {
              const result = results.get(p.id) ?? (p.groupId ? results.get(p.groupId) : undefined);
              return { id: p.id, personId: p.personId, name: p.name, score: result?.raw_score == null ? null : scoreText(result.raw_score), placed: !!result, first: result?.position === 1 };
            }),
          };
        }),
        nextCursor: next,
      };
    }),

  /** Who has played and won what (migration 016). */
  stats: authedProcedure.input(crew).query(async ({ ctx, input: { crewId } }) => {
    const [stats, faces] = await Promise.all([
      ctx.supabase.rpc("crew_stats", { p_crew_id: crewId }),
      ctx.supabase.from("people").select("id, account:accounts!inner(avatar_mark, avatar_url)").eq("crew_id", crewId).eq("state", "member")
        .overrideTypes<{ id: string; account: { avatar_mark: PersonMark | null; avatar_url: string | null } }[], { merge: false }>(),
    ]);
    const { people, ...counts }: Stats = answerOrThrow(stats, "stats");
    const face = new Map(rowsOrThrow(faces, "people").map((p) => [p.id, p.account]));
    return { ...counts, people: people.map((p) => ({ ...p, mark: face.get(p.id)?.avatar_mark ?? null, photo: face.get(p.id)?.avatar_url ?? null })) };
  }),
});
