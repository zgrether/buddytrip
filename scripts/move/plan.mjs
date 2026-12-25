// Move script, part 1 (P1-26): which v1 people become which crews, logins and people. Pure: no database here,
// so the same rules run in `plan`, `apply`, `verify` and the tests. docs/ops/MOVE.md is the runbook.
//
// Nothing in this folder may print or store a name or an email. Counts and ids only.
import { createHash } from "node:crypto";

/** What the move carries (D23). Trip ids are v1's, by their first eight characters (DATA_MOVE_AUDIT.md, 3.1). */
export const CREWS = [
  {
    key: "bbmi",
    id: "6a1f0b52-93c4-5d7e-8a21-4c0e9b7d2f01",
    name: "BBMI",
    trips: ["361e6692", "e2ca13b6", "ce778b99", "f328c206"],
    admins: 2,
  },
  {
    key: "clemson",
    id: "6a1f0b52-93c4-5d7e-8a21-4c0e9b7d2f02",
    name: "Clemson",
    trips: ["bf8f1225"],
    admins: 1,
  },
];

/** v1 icons the new app does not have (Zach, 24 Dec). Whoever holds one moves with no icon. */
export const DROPPED_ICONS = ["leaf2", "plant2", "hand-rock"];

const NAMESPACE = "b3c1d2e4-5f60-4a7b-9c8d-0e1f2a3b4c5d";

/** RFC 4122 version 5: the same inputs always give the same id, so a rerun and part 2 need no saved map. */
export function uuidV5(name, namespace = NAMESPACE) {
  const hash = createHash("sha1").update(Buffer.from(namespace.replaceAll("-", ""), "hex")).update(name).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The new person id for a v1 person in a crew. Part 2 (P7-05) calls this to re-key seats and scores. */
export const personId = (crewId, v1UserId) => uuidV5(`${crewId}:${v1UserId}`);

const clean = (s) => (typeof s === "string" && s.trim() !== "" ? s.trim() : null);
const cleanEmail = (s) => clean(s)?.toLowerCase() ?? null;

/**
 * @param v1 what `readV1` returned: { trips, users, members, authUsers, noEmailSeats? }
 * @param opts { crews, exclude: Set of v1 account ids (Zach's test accounts), marks: the icons the target accepts }
 * @returns the rows to write, counts to print, and `stops`: reasons the move must not run. Stops carry ids, never names.
 */
export function buildPlan(v1, { crews = CREWS, exclude = new Set(), marks }) {
  const stops = [];
  const skipped = [];
  const users = new Map(v1.users.map((u) => [u.id, u]));
  const auth = new Map(v1.authUsers.map((a) => [a.id, a]));
  const accounts = new Map();
  const people = [];
  const crewRows = [];
  const counts = { crews: /** @type {Record<string, Record<string, number>>} */ ({}), iconsCleared: 0, avatarUrlsOnV1Storage: 0 };

  for (const crew of crews) {
    const tripIds = [];
    for (const prefix of crew.trips) {
      const found = v1.trips.filter((t) => t.id.startsWith(prefix));
      if (found.length !== 1) stops.push(`trip ${prefix}: ${found.length} trips match, expected 1`);
      tripIds.push(...found.map((t) => t.id));
    }
    const rows = v1.members
      .filter((m) => tripIds.includes(m.trip_id))
      .sort((a, b) => new Date(a.joined_at) - new Date(b.joined_at));
    const byUser = Map.groupBy(rows, (m) => m.user_id);
    const c = { people: 0, members: 0, invited: 0, admins: 0, noEmail: 0, excluded: 0, deleted: 0 };
    const emails = new Map();

    for (const [userId, memberships] of byUser) {
      const u = users.get(userId);
      const skip = (reason) => skipped.push({ crew: crew.key, v1Id: userId, reason });
      if (!u) { stops.push(`${crew.key}: trip member ${userId} has no users row`); continue; }
      if (exclude.has(userId)) { c.excluded++; skip("excluded"); continue; }
      if (u.deleted_at) { c.deleted++; skip("deleted account"); continue; }
      const isAccount = !u.is_guest;
      const login = isAccount ? auth.get(userId) : null;
      if (isAccount && !login) { stops.push(`${crew.key}: account ${userId} has no login in v1`); continue; }
      const email = cleanEmail(isAccount ? login.email : u.email);
      if (!email) {
        if (isAccount) stops.push(`${crew.key}: account ${userId} has a login with no email`);
        else { c.noEmail++; skip("no email"); }
        continue;
      }
      if (emails.has(email)) { stops.push(`${crew.key}: ${userId} and ${emails.get(email)} have the same email`); continue; }
      emails.set(email, userId);

      const name = clean(memberships.map((m) => clean(m.nickname)).find(Boolean) ?? u.name);
      if (!name) { stops.push(`${crew.key}: ${userId} has no name`); continue; }
      const owner = memberships.some((m) => m.role === "Owner");
      if (owner && !isAccount) stops.push(`${crew.key}: owner ${userId} has no login`);
      const admin = owner && isAccount;

      people.push({
        id: personId(crew.id, userId), crewId: crew.id, crew: crew.key, v1Id: userId,
        accountId: isAccount ? userId : null, name,
        state: isAccount ? "member" : "pending", role: admin ? "admin" : "member",
        email: isAccount ? null : email,
        createdAt: memberships[0].joined_at,
      });
      c.people++; c[isAccount ? "members" : "invited"]++; if (admin) c.admins++;

      if (isAccount && !accounts.has(userId)) {
        let mark = clean(u.avatar_icon);
        if (mark && DROPPED_ICONS.includes(mark)) { mark = null; counts.iconsCleared++; }
        if (mark && !marks.includes(mark)) { stops.push(`account ${userId}: an icon the new app does not have`); mark = null; }
        const avatarUrl = clean(u.avatar_url);
        if (avatarUrl?.includes(".supabase.co/storage/")) counts.avatarUrlsOnV1Storage++;
        accounts.set(userId, {
          id: userId, email, passwordHash: clean(login.encrypted_password), confirmed: login.email_confirmed_at != null,
          displayName: clean(u.name) ?? name, avatarMark: mark, avatarUrl,
          iconCleared: DROPPED_ICONS.includes(clean(u.avatar_icon)),
          notificationPrefs: u.notification_prefs ?? {},
        });
      }
    }
    if (c.admins !== crew.admins) stops.push(`${crew.key}: ${c.admins} admins, expected exactly ${crew.admins} (D23)`);
    crewRows.push({ id: crew.id, name: crew.name, key: crew.key });
    counts.crews[crew.key] = c;
  }

  // Accounts on no carried trip are not moved (Zach, 25 Dec). Counted, so the number is seen before the run.
  const v1Accounts = v1.users.filter((u) => !u.is_guest && !u.deleted_at);
  const notCarried = v1Accounts.filter((u) => !accounts.has(u.id) && !exclude.has(u.id));
  for (const u of notCarried) skipped.push({ crew: null, v1Id: u.id, reason: "account on no carried trip" });
  counts.logins = accounts.size;
  counts.accountsOnNoCarriedTrip = notCarried.length;
  counts.accountsExcluded = v1Accounts.filter((u) => exclude.has(u.id)).length;
  counts.loginsWithoutAccountRow = v1.authUsers.filter((a) => !users.has(a.id)).length;
  counts.noEmailSeatsForPart2 = v1.noEmailSeats ?? null;

  return { crews: crewRows, logins: [...accounts.values()], people, skipped, counts, stops };
}
