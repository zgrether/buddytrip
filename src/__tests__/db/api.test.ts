import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthData, SharedUser } from "../helpers/global-setup";
import { deleteTestCrew } from "../helpers/sweepLeakedCrews";

/**
 * The baseline through the real doors: PostgREST, sign-up and Realtime, on the local stack. The rules have
 * their own tests (*.guard.test.ts, in plain SQL); here is what only the API can get wrong.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const signedIn = (u: SharedUser) => createClient(URL, ANON, { ...options, accessToken: async () => u.access_token });
const signedOut = createClient(URL, ANON, options);
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);

const owner = signedIn(users.owner);
const outsider = signedIn(users.outsider);
const clients: SupabaseClient[] = [owner, outsider, signedOut, admin];

const must = <T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
};

let crew: string;
let person: string;
let comp: string;
let stage: string;
let teams: string[];
let game: string;
let player: string;
let group: string;

beforeAll(async () => {
  crew = must(await owner.rpc("create_crew", { p_name: "API test crew" })) as string;
  person = must(await owner.from("people").select("id").eq("crew_id", crew).single()).id;
  // A second member, so the owner is the last admin and not the last person (who may leave, taking the crew).
  must(await admin.from("people").insert({ crew_id: crew, account_id: users.member.id, name: "Member", state: "member" }).select("id"));
  comp = must(await owner.rpc("create_competition", { p_crew_id: crew, p_name: "Cup", p_kind: "cup", p_stage_kind: "head_to_head" })) as string;
  stage = must(await owner.from("competition_stages").select("id").eq("competition_id", comp).single()).id;
  teams = must(await owner.from("teams").insert(["red", "blue"].map((c) => ({ competition_id: comp, name: c, short_name: c, color: c }))).select("id")).map((t) => t.id);
  // The id is the client's own: a new game can't be read back in the statement that makes it.
  game = crypto.randomUUID();
  must({ ...(await owner.from("games").insert({ id: game, crew_id: crew, competition_id: comp, stage_id: stage, game_type_id: "gtt_scramble", name: "G" })), data: true });
  group = must(await owner.from("play_groups").insert({ game_id: game }).select("id").single()).id;
  player = must(await owner.from("game_players").insert({ game_id: game, person_id: person, play_group_id: group }).select("id").single()).id;
  must(await owner.from("games").update({ status: "active", scoring_enabled: true }).eq("id", game).select("id"));
});
afterAll(async () => {
  for (const c of clients) await c.removeAllChannels();
  if (crew) await deleteTestCrew(admin, crew);
});

describe("saving the same thing twice (upsert)", () => {
  it("a player's score, and a group's", async () => {
    for (const unit of [{ player_id: player }, { play_group_id: group }]) {
      const key = "player_id" in unit ? "game_id,player_id,unit_label" : "game_id,play_group_id,unit_label";
      for (const value of [4, 5]) {
        const { error } = await owner.from("score_entries").upsert({ game_id: game, ...unit, unit_label: "1", value }, { onConflict: key });
        expect(error).toBeNull();
      }
    }
    const rows = must(await owner.from("score_entries").select("value, submitted_by").eq("game_id", game).eq("unit_label", "1"));
    expect(rows).toEqual([{ value: 5, submitted_by: person }, { value: 5, submitted_by: person }]);
  });

  it("a team member", async () => {
    for (const team_id of teams) {
      const { error } = await owner.from("team_members").upsert({ competition_id: comp, person_id: person, team_id }, { onConflict: "competition_id,person_id" });
      expect(error).toBeNull();
    }
    expect(must(await owner.from("team_members").select("team_id").eq("competition_id", comp))).toEqual([{ team_id: teams[1] }]);
  });

  it("a result", async () => {
    for (const raw_score of [70, 71]) {
      const { error } = await owner.from("game_results").upsert({ game_id: game, player_id: player, value_kind: "rank", raw_score }, { onConflict: "game_id,player_id" });
      expect(error).toBeNull();
    }
    expect(must(await owner.from("game_results").select("raw_score").eq("game_id", game))).toEqual([{ raw_score: 71 }]);
  });
});

describe("who the API answers", () => {
  it("an outsider and someone signed out get nothing", async () => {
    expect(must(await owner.from("games").select("id").eq("id", game))).toHaveLength(1);
    expect(must(await outsider.from("games").select("id").eq("id", game))).toEqual([]);
    expect((await signedOut.from("games").select("id")).error?.code).toBe("42501");
  });

  it("signed out may call invite_preview, and nothing else", async () => {
    const token = must(await owner.from("invites").insert({ crew_id: crew, kind: "crew_link" }).select("token").single()).token;
    expect(must(await signedOut.rpc("invite_preview", { p_token: token }))).toMatchObject([{ status: "ok", crew_name: "API test crew" }]);
    expect((await signedOut.rpc("request_to_join", { p_token: token })).error?.code).toBe("42501");
  });

  it("the private schema isn't served", async () => {
    expect((await owner.rpc("can_see_game", { p_game_id: game })).error?.code).toBe("PGRST202");
    expect((await owner.schema("private").rpc("can_see_game", { p_game_id: game })).error?.code).toBe("PGRST106");
  });

  it("a refusal keeps its hint, which is how the app picks its words", async () => {
    const { error } = await owner.rpc("remove_person", { p_person_id: person });
    expect(error).toMatchObject({ code: "55000", hint: "last_admin" });
  });
});

describe("signing up", () => {
  it("makes an account with the name given, and deleting the login takes it away", async () => {
    const email = `signup-${Date.now()}@guard.test`;
    const made = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name: "New Person" } });
    expect(made.error).toBeNull();
    const login = made.data.user!.id;
    const read = async () => must(await admin.from("accounts").select("display_name").eq("id", login));
    expect(await read()).toEqual([{ display_name: "New Person" }]);
    expect((await admin.auth.admin.deleteUser(login)).error).toBeNull();
    expect(await read()).toEqual([]);
  });
});

describe("row 27, with a real client", () => {
  const join = (client: SupabaseClient, topic: string, heard: unknown[] = []) =>
    new Promise<{ status: string; channel: RealtimeChannel }>((done) => {
      const channel = client.channel(topic, { config: { private: true } });
      channel
        .on("broadcast", { event: "changed" }, (m) => heard.push(m.payload))
        .subscribe((status) => {
          if (status !== "CLOSED") done({ status, channel });
        });
    });

  it("a member hears a score; an outsider's join is refused", async () => {
    await owner.realtime.setAuth(users.owner.access_token);
    await outsider.realtime.setAuth(users.outsider.access_token);
    const heard: { kind?: string; cells?: { value: number }[] }[] = [];
    expect((await join(owner, `game:${game}`, heard)).status).toBe("SUBSCRIBED");
    expect((await join(outsider, `game:${game}`)).status).toBe("CHANNEL_ERROR");
    // Scored until one is heard: Realtime says SUBSCRIBED to the first listener on a newly started server a
    // moment before it is reading the database, and a message sent in that moment is lost. (The app's backstop
    // poll is for exactly this.)
    let hole = 1;
    const score = () => owner.from("score_entries").insert({ game_id: game, player_id: player, unit_label: `${++hole}`, value: 3 }).select("id");
    await expect
      .poll(async () => (must(await score()), heard.find((m) => m.kind === "scores")?.cells?.[0].value), { timeout: 20_000, interval: 500 })
      .toBe(3);
  }, 30_000);
});
