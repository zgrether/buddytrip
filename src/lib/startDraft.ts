/**
 * A game someone is about to start: who's in it, in the order they'll sit, and its name (P2-05). Pure; the screen
 * keeps it for the tab, so a refresh doesn't lose who was picked.
 */
export interface StartDraft {
  /** Made here, so a start sent twice makes one game. */
  gameId: string;
  title: string;
  /** Typed for this game only. `isMe` is the signed-in person, in a game with no crew. */
  names: { id: string; name: string; isMe?: boolean }[];
  /** A crew person's id or a typed name's, in seat order. */
  picked: string[];
  /** Golf: a handicap, by the same ids. */
  strokes?: Record<string, number>;
}

/** `me` is null for someone signed out: nobody knows who they are yet. */
export const newDraft = (gameId: string, me: { personId: string } | { id: string; name: string } | null): StartDraft =>
  !me
    ? { gameId, title: "", names: [], picked: [] }
    : "personId" in me
    ? { gameId, title: "", names: [], picked: [me.personId] }
    : { gameId, title: "", names: [{ ...me, isMe: true }], picked: [me.id] };

export const togglePick = (d: StartDraft, id: string): StartDraft => ({ ...d, picked: d.picked.includes(id) ? d.picked.filter((p) => p !== id) : [...d.picked, id] });

/** Typed in, and playing. */
export const addName = (d: StartDraft, id: string, name: string): StartDraft => ({ ...d, names: [...d.names, { id, name }], picked: [...d.picked, id] });

export const swapSeats = (d: StartDraft, a: string, b: string): StartDraft => ({ ...d, picked: d.picked.map((p) => (p === a ? b : p === b ? a : p)) });

/**
 * The same game, for the crew picked at Start or for none. `from` is me in the crew it was set up for, and `seats` says
 * who a typed name is in the new one. What was chosen for someone goes with them.
 */
export function moveDraft<D extends StartDraft & { partner?: string }>(d: D, from: string, me: { personId: string } | { id: string; name: string }, seats: readonly { id: string; personId: string | null }[]): D {
  const now = new Map([[from, "personId" in me ? me.personId : me.id], ...seats.flatMap((s) => (s.personId ? [[s.id, s.personId] as const] : []))]);
  const to = (id: string) => now.get(id) ?? id;
  const typed = d.names.filter((n) => !now.has(n.id));
  return {
    ...d,
    names: "personId" in me ? typed : [{ ...me, isMe: true }, ...typed],
    picked: d.picked.map(to),
    ...(d.strokes && { strokes: Object.fromEntries(Object.entries(d.strokes).map(([id, n]) => [to(id), n])) }),
    ...(d.partner && { partner: to(d.partner) }),
  };
}

/** The players `play.start` takes. Someone no longer in the crew is left out. */
export function playersOf(d: StartDraft, crew: readonly string[], newId: () => string) {
  type Player = { id: string; strokes?: number; name?: string; isMe?: boolean; personId?: string };
  return d.picked.flatMap((id): Player[] => {
    const typed = d.names.find((n) => n.id === id);
    const strokes = d.strokes?.[id] ? { strokes: d.strokes[id] } : {};
    if (typed) return [{ id: newId(), name: typed.name, ...(typed.isMe && { isMe: true }), ...strokes }];
    return crew.includes(id) ? [{ id: newId(), personId: id, ...strokes }] : [];
  }).map((p, seat) => ({ ...p, seat }));
}
