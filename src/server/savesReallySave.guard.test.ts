import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * A save the database refuses isn't an error: row-level security hides the row, the UPDATE or DELETE changes
 * nothing and reports success (#1524). So every one made as the signed-in person either goes through a helper
 * that throws when no row changed, or says above it why that's fine: `// Zero rows is fine: <reason>`.
 *
 * The service-role client is left out: no policy hides a row from it.
 */

/** These throw when no row changed. */
const COUNTS = new Set(["changedOrThrow", "assertAffected", "assertAffectedAtLeastOne"]);
/** These throw when no row came back, which only one row asked for can show. */
const RETURNS = new Set(["answerOrThrow", "rowOrThrow"]);
const REASON = /Zero rows is fine: \S/;

/** The 1-based lines of the writes in `source` that do neither. */
function unconfirmedSaves(source: string): number[] {
  const file = ts.createSourceFile("f.ts", source, ts.ScriptTarget.Latest, true);
  const found: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(update|delete)$/.test(node.expression.name.text)) {
      const table = node.expression.expression;
      const isTable = ts.isCallExpression(table) && ts.isPropertyAccessExpression(table.expression) && table.expression.name.text === "from";
      if (isTable && !/admin(\(\))?$|createAdminClient\(\)$/i.test((table.expression as ts.PropertyAccessExpression).expression.getText())) {
        if (!confirmed(node)) found.push(file.getLineAndCharacterOfPosition(node.expression.name.getStart()).line + 1);
      }
    }
    ts.forEachChild(node, visit);
  };
  const confirmed = (write: ts.CallExpression) => {
    let top: ts.Node = write;
    let oneRow = false;
    for (;;) {
      const up = top.parent;
      if (ts.isPropertyAccessExpression(up) && up.expression === top) oneRow ||= /^(single|maybeSingle)$/.test(up.name.text);
      else if (!(ts.isCallExpression(up) && up.expression === top) && !ts.isAwaitExpression(up) && !ts.isParenthesizedExpression(up)) break;
      top = up;
    }
    const call = top.parent;
    if (ts.isCallExpression(call) && ts.isIdentifier(call.expression)) {
      if (COUNTS.has(call.expression.text) || (oneRow && RETURNS.has(call.expression.text))) return true;
    }
    let statement: ts.Node = top;
    while (!ts.isStatement(statement)) statement = statement.parent;
    const comments = ts.getLeadingCommentRanges(source, statement.getFullStart()) ?? [];
    return comments.some((c) => REASON.test(source.slice(c.pos, c.end)));
  };
  visit(file);
  return found;
}

/**
 * v1's code, with how many of its saves show neither. It is rewritten as each phase carries it over, so a
 * number only goes down, and a file leaves when it reaches none. Never add a file.
 */
const V1: Record<string, number> = {
  "lib/finishCup.ts": 1,
  "lib/pickemResults.ts": 1,
  "lib/reopenCup.ts": 1,
  "routers/archivedIdeas.ts": 1,
  "routers/competitions.ts": 4,
  "routers/datePoll.ts": 13,
  "routers/expenses.ts": 6,
  "routers/games.ts": 12,
  "routers/ghostCrew.ts": 2,
  "routers/ideaLodging.ts": 2,
  "routers/ideas.ts": 5,
  "routers/logistics.ts": 4,
  "routers/matchOutcomes.ts": 1,
  "routers/matches.ts": 10,
  "routers/news.ts": 3,
  "routers/pickem.ts": 1,
  "routers/playGroups.ts": 2,
  "routers/quickInfoTiles.ts": 2,
  "routers/schedule.ts": 3,
  "routers/scores.ts": 1,
  "routers/skinsOutcomes.ts": 1,
  "routers/teamAssignments.ts": 1,
  "routers/teams.ts": 1,
  "routers/tripMembers.ts": 4,
  "routers/trips.ts": 9,
};

describe("a save that didn't save says so", () => {
  it("in every server file, apart from v1's", () => {
    const files = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    const found: Record<string, number> = {};
    const lines: string[] = [];
    for (const f of files) {
      const at = unconfirmedSaves(readFileSync(join(__dirname, f), "utf8"));
      const name = f.split(sep).join("/");
      if (at.length) found[name] = at.length;
      if (at.length !== (V1[name] ?? 0)) lines.push(`${name}:${at.join(",")}`);
    }
    expect(found, `these don't show that a row changed, or why none is fine: ${lines.join(" ")}`).toEqual(V1);
  });

  it.each([
    ["unwrapped", "await db.from('t').update(x).eq('id', 1);"],
    ["checked for an error only", "doneOrThrow(await db.from('t').delete().eq('id', 1), 't');"],
    ["asked for the rows, and never for one", "answerOrThrow(await db.from('t').update(x).select('id'), 't');"],
    ["a reason with nothing in it", "// Zero rows is fine:\nawait db.from('t').delete();"],
  ])("finds one %s", (_, source) => expect(unconfirmedSaves(source)).toHaveLength(1));

  it.each([
    ["counted", "changedOrThrow(await db.from('t').update(x, { count: 'exact' }).eq('id', 1), 't');"],
    ["returned", "answerOrThrow(await db.from('t').update(x).eq('id', 1).select('id').single(), 't');"],
    ["explained", "// Zero rows is fine: already gone.\nawait db.from('t').delete();"],
    ["not a table", "listeners.delete(x);"],
    ["the service role", "await ctx.admin.from('t').delete();"],
  ])("passes one %s", (_, source) => expect(unconfirmedSaves(source)).toEqual([]));
});
