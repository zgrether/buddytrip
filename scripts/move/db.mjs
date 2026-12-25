// Move script, part 1 (P1-26): the reads from v1 and the writes to the new database. The rules are in plan.mjs.
import { CREWS, personId } from "./plan.mjs";

const V1_COLUMNS = {
  "public.users": ["id", "name", "email", "is_guest", "avatar_url", "avatar_icon", "notification_prefs", "deleted_at"],
  "public.trips": ["id"],
  "public.trip_members": ["trip_id", "user_id", "role", "nickname", "joined_at"],
  "public.games": ["id", "trip_id"],
  "public.game_participants": ["game_id", "user_id"],
  "auth.users": ["id", "email", "encrypted_password", "email_confirmed_at"],
};

/**
 * Everything part 1 needs from v1, in one read-only transaction, so it is one moment of v1 and nothing here can
 * write even by mistake. SELECT only.
 */
export async function readV1(v1, crews = CREWS) {
  await v1.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const { rows: cols } = await v1.query(
      `SELECT table_schema || '.' || table_name AS t, column_name AS c FROM information_schema.columns
        WHERE table_schema || '.' || table_name = ANY($1)`, [Object.keys(V1_COLUMNS)]);
    const have = new Set(cols.map((r) => `${r.t}.${r.c}`));
    const missing = Object.entries(V1_COLUMNS).flatMap(([t, cs]) => cs.map((c) => `${t}.${c}`)).filter((x) => !have.has(x));
    if (missing.length) throw new Error(`v1 is not the shape this script reads; missing: ${missing.join(", ")}`);

    const patterns = crews.flatMap((c) => c.trips).map((p) => `${p}%`);
    const { rows: trips } = await v1.query("SELECT id FROM public.trips WHERE id LIKE ANY($1)", [patterns]);
    const tripIds = trips.map((t) => t.id);
    const { rows: members } = await v1.query(
      "SELECT trip_id, user_id, role, nickname, joined_at FROM public.trip_members WHERE trip_id = ANY($1)", [tripIds]);
    const { rows: users } = await v1.query(
      `SELECT id, name, email, is_guest, avatar_url, avatar_icon, notification_prefs, deleted_at FROM public.users
        WHERE NOT is_guest OR id = ANY($1)`, [members.map((m) => m.user_id)]);
    const { rows: authUsers } = await v1.query(
      "SELECT id::text AS id, email, encrypted_password, email_confirmed_at FROM auth.users");
    const { rows: [{ n }] } = await v1.query(
      `SELECT count(*)::int AS n FROM public.game_participants gp
         JOIN public.games g ON g.id = gp.game_id JOIN public.users u ON u.id = gp.user_id
        WHERE g.trip_id = ANY($1) AND u.is_guest AND COALESCE(btrim(u.email), '') = ''`, [tripIds]);
    return { trips, members, users, authUsers, noEmailSeats: n };
  } finally {
    await v1.query("ROLLBACK");
  }
}

/** The icons the new database accepts, read from its own CHECK: it is what will take or refuse the row. */
export async function readMarks(target) {
  const { rows } = await target.query(
    `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'public.accounts'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%avatar_mark%'`);
  if (rows.length !== 1) throw new Error("could not read the accepted icons from accounts.avatar_mark");
  return [...rows[0].def.matchAll(/'([^']+)'::text/g)].map((m) => m[1]);
}

/**
 * Step 1: logins, through the admin API, which no transaction can hold. One that is already there is skipped,
 * so a run that stops after this step is finished by running again. The confirmed state is v1's: a confirmed
 * email arrives confirmed, an unconfirmed one arrives unconfirmed. Errors name an id, never an email.
 */
export async function moveLogins(admin, target, plan) {
  const { rows } = await target.query(
    "SELECT id::text AS id, lower(email) AS email FROM auth.users WHERE id = ANY($1::uuid[]) OR lower(email) = ANY($2)",
    [plan.logins.map((l) => l.id), plan.logins.map((l) => l.email)]);
  const byId = new Map(rows.map((r) => [r.id, r.email]));
  const byEmail = new Map(rows.map((r) => [r.email, r.id]));
  for (const l of plan.logins) {
    if (byId.has(l.id) && byId.get(l.id) !== l.email) throw new Error(`login ${l.id} is already there with another email`);
    if (!byId.has(l.id) && byEmail.has(l.email)) throw new Error(`the email of login ${l.id} already belongs to login ${byEmail.get(l.email)}`);
  }
  let created = 0;
  for (const l of plan.logins) {
    if (byId.has(l.id)) continue;
    const { error } = await admin.auth.admin.createUser({
      id: l.id,
      email: l.email,
      ...(l.passwordHash && { password_hash: l.passwordHash }),
      ...(l.confirmed && { email_confirm: true }),
      user_metadata: { name: l.displayName },
    });
    if (error) throw new Error(`login ${l.id} was not created: ${error.code ?? error.status ?? "error"}`);
    created++;
  }
  return { created, skipped: plan.logins.length - created };
}

/**
 * Step 2: everything else, in one transaction: all of it or none. Every insert is keyed on an id worked out
 * from v1's, so a second run writes nothing. Returns how many rows each table took.
 */
