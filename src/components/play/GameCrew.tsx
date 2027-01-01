"use client";

import { useRouter } from "next/navigation";
import { Button, TextButton } from "@/components/parts/Button";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { CrewDot } from "@/components/parts/CrewDot";
import { OfferCard } from "@/components/parts/OfferCard";
import { BottomSheet } from "@/components/parts/Overlay";
import { PersonFace } from "@/components/parts/PersonFace";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { WhosWho } from "@/components/parts/WhosWho";
import { useCrewFaces } from "@/hooks/useCrewFaces";
import { closeOverlay, showOverlay, stepBack, stepOverlay } from "@/hooks/useOverlay";
import type { CrewFit } from "@/lib/gameCrew";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { showToast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { GAME_CREW_WORD } from "@/lib/vocabulary";
import { useKept } from "@/hooks/useKept";
import { isUnauthorizedError } from "@/lib/authExpiry";
import { problemOf } from "@/components/parts/SignedOutCard";
import { useThisGame } from "./GameProvider";
import { NewCrewFrom } from "./NewCrew";
import { CREW_NEW, crewPath, crewWho, crewWhoAt, GAME_CREW } from "./paths";

/** The names typed for a game with no crew: everyone but me. */
const typed = ({ players, meId }: ReturnType<typeof useThisGame>["game"]) => players.filter((p) => p.id !== meId && !p.personId);

/** Under a finished game with no crew: the crew everyone in it is in, or everyone but one, or a new one. Not now is for good, and for a new crew on every game. */
export function CrewOffer() {
  const { game, locked, reload } = useThisGame();
  const names = typed(game).map((p) => p.name);
  const me = game.players.find((p) => p.id === game.meId);
  const { data: offer } = trpc.gameCrew.suggest.useQuery({ gameId: game.id }, { enabled: game.mine && locked && !game.crewDeclined && names.length > 0, staleTime: Infinity, gcTime: 0 });
  const put = trpc.gameCrew.put.useMutation({ onError: reload });
  const decline = trpc.gameCrew.decline.useMutation({ onSuccess: reload });
  if (!game.mine || !locked || game.crewDeclined || !offer || decline.isSuccess) return null;
  const busy = put.isPending || put.isSuccess || decline.isPending;
  const problem = problemOf(put.error ?? decline.error);
  const added = (crew: string) => {
    showToast(GAME_CREW_WORD.added(crew), "info");
    void reload();
  };
  const notNow = <Button kind="outline" size="full" className="flex-1" disabled={busy} onClick={() => decline.mutate({ gameId: game.id })}>{GAME_CREW_WORD.notNow}</Button>;
  if (offer.ask === "make") {
    return (
      <OfferCard title={GAME_CREW_WORD.makeAsk(names)} line={GAME_CREW_WORD.makeLine} problem={problem}>
        <Button size="full" className="flex-2" disabled={busy} onClick={() => showOverlay(CREW_NEW)}>{GAME_CREW_WORD.make}</Button>
        {notNow}
      </OfferCard>
    );
  }
  const guest = typed(game).find((p) => !offer.seats.some((s) => s.id === p.id));
  return (
    <OfferCard
      title={GAME_CREW_WORD.addAsk(offer.crew.name)}
      line={guest ? GAME_CREW_WORD.staysGuest(guest.name) : GAME_CREW_WORD.addLine([...(me ? [me.name] : []), ...names])}
      problem={problem}
      more={guest && <TextButton disabled={busy} onClick={() => showOverlay(CREW_NEW)}>{GAME_CREW_WORD.makeInstead}</TextButton>}
    >
      <Button size="full" className="flex-2" disabled={busy} onClick={() => put.mutate({ gameId: game.id, crewId: offer.crew.id, seats: offer.seats }, { onSuccess: () => added(offer.crew.name) })}>{GAME_CREW_WORD.add}</Button>
      {notNow}
    </OfferCard>
  );
}

/** Under a crew in Which crew?: who isn't in it, by their names, or for the chosen one by who is a guest under Players. */
export function crewLine(c: CrewFit, names: readonly { id: string; name: string }[], isGuest?: (id: string) => boolean): string {
  if (!names.length) return GAME_CREW_WORD.people(c.some, c.count);
  const out = c.seats.filter((s) => (isGuest ? isGuest(s.id) : !s.people)).flatMap((s) => names.find((p) => p.id === s.id)?.name ?? []);
  return out.length ? GAME_CREW_WORD.notIn(out) : GAME_CREW_WORD.allIn(names.map((p) => p.name));
}

/** What the dot opens: the game's crew, or Which crew? for one with none. */
export function GameCrew({ open }: { open: string | null }) {
  const { game } = useThisGame();
  if (game.crewId && game.crew) return open === GAME_CREW ? <CrewSheet crew={{ id: game.crewId, ...game.crew }} /> : null;
  if (!game.mine) return null;
  if (open?.startsWith(CREW_NEW)) return <NewCrewFrom open={open} />;
  return open === GAME_CREW || crewWhoAt(open) ? <WhichCrew who={crewWhoAt(open)} /> : null;
}

/** `ds.crew_sheet`: who can see the game, and the way to its crew. */
function CrewSheet({ crew }: { crew: { id: string; name: string; color: CrewColor; mark: CrewMark } }) {
  const router = useRouter();
  return (
    <BottomSheet
      title={crew.name}
      head={
        <div className="mb-1 flex items-center gap-3">
          <CrewDot color={crew.color} mark={crew.mark} size={48} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="type-sheet-title break-words">{crew.name}</h2>
            <p className="type-sub break-words text-quiet">{GAME_CREW_WORD.sees(crew.name)}</p>
          </div>
        </div>
      }
      onClose={() => closeOverlay()}
      action={<Button kind="outline" size="full" onClick={() => closeOverlay(() => router.push(crewPath(crew.id)))}>{GAME_CREW_WORD.goTo(crew.name)}</Button>}
    >
      {null}
    </BottomSheet>
  );
}

function WhichCrew({ who }: { who: string | null }) {
  const { game, reload } = useThisGame();
  const { data: crews } = trpc.gameCrew.crews.useQuery({ gameId: game.id }, { staleTime: 0 });
  const names = typed(game);
  const [picked, pick] = useKept<string | null>("whichCrew", null);
  /** Who each name is, where it was changed here. */
  const [changed, change] = useKept<Record<string, string | null>>("whosWho", {});
  // The first crew that has everyone, to begin with. Nothing is saved before the button, which names the crew.
  const crew = crews?.find((c) => c.id === picked) ?? (names.length > 0 ? crews?.find((c) => c.seats.every((s) => s.personId)) : undefined);
  const mine = trpc.crews.mine.useQuery(undefined, { enabled: !!crew });
  const myPersonId = mine.data?.find((c) => c.id === crew?.id)?.myPersonId;
  const faces = useCrewFaces(crew?.id ?? null);
  const others = faces?.filter((f) => !game.meId || f.id !== myPersonId);
  const personOf = (seat: string) => (seat in changed ? changed[seat] : (crew?.seats.find((s) => s.id === seat)?.personId ?? null));
  const seats = names.flatMap(({ id }) => {
    const personId = personOf(id);
    return personId ? [{ id, personId }] : [];
  });
  const put = trpc.gameCrew.put.useMutation({ onSuccess: () => closeOverlay(() => void reload()) });
  const add = (to: CrewFit) => put.mutate({ gameId: game.id, crewId: to.id, seats }, { onSuccess: () => showToast(GAME_CREW_WORD.added(to.name), "info") });
  const busy = put.isPending || put.isSuccess;
  const asked = names.find((p) => p.id === who);

  return (
    <>
      <BottomSheet
        title={GAME_CREW_WORD.addTitle}
        onClose={() => !busy && closeOverlay()}
        action={
          crew ? (
            <div className="flex flex-col gap-2">
              <p className="text-center type-sub text-quiet">{GAME_CREW_WORD.forGood}</p>
              {put.error && !isUnauthorizedError(put.error) && <p role="alert" className="text-center type-sub text-danger-text">{put.error.message}</p>}
              <Button size="full" disabled={busy || !faces || !mine.data} onClick={() => add(crew)}>{GAME_CREW_WORD.addTo(crew.name)}</Button>
            </div>
          ) : null
        }
      >
        {!!crews?.length && <SectionLabel>{GAME_CREW_WORD.yourCrews}</SectionLabel>}
        <div role="radiogroup" aria-label={GAME_CREW_WORD.yourCrews} className="flex flex-col gap-1.5">
          {crews?.map((c) => (
            <ChoiceRow
              key={c.id} title={c.name} sub={crewLine(c, names, c.id === crew?.id ? (id) => !personOf(id) : undefined)} on={c.id === crew?.id} lead={<CrewDot color={c.color} mark={c.mark} />}
              onPick={() => {
                pick(c.id);
                if (c.id !== crew?.id) change({});
              }}
            />
          ))}
        </div>
        {crews && <Button kind="add" size="full" disabled={busy} onClick={() => stepOverlay(CREW_NEW)}>+ {GAME_CREW_WORD.newCrew}</Button>}
        {crew && names.length > 0 && (
          <section className="mt-1.5 flex flex-col gap-1.5">
            <SectionLabel hint={GAME_CREW_WORD.playersHint(crew.name)}>{GAME_CREW_WORD.players}</SectionLabel>
            <WhosWho rows={names.map(({ id, name }) => ({ id, name, face: others?.find((f) => f.id === personOf(id)) ?? null, none: GAME_CREW_WORD.guest }))} onOpen={(id) => !busy && stepOverlay(crewWho(id))} />
          </section>
        )}
      </BottomSheet>
      {asked && crew && others && (
        <BottomSheet title={GAME_CREW_WORD.whoIs(asked.name)} onClose={() => stepBack(GAME_CREW)} action={null}>
          <ChoiceRow
            title={GAME_CREW_WORD.guest} sub={GAME_CREW_WORD.guestLine(crew.name)} on={!personOf(asked.id)}
            onPick={() => {
              change({ ...changed, [asked.id]: null });
              stepBack(GAME_CREW);
            }}
          />
          {others.length > 0 && <div className="pt-1.5"><SectionLabel>{crew.name}</SectionLabel></div>}
          <div className="grid grid-cols-4 gap-x-1 gap-y-[18px] pt-1.5">
            {others.map((f) => (
              <PersonFace
                key={f.id} face={f} on={personOf(asked.id) === f.id}
                onToggle={() => {
                  // One person can't be two players: whoever had them is a name again.
                  const had = names.filter((p) => p.id !== asked.id && personOf(p.id) === f.id).map((p) => [p.id, null] as const);
                  change({ ...changed, ...Object.fromEntries(had), [asked.id]: f.id });
                  stepBack(GAME_CREW);
                }}
              />
            ))}
          </div>
        </BottomSheet>
      )}
    </>
  );
}
