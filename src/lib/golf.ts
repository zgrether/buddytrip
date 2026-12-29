import { countedHoles, finishRefusal, gameResult, matchStates, netEntries, skinsStandings, skinsTallies, strokeCard, type GameMatch, type GamePlayer, type GolfGame, type PlayedGame, type StrokeCard } from "./playedGame";
import type { MatchState } from "./matchPlay";
import { hasScores } from "./playSetup";
import { fmtToPar } from "./rackNStack";
import { unitName } from "./sheets/result";
import { computeStrokeLeaderboard } from "./strokePlay";
import { dayWords, GEAR_WORD, GOLF_LINE_WORD, GOLF_WORD, standingsWords, MATCH_LEVEL_WORD, skinsWords, wonWords } from "./vocabulary";

/** What a round of golf says about itself while it's played (Phase 2, Part D). Client-safe; the rules are the carried modules. */

/** The ways to score a round, by game type, in the order + Start lists them. */
export const GOLF_FORMATS = {
  gtt_stroke_play: { name: GOLF_WORD.strokePlay, about: GOLF_WORD.strokePlayAbout },
  gtt_match_play: { name: GOLF_WORD.matchPlay, about: GOLF_WORD.matchPlayAbout },
  gtt_skins: { name: GOLF_WORD.skins, about: GOLF_WORD.skinsAbout },
} as const;
export type GolfFormat = keyof typeof GOLF_FORMATS;
/** One group, for now. */
export const MOST_GOLFERS = 4;
export const GOLF_FORMAT_IDS = Object.keys(GOLF_FORMATS) as GolfFormat[];

/** Played on golf's own screen. */
export const isGolf = (game: { sheet: string | null; gameTypeId: string | null }) => !game.sheet && !!game.gameTypeId && game.gameTypeId in GOLF_FORMATS;

/** One side of a match: a player, or a pair. */
export interface Side {
  id: string;
  strokes: number | null;
  players: GamePlayer[];
}
/** A match's two sides, or null while one is missing. */
export function sidesOf(game: Pick<PlayedGame, "players" | "groups">, match: Pick<GameMatch, "aId" | "bId"> | undefined): [Side, Side] | null {
  const side = (id: string | null | undefined): Side[] => {
    const player = game.players.find((p) => p.id === id);
    if (player) return [{ id: player.id, strokes: player.strokes, players: [player] }];
    const group = game.groups.find((g) => g.id === id);
    return group ? [{ id: group.id, strokes: group.strokes, players: game.players.filter((p) => p.groupId === id) }] : [];
  };
  const [a, b] = [side(match?.aId)[0], side(match?.bId)[0]];
  return a && b ? [a, b] : null;
}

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
    last: everyone.length ? GOLF_LINE_WORD.thru(everyone.length) : null,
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

/** One line of a finished round's places. */
export interface GolfPlace {
  id: string;
  /** Null: they didn't finish the round. */
  place: number | null;
  /** To par, beside strokes; or how far they got. */
  note: string | null;
  /** Strokes, points or skins. */
  score: string | null;
}
/** Everyone in a finished round of stroke play or skins, best first, and last whoever didn't finish it. */
export function golfPlaces(game: PlayedGame): GolfPlace[] {
  const seat = (id: string) => game.players.findIndex((p) => p.id === id);
  const results = gameResult(game).results.sort((a, b) => a.position - b.position || seat(a.playerId!) - seat(b.playerId!));
  const card = strokeCard(game);
  const totals = game.gameTypeId === "gtt_stroke_play" ? strokeTotals(game, card) : null;
  const counted = countedHoles(game, card);
  const toPar = totals && !card.rubric && hasPar(card)
    ? new Map(strokeRows(game, card, netEntries(card).filter((e) => counted.includes(e.unit_label))).map((r) => [r.entityId, strokeNumber(card, r)]))
    : null;
  const placed = results.map((r): GolfPlace => ({ id: r.playerId!, place: r.position, note: toPar?.get(r.playerId!) ?? null, score: String(r.rawScore) }));
  const rest = game.players.filter((p) => !placed.some((r) => r.id === p.id)).map((p): GolfPlace => {
    const thru = totals?.get(p.id)?.thru;
    return { id: p.id, place: null, note: thru ? GOLF_LINE_WORD.thru(thru) : null, score: null };
  });
  return [...placed, ...rest];
}