export async function applyPlan(target, plan, { commit = true } = {}) {
  const written = { accounts: 0, settings: 0, crews: 0, people: 0, contacts: 0 };
  await target.query("BEGIN");
  try {
    const ids = plan.logins.map((l) => l.id);
    const { rows: [{ n }] } = await target.query("SELECT count(*)::int AS n FROM public.accounts WHERE id = ANY($1::uuid[])", [ids]);
    if (n !== ids.length) throw new Error(`${ids.length - n} logins are not in the new database; the login step has not finished`);

    for (const l of plan.logins) {
      // Only an account nobody has touched since its login was made: a rerun never undoes someone's own edit.
      const a = await target.query(
        `UPDATE public.accounts SET display_name = $2, avatar_mark = $3, avatar_url = $4
          WHERE id = $1 AND updated_at = created_at`, [l.id, l.displayName, l.avatarMark, l.avatarUrl]);
      written.accounts += a.rowCount;
      const s = await target.query(
        `UPDATE public.account_settings SET notification_prefs = $2::jsonb
          WHERE account_id = $1 AND notification_prefs = '{}'::jsonb AND $2::jsonb <> '{}'::jsonb`,
        [l.id, JSON.stringify(l.notificationPrefs)]);
      written.settings += s.rowCount;
    }
    for (const c of plan.crews) {
      const r = await target.query("INSERT INTO public.crews (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [c.id, c.name]);
      written.crews += r.rowCount;
    }
    for (const p of plan.people) {
      const r = await target.query(
        `INSERT INTO public.people (id, crew_id, account_id, name, state, role, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
        [p.id, p.crewId, p.accountId, p.name, p.state, p.role, p.createdAt]);
      written.people += r.rowCount;
      // The email goes in with its person and only then: someone who has since joined keeps no contact row.
      if (r.rowCount && p.state === "pending") {
        const e = await target.query("INSERT INTO public.person_contacts (person_id, crew_id, email) VALUES ($1, $2, $3)", [p.id, p.crewId, p.email]);
        written.contacts += e.rowCount;
      }
    }
    await target.query(commit ? "COMMIT" : "ROLLBACK");
    return written;
  } catch (e) {
    await target.query("ROLLBACK");
    throw e;
  }
}

/** The checks of spec section 12. Returns what failed, as sentences with counts and ids; empty means it passed. */
export async function verify(target, plan, { exclude = new Set() } = {}) {
  const failed = [];
  const check = (ok, what) => { if (!ok) failed.push(what); };
  const one = async (sql, params) => (await target.query(sql, params)).rows;

  for (const c of plan.crews) {
    const want = plan.people.filter((p) => p.crewId === c.id);
    const got = await one(
      `SELECT p.id::text AS id, p.state, p.role, p.account_id::text AS account_id,
              (SELECT count(*)::int FROM public.person_contacts pc WHERE pc.person_id = p.id) AS contacts
         FROM public.people p WHERE p.crew_id = $1`, [c.id]);
    const gotById = new Map(got.map((g) => [g.id, g]));
    check(got.length === want.length, `${c.key}: ${got.length} people, v1 has ${want.length}`);
    for (const p of want) {
      const g = gotById.get(p.id);
      if (!g) { failed.push(`${c.key}: person ${p.id} is missing`); continue; }
      check(g.state === p.state && g.account_id === p.accountId, `${c.key}: person ${p.id} is not ${p.state} on the right login`);
      check(g.contacts === (p.state === "pending" ? 1 : 0), `${c.key}: person ${p.id} has ${g.contacts} emails on file`);
    }
    const admins = got.filter((g) => g.role === "admin").map((g) => g.id).sort();
    const wantAdmins = want.filter((p) => p.role === "admin").map((p) => p.id).sort();
    check(admins.length > 0 && admins.join() === wantAdmins.join(), `${c.key}: the admins are not the owners of its trips`);
  }

  for (const l of plan.logins) {
    const [row] = await one(
      `SELECT u.encrypted_password IS NOT DISTINCT FROM $2 AS same_hash, (u.email_confirmed_at IS NOT NULL) AS confirmed,
              lower(u.email) = $3 AS same_email, a.avatar_mark
         FROM auth.users u JOIN public.accounts a ON a.id = u.id WHERE u.id = $1`, [l.id, l.passwordHash, l.email]);
    if (!row) { failed.push(`login ${l.id} is missing`); continue; }
    check(row.same_email, `login ${l.id} has another email`);
    // A login with no password in v1 (Google only) is given a random one by the auth server: nothing to compare.
    check(!l.passwordHash || row.same_hash, `login ${l.id} does not have v1's password`);
    check(row.confirmed === l.confirmed, `login ${l.id}: confirmed is ${row.confirmed}, v1 says ${l.confirmed}`);
    check(!l.iconCleared || row.avatar_mark === null, `login ${l.id} still has a dropped icon`);
  }

  const left = plan.skipped.filter((s) => s.crew).map((s) => personId(plan.crews.find((c) => c.key === s.crew).id, s.v1Id));
  const uuids = [...exclude, ...plan.skipped.filter((s) => !s.crew).map((s) => s.v1Id)].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const [{ people, logins }] = await one(
    `SELECT (SELECT count(*)::int FROM public.people WHERE id = ANY($1::uuid[])) AS people,
            (SELECT count(*)::int FROM auth.users WHERE id = ANY($2::uuid[])) AS logins`, [left, uuids]);
  check(people === 0, `${people} people who were to be left behind are in the new database`);
  check(logins === 0, `${logins} logins that were to be left behind are in the new database`);

  const again = await applyPlan(target, plan, { commit: false });
  const rows = Object.values(again).reduce((a, b) => a + b, 0);
  check(rows === 0, `a second run would write ${rows} rows`);
  return failed;
}
