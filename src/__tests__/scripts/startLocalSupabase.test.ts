import { execFileSync } from "child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { fileURLToPath } from "url";
import { afterAll, describe, expect, it } from "vitest";

// Runs scripts/start-local-supabase.sh in a sandbox: a copy of the script under a temp
// repo, with fake `docker` and `npx` on PATH. The fake CLI behaves like the Supabase CLI
// under an agent: `services` prints JSON unless `--agent no` is passed, and a table
// otherwise. The script's IPv6 check reads /proc/net/if_inet6, which a sandbox can't
// control, so the copy points it at a path that does not exist, which takes the branch
// the Realtime tag lives in.

const SCRIPT = fileURLToPath(new URL("../../../scripts/start-local-supabase.sh", import.meta.url));
const roots: string[] = [];

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function sandbox(): { root: string; log: string } {
  const root = mkdtempSync(path.join(tmpdir(), "pmdf-start-local-"));
  roots.push(root);
  mkdirSync(path.join(root, "scripts"));
  mkdirSync(path.join(root, "supabase"));
  mkdirSync(path.join(root, "bin"));
  writeFileSync(path.join(root, "supabase", "config.toml"), 'project_id = "test"\n');

  const source = readFileSync(SCRIPT, "utf8");
  const noIpv6 = path.join(root, "no-ipv6");
  expect(source).toContain("/proc/net/if_inet6");
  const copy = path.join(root, "scripts", "start-local-supabase.sh");
  writeFileSync(copy, source.replace("/proc/net/if_inet6", noIpv6));
  chmodSync(copy, 0o755);

  const log = path.join(root, "calls.log");
  const docker = path.join(root, "bin", "docker");
  writeFileSync(
    docker,
    [
      "#!/bin/sh",
      'echo "docker $*" >> "$LOG"',
      'if [ "$1 $2" = "image inspect" ]; then echo yes; fi',
      "exit 0",
      "",
    ].join("\n"),
  );
  const npx = path.join(root, "bin", "npx");
  writeFileSync(
    npx,
    [
      "#!/bin/sh",
      'echo "npx $*" >> "$LOG"',
      '[ "$1" = supabase ] && shift',
      'agent_no=0',
      'case " $* " in *" --agent no "*) agent_no=1 ;; esac',
      'if [ "$1" = services ]; then',
      '  if [ "$CLAUDECODE" = 1 ] && [ "$agent_no" = 0 ]; then',
      '    echo \'{"services":[{"name":"realtime","image":"supabase/realtime:v2.33.70"}]}\'',
      "  else",
      "    echo 'SERVICE  IMAGE                 VERSION'",
      "    echo 'realtime supabase/realtime    v2.33.70'",
      "  fi",
      "fi",
      "exit 0",
      "",
    ].join("\n"),
  );
  chmodSync(docker, 0o755);
  chmodSync(npx, 0o755);
  return { root, log };
}

describe("start-local-supabase.sh", () => {
  it("asks the Supabase CLI for table output when run by an agent", () => {
    const { root, log } = sandbox();
    execFileSync("bash", [path.join(root, "scripts", "start-local-supabase.sh")], {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${path.join(root, "bin")}:${process.env.PATH}`,
        LOG: log,
        CLAUDECODE: "1",
      },
    });
    const calls = readFileSync(log, "utf8");
    // The services call must ask for the table, or the Realtime tag is empty.
    expect(calls).toContain("npx supabase services --agent no");
    // And the tag read from that table is the one the script pulls and checks.
    expect(calls).toContain("docker image inspect -f");
    expect(calls).toContain("supabase/realtime:v2.33.70");
  });
});
