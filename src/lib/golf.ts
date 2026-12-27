import { matchStates, netEntries, skinsStandings, skinsTallies, strokeCard, type GolfGame, type StrokeCard } from "./playedGame";
import { fmtToPar } from "./rackNStack";
import { unitName } from "./sheets/result";
import { computeStrokeLeaderboard } from "./strokePlay";
import { GOLF_LINE_WORD, MATCH_LEVEL_WORD } from "./vocabulary";

/** What a round of golf says about itself while it's played (Phase 2, Part D). Client-safe; the rules are the carried modules. */

/** Played on golf's own screen. Match play and skins get theirs in Part D's third PR. */
export const isStrokePlay = (game: { sheet: string | null; gameTypeId: string | null }) => !game.sheet && game.gameTypeId === "gtt_stroke_play";

/**
 * Nothing is left to play, so the round can finish by itself seven days after its last score (Zach, 27 Dec): every
 * player has every hole, every match is decided (3&2 counts), or every group has every hole of its skins. A round
 * stopped short never is. False for anything but golf.
 */
export function roundIsIn(game: GolfGame & { sheet: string | null }): boolean {
  if (game.sheet) return false;
  switch (game.gameTypeId) {
    case "gtt_stroke_play": {
      const { units, values } = strokeCard(game);
      return game.players.length > 0 && game.players.every((p) => units.every((u) => values[p.id][u.label] !== undefined));
    }
    case "gtt_match_play": {
      const states = matchStates(game);
      return game.matches.length > 0 && game.matches.every((m) => states.get(m.id)?.over);
    }
    case "gtt_skins": {
      const tallies = Object.values(skinsTallies(game));
      return tallies.length > 0 && tallies.every((t) => t.lines.every((l) => l.status !== "unplayed"));
    }
    default:
      return false;
  }
}

export interface GolfLine {
  /** Best first. A match is one entry, named for the side that leads, or for nobody when it's level. */
  standings: { name: string; score: string }[];
  /** Everyone playing, or every match, listed or not. */
  of: number;
  /** Stays however little room there is. */
  last: string | null;
}
/** Who's winning a live round, for its card on Home. Null until there is something to say; the card has the names then. */
export function golfLine(game: GolfGame): GolfLine | null {
  switch (game.gameTypeId) {
    case "gtt_stroke_play": return strokeLine(game);
    case "gtt_match_play": return matchLine(game);
    case "gtt_skins": return skinsLine(game);
    default: return null;
  }
}

type StrokeRow = ReturnType<typeof computeStrokeLeaderboard>[number];
/** Points in Stableford, to par, or strokes with no course to have a par. */
const strokeNumber = (card: StrokeCard, row: StrokeRow): string =>
  card.rubric ? String(row.points) : hasPar(card) ? fmtToPar(row.toPar) : String(row.totalStrokes);
const hasPar = (card: StrokeCard) => card.units.every((u) => u.par != null);
const strokeRows = (game: Pick<GolfGame, "players">, card: StrokeCard, net: ReturnType<typeof netEntries>) =>
  computeStrokeLeaderboard(game.players.map((p) => p.id), net, card.parByHole, card.rubric);

/** Each player's own number so far and how many holes it is for, by player. Someone with no score has no number. */
export function strokeTotals(game: Pick<GolfGame, "players">, card: StrokeCard): Map<string, { total: string | null; thru: number }> {
  return new Map(strokeRows(game, card, netEntries(card)).map((r) => [r.entityId, { total: r.started ? strokeNumber(card, r) : null, thru: r.holesPlayed }]));
}

/** To par or points: each player's own number so far. Without a course, strokes on the holes everyone has finished. */
function strokeLine(game: GolfGame): GolfLine | null {
  const card = strokeCard(game);
  const everyone = card.units.filter((u) => game.players.every((p) => card.values[p.id][u.label] !== undefined)).map((u) => u.label);
  const net = netEntries(card).filter((e) => hasPar(card) || everyone.includes(e.unit_label));
  const started = strokeRows(game, card, net).filter((r) => r.started);
  if (!started.length) return null;
  const seat = (id: string) => game.players.findIndex((p) => p.id === id);
  return {
    standings: started
      .sort((a, b) => a.position - b.position || seat(a.entityId) - seat(b.entityId))
      .map((r) => ({ name: unitName(game, r.entityId), score: strokeNumber(card, r) })),
    of: game.players.length,
    last: everyone.length ? GOLF_LINE_WORD.thru(everyone[everyone.length - 1]) : null,
  };
}

function matchLine(game: GolfGame): GolfLine | null {
  const states = matchStates(game);
  const standings = game.matches.flatMap((m) => {
    const st = states.get(m.id);
    if (!st?.holesPlayed) return [];
    if (!st.leader) return [{ name: "", score: st.over ? MATCH_LEVEL_WORD.halved : GOLF_LINE_WORD.level(st.thru) }];
    const name = unitName(game, (st.leader === "A" ? m.aId : m.bId)!);
    return [{ name, score: st.over && st.margin ? GOLF_LINE_WORD.won(st.margin) : GOLF_LINE_WORD.up(st.up, st.thru) }];
  });
  return standings.length ? { standings, of: game.matches.length, last: null } : null;
}

/** With what the next hole is worth, once a tie has carried over to it. */
function skinsLine(game: GolfGame): GolfLine | null {
  const started = skinsStandings(game).filter((s) => s.started);
  if (!started.length) return null;
  const seat = (id: string) => game.players.findIndex((p) => p.id === id);
  // Several groups play for pots of their own, and a card has room for none of them.
  const tallies = Object.values(skinsTallies(game));
  const [tally] = tallies;
  const lastTie = tally.lines.findLastIndex((l) => l.status === "tied");
  const next = tallies.length === 1 && tally.carried > 0 && !tally.potIsDead ? tally.lines.slice(lastTie + 1).find((l) => l.status === "unplayed") : undefined;
  return {
    standings: started
      .sort((a, b) => a.position - b.position || seat(a.entityId) - seat(b.entityId))
      .map((s, i) => ({ name: unitName(game, s.entityId), score: i === 0 ? GOLF_LINE_WORD.skins(s.skins) : String(s.skins) })),
    of: game.players.length,
    last: next ? GOLF_LINE_WORD.worth(next.hole, next.pot) : null,
  };
}
