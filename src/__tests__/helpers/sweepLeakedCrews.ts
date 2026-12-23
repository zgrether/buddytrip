import type { SupabaseClient } from "@supabase/supabase-js";

/** Remove one crew and everything in it. Games go first, as `purge_crew` does. */
export async function deleteTestCrew(admin: SupabaseClient, crewId: string): Promise<void> {
  const games = await admin.from("games").delete().eq("crew_id", crewId);
  if (games.error) throw new Error(`delete games of test crew ${crewId}: ${games.error.message}`);
  const crew = await admin.from("crews").delete().eq("id", crewId);
  if (crew.error) throw new Error(`delete test crew ${crewId}: ${crew.error.message}`);
}

/** Every crew made since `sinceIso`: named, then removed. */
export async function sweepLeakedCrews(admin: SupabaseClient, sinceIso: string): Promise<string[]> {
  const { data, error } = await admin.from("crews").select("id, name").gte("created_at", sinceIso);
  if (error) throw new Error(`leak sweep could not read crews: ${error.message}`);
  for (const c of data) await deleteTestCrew(admin, c.id);
  return data.map((c) => `${c.id}  "${c.name}"`);
}
