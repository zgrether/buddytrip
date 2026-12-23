import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * The database every access-rule test starts from: this repo's migrations, run on an empty database that has
 * Supabase's own schemas and **every automatic grant a Supabase project may hand out**. Production hands out
 * some of them, a CI database fewer; a schema that is only right because a default was off is not right.
 *
 * Tests never use it directly. `GuardDb` copies it (about a tenth of a second), so a test can commit, break a
 * function on purpose, and be thrown away.
 */

const ROOT = resolve(__dirname, "../../..");
const CONFIG = readFileSync(resolve(ROOT, "supabase/config.toml"), "utf8");
const PROJECT = CONFIG.match(/^project_id\s*=\s*"([^"]+)"/m)![1];
const PORT = CONFIG.match(/^\[db\][\s\S]*?^port\s*=\s*(\d+)/m)![1];
const CONTAINER = `supabase_db_${PROJECT}`;
export const TEMPLATE = "guard_template";
export const GUARD_PREFIX = "guard_t_";

export const databaseUrl = (name: string) => `postgresql://postgres:postgres@127.0.0.1:${PORT}/${name}`;

/** The defaults a project may start with. The baseline has to take every one of them away. */
export const PLATFORM_DEFAULTS = `
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
`;

export function readMigrations(): { name: string; sql: string }[] {
  const dir = resolve(ROOT, "supabase/migrations");
  return readdirSync(dir)
    .filter((f) => /^\d{14}_.*\.sql$/.test(f))
    .sort()
    .map((name) => ({ name, sql: readFileSync(resolve(dir, name), "utf8") }));
}

function inContainer(command: string, input = ""): string {
  return execFileSync("docker", ["exec", "-i", CONTAINER, "bash", "-c", `set -o pipefail; ${command}`], {
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

const AS_PLATFORM = "PGPASSWORD=postgres";
const psql = (db: string, flags = "") => `psql -X -q -v ON_ERROR_STOP=1 ${flags} -U postgres -d ${db}`;

/** Build a database called `name` from `migrations`. */
export function buildDatabase(name: string, migrations: { name: string; sql: string }[] = readMigrations()): void {
  inContainer(`dropdb -U postgres --if-exists --force ${name} && createdb -U postgres -T template0 ${name}`);
  // Supabase's own schemas, without what our migrations put on them (they are about to run). `supabase_admin`
  // owns some of what is copied, and signs in with the local stack's fixed password.
  const platform = inContainer(`${AS_PLATFORM} pg_dump -h localhost -U supabase_admin -d postgres -s -n auth -n realtime`).replace(
    /^CREATE (TRIGGER|POLICY) (on_auth_user_created|pmdf_listen) [\s\S]*?;$/gm,
    "",
  );
  inContainer(
    `${AS_PLATFORM} ${psql(name).replace("-U postgres", "-h localhost -U supabase_admin")} >/dev/null`,
    `CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions; CREATE EXTENSION "uuid-ossp" SCHEMA extensions;
     GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
     ALTER SCHEMA public OWNER TO postgres;
     GRANT CREATE ON DATABASE ${name} TO postgres;
     ${platform}`,
  );
  inContainer(psql(name), PLATFORM_DEFAULTS);
  for (const m of migrations) inContainer(psql(name, "-1"), m.sql);
}

/** Run a file of SQL on a database, as `scripts/start-local-supabase.sh seed` does. */
export function runFile(name: string, path: string): void {
  inContainer(`${psql(name)} >/dev/null`, readFileSync(resolve(ROOT, path), "utf8"));
}

export function buildGuardTemplate(): void {
  buildDatabase(TEMPLATE);
}

export function dropGuardDatabases(): void {
  inContainer(
    `${psql("postgres", "-At")} -c "select datname from pg_database where datname like 'guard\\_%'" |` +
      ` xargs -r -n1 dropdb -U postgres --if-exists --force`,
  );
}
