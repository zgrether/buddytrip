// The two SQL files for a throwaway copy (P1-28), made for Supabase's SQL editor: no psql commands, and nothing that
// passes its 60-second limit.
//
//   node scripts/load/copy-sql.mjs <folder>
//
// `1-load-the-data.sql` is seed-bulk.sql. The loading takes longer than the editor waits, so it runs in the background,
// as a pg_cron job that removes itself in the transaction that loads the data. If it fails it tries again a minute
// later; `cron.job_run_details` says why. `2-time-the-database.sql` is db.sql, and shows its table.
//
// Both refuse, before anything else, a database with real logins, and PMDF: only it holds the worker's address. (PMDF
// may have no logins at all, so the first check alone would let it through.)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = process.argv[2];
if (!folder) throw new Error("say which folder to write to");
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const between = (text, from, to) => {
  const [a, b] = [text.indexOf(from), text.indexOf(to)];
  if (a < 0 || b < a) throw new Error(`${from} … ${to} isn't there any more`);
  return text.slice(a, b);
};

const refuse = `DO $check$ BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE email IS NULL OR email !~ '@(load\\.test|buddytrip\\.app)$') THEN
    RAISE EXCEPTION 'REFUSING: this database has real logins. Nothing was changed.';
  END IF;
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'worker_url') THEN
    RAISE EXCEPTION 'REFUSING: this is PMDF, or a copy that holds its worker''s address. Nothing was changed.';
  END IF;
END $check$;
`;
const load = between(read("seed-bulk.sql"), "-- ids: 10ad", "\nCOMMIT;");
if (load.includes("$job$")) throw new Error("the job's own quote is in seed-bulk.sql");
const [work, table] = between(read("db.sql"), "BEGIN;", "\nROLLBACK;").replace("BEGIN;\n", "").split(/\n\\o\n(?=SELECT what)/);
if (!table) throw new Error("db.sql doesn't end with its table any more");

mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, "1-load-the-data.sql"), `-- FOR THE THROWAWAY COPY ONLY. Paste all of it into the copy's SQL editor and click Run.
-- It answers at once and loads in the background for a few minutes.
${refuse}
SELECT cron.schedule('load-seed', '* * * * *', $job$
SET statement_timeout = 0;
SET session_replication_role = replica;
${load}
ANALYZE;
SELECT cron.unschedule('load-seed');
$job$);

SELECT 'Loading in the background. Nothing more to do here.' AS result;
`);
writeFileSync(join(folder, "2-time-the-database.sql"), `-- FOR THE THROWAWAY COPY ONLY. Paste all of it into the copy's SQL editor, once the data is loaded, and click Run.
-- It undoes every write it makes, and shows a table.
${refuse}
${work.replace(/^\\.*\n/gm, "")}
-- The editor shows the last statement's rows, so what is still changed is put back before them, not rolled back after.
ALTER TABLE competitions ENABLE TRIGGER home;
UPDATE games SET corrections_open = false WHERE id = '10ad0004-0000-4000-8000-000000010001';
${table}
`);