/** Who won a finished round, and what it was: "Match play", "6 skins" or how many holes counted. */
export function golfWinner(game: PlayedGame): { title: string; what: string } {
  const names = (ids: readonly string[]) => ids.flatMap((id) => game.players.filter((p) => p.id === id || p.groupId === id).map((p) => p.name));
  if (game.gameTypeId === "gtt_match_play") {
    const [match] = game.matches;
    const state = match && matchStates(game).get(match.id);
    const sides = [match?.aId, match?.bId].map((id) => names(id ? [id] : []));
    const title = !state?.leader ? GOLF_WORD.tiedMatch(sides[0], sides[1]) : GOLF_WORD.wonMatch(sides[state.leader === "A" ? 0 : 1]);
    return { title, what: GOLF_WORD.matchPlay };
  }
  const first = golfPlaces(game).filter((p) => p.place === 1);
  const what = game.gameTypeId === "gtt_skins" ? GOLF_LINE_WORD.skins(Number(first[0]?.score ?? 0)) : GOLF_WORD.holes(countedHoles(game, strokeCard(game)).length);
  return { title: wonWords(names(first.map((p) => p.id))), what };
}

/** A match card's middle: "2 up" and "thru 7", "AS", "3&2" and "Won", or that it hasn't started. */
export function matchWords(st: MatchState | undefined, finished = false): { leader: "A" | "B" | null; status: string; sub: string } {
  if (!st?.thru) return { leader: null, status: GOLF_WORD.noLead, sub: MATCH_LEVEL_WORD.not_started };
  const thru = GOLF_LINE_WORD.thru(st.thru);
  if (!st.leader) return { leader: null, status: MATCH_LEVEL_WORD.level, sub: thru };
  return { leader: st.leader, status: st.over ? st.margin! : GOLF_WORD.up(st.up), sub: st.over && !finished ? GOLF_WORD.won : thru };
}

/** What a hole of skins says above who won it: what it's worth, and which ties made it so. */
export function skinsHole(game: PlayedGame, groupId: string, hole: number): { title: string; sub?: string } {
  const { lines } = skinsTallies(game)[groupId];
  const at = lines.findIndex((l) => l.hole === hole);
  const line = lines[at];
  if (line.status === "tied" && at === lines.length - 1) return { title: skinsWords.lastTied(hole), sub: skinsWords.nobody(line.pot) };
  const before = lines.slice(0, at);
  const ties = before.slice(before.findLastIndex((l) => l.status === "won") + 1).filter((l) => l.status === "tied").map((l) => l.hole);
  return { title: skinsWords.worth(hole, line.pot), sub: ties.length ? skinsWords.carried(ties, line.carriedIn) : undefined };
}

/** Skins nobody won: the last hole, when it was tied, and what it was worth. */
export function deadPot(game: PlayedGame): { hole: number; pot: number } | null {
  const tallies = Object.values(skinsTallies(game));
  const last = tallies.length === 1 && tallies[0].potIsDead ? tallies[0].lines.at(-1) : undefined;
  return last ? { hole: last.hole, pot: last.pot } : null;
}

/**
 * Whether there's room for one more, and one to spare. A match has its sides. A skin is only fair among those who began
 * it, so its scores have them `locked`: shown, and not to be used.
 */
export function golfSeats(game: PlayedGame): { add: boolean; remove: boolean; locked: boolean } {
  if (game.gameTypeId === "gtt_match_play") return { add: false, remove: false, locked: false };
  const skins = game.gameTypeId === "gtt_skins";
  return { add: game.players.length < MOST_GOLFERS, remove: game.players.length > (skins ? 2 : 1), locked: skins && hasScores(game) };
}

const WEEK_MS = 7 * 86_400_000;
/** When a round with nothing left to play finishes by itself, seven days after its last score. Null is that it won't. */
export function roundFinishesAt(game: PlayedGame, lastScoredAt: string | null): Date | null {
  return game.status === "active" && lastScoredAt && roundIsIn(game) ? new Date(Date.parse(lastScoredAt) + WEEK_MS) : null;
}
/** What finishing a round now would say, on the Finish row, or why it can't be. */
export function golfFinish(game: PlayedGame, lastScoredAt: string | null): { ready: boolean; words: string } {
  const refusal = finishRefusal(game, gameResult(game));
  if (refusal) return { ready: false, words: refusal };
  const at = roundFinishesAt(game, lastScoredAt);
  const by = at ? [GEAR_WORD.finishesOn(dayWords(at))] : [];
  const card = strokeCard(game);
  const counted = countedHoles(game, card).length;
  const short = game.gameTypeId === "gtt_stroke_play" && counted < card.units.length ? [GOLF_WORD.holes(counted)] : [];
  return { ready: true, words: [leading(game), ...short, ...by].join(" \u00b7 ") };
}
/** "Brandon +3", "Zach & Mom won 3&2" or "Zach 3 skins", and everyone who shares first. */
function leading(game: PlayedGame): string {
  if (game.gameTypeId === "gtt_match_play") return standingsWords(golfLine(game)?.standings ?? [], 0);
  const first = golfPlaces(game).filter((p) => p.place === 1);
  const names = first.map((p) => unitName(game, p.id)).join(" & ");
  return `${names} ${game.gameTypeId === "gtt_skins" ? GOLF_LINE_WORD.skins(Number(first[0].score)) : (first[0].note ?? first[0].score)}`;
}
