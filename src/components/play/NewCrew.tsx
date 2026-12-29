"use client";

import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/parts/Avatar";
import { Button } from "@/components/parts/Button";
import { Choice } from "@/components/parts/Choice";
import { CrewColors, CrewDot, CrewStrip } from "@/components/parts/CrewDot";
import { CrewMarks, markWords } from "@/components/parts/CrewMarks";
import { BottomSheet, LayerPanel } from "@/components/parts/Overlay";
import { PersonFace } from "@/components/parts/PersonFace";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { TextField } from "@/components/parts/TextField";
import { closeOverlay, stepBack, stepOverlay } from "@/hooks/useOverlay";
import { GOLF_FORMATS, isGolf, type GolfFormat } from "@/lib/golf";
import { FREE_SHEET } from "@/lib/sheets/library";
import { CREW_ROLES, type CrewColor, type CrewMark, type CrewRole } from "@/lib/storedNames";
import { useAuthUser } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc-client";
import { showToast } from "@/lib/toast";
import { dayWords, GAME_CREW_WORD, NEW_CREW_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { rememberMade } from "./lastCrew";
import { CREW_ADD, CREW_ICON, CREW_NEW, crewPerson, crewPersonAt } from "./paths";

const LONGEST = 80;
/** Enough to ask about it. Whether it's a good one is the database's to say. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CHECK_AFTER_MS = 500;
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

interface Draft {
  /** The player, or for someone added here an id of its own. */
  id: string;
  name: string;
  email: string;
  role: CrewRole;
  added: boolean;
}

/** A crew made from this game: what it's called and looks like, and who's in it. A name with no email stays a name on the game. */
export function NewCrew({ open }: { open: string }) {
  const { game, title, reload } = useThisGame();
  const utils = trpc.useUtils();
  const user = useAuthUser();
  const { data: me } = trpc.users.getMe.useQuery();
  const golf = isGolf(game);
  const played = new Date(game.finishedAt ?? game.startedAt ?? game.serverTime);
  // "Scrabble · Dec 3", and golf's "Stroke play · Pine Ridge".
  const about = `${golf && !game.name ? GOLF_FORMATS[game.gameTypeId as GolfFormat].name : title} · ${(golf && game.courseName) || dayWords(played)}`;

  const [name, setName] = useState(() => (golf ? NEW_CREW_WORD.golfOn(played) : !game.name && game.sheet === FREE_SHEET.id ? NEW_CREW_WORD.gameNight : NEW_CREW_WORD.nightOf(title)).slice(0, LONGEST));
  const [color, setColor] = useState<CrewColor>("default");
  const [mark, setMark] = useState<CrewMark>("pmdf");
  const [people, setPeople] = useState<Draft[]>(() => game.players.filter((p) => p.id !== game.meId).map((p) => ({ id: p.id, name: p.name, email: "", role: "member", added: false })));
  const make = trpc.gameCrew.make.useMutation({
    onSuccess: ({ crewId }, sent) => {
      if (user) rememberMade(user.id, game.id, crewId);
      showToast(GAME_CREW_WORD.added(sent.name), "info");
      void utils.crews.mine.invalidate();
      closeOverlay(() => void reload());
    },
  });
  const busy = make.isPending || make.isSuccess;
  const back = () => stepBack(CREW_NEW);
  const asked = people.find((p) => p.id === crewPersonAt(open));
  const save = (next: Draft) => {
    setPeople(people.some((p) => p.id === next.id) ? people.map((p) => (p.id === next.id ? next : p)) : [...people, next]);
    back();
  };
  const taken = (id: string | undefined, email: string) => [...people.filter((p) => p.id !== id).map((p) => p.email), me?.email ?? ""].some((e) => e !== "" && sameEmail(e, email));

  return (
    <LayerPanel
      label={NEW_CREW_WORD.title}
      crew={color}
      onClose={() => !busy && closeOverlay()}
      band={
        <>
          <CrewStrip color={color} />
          <div className="flex min-h-[62px] items-center gap-2.5 px-2 py-1.5">
            <button type="button" disabled={busy} onClick={() => stepBack(CREW_NEW)} aria-label="Back" className="flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center"><ChevronLeft aria-hidden="true" size={22} strokeWidth={2.4} /></button>
            <CrewDot color={color} mark={mark} size={40} />
            <h1 className="flex min-w-0 flex-1 flex-col">
              <span className="truncate type-title">{name.trim() || NEW_CREW_WORD.namePlaceholder}</span>
              <span className="type-subtitle">{NEW_CREW_WORD.title}</span>
            </h1>
          </div>
        </>
      }
      buttons={
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {make.error && <p role="alert" className="text-center type-sub text-danger-text">{make.error.message}</p>}
          <Button
            size="full"
            disabled={!name.trim() || !people.some((p) => p.email) || busy}
            onClick={() => make.mutate({
              gameId: game.id, name: name.trim(), color, mark,
              people: people.filter((p) => p.email).map(({ id, name, email, role, added }) => ({ ...(!added && { id }), name, email, role })),
            })}
          >
            {NEW_CREW_WORD.make}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <section className="flex flex-col gap-2">
          <SectionLabel>{NEW_CREW_WORD.name}</SectionLabel>
          <TextField aria-label={NEW_CREW_WORD.name} placeholder={NEW_CREW_WORD.namePlaceholder} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="done" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </section>
        <section className="flex flex-col gap-1">
          <SectionLabel>{NEW_CREW_WORD.color}</SectionLabel>
          <CrewColors label={NEW_CREW_WORD.color} value={color} onPick={setColor} />
        </section>
        <section className="flex flex-col gap-2">
          <SectionLabel>{NEW_CREW_WORD.icon}</SectionLabel>
          <button type="button" aria-haspopup="dialog" onClick={() => stepOverlay(CREW_ICON)} className="flex min-h-[60px] cursor-pointer items-center gap-3 rounded-[14px] bg-card px-3 py-2 text-left">
            <CrewDot color={color} mark={mark} size={40} />
            <span className="flex-1 type-row-title">{markWords(mark)}</span>
            <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
          </button>
        </section>
        <section className="flex flex-col gap-2.5">
          <SectionLabel>{NEW_CREW_WORD.people}</SectionLabel>
          <div className="grid grid-cols-4 gap-x-1 gap-y-[18px] pt-1.5">
            {me && <PersonFace face={{ id: me.id, name: me.name, photo: me.avatar_url }} chip={NEW_CREW_WORD.roles.admin} />}
            {people.map((p) => (
              <PersonFace key={p.id} face={{ id: p.id, name: p.name, plain: !p.email, pending: !!p.email }} chip={p.email && p.role === "admin" ? NEW_CREW_WORD.roles.admin : undefined} onToggle={() => stepOverlay(crewPerson(p.id))} />
            ))}
          </div>
          {people.some((p) => !p.email) && <p className="type-sub text-quiet">{NEW_CREW_WORD.hint}</p>}
          <Button kind="add" size="full" onClick={() => stepOverlay(CREW_ADD)}>+ {NEW_CREW_WORD.addSomeone}</Button>
        </section>
        <p className="type-sub text-quiet">{NEW_CREW_WORD.goesIn(about)}</p>
      </div>
      {open === CREW_ICON && (
        <BottomSheet title={NEW_CREW_WORD.icon} onClose={back} action={null}>
          <CrewMarks
            color={color} value={mark}
            onPick={(m) => {
              setMark(m);
              back();
            }}
          />
        </BottomSheet>
      )}
      {asked && (
        <PersonSheet
          key={asked.id} person={asked} sub={asked.added ? undefined : NEW_CREW_WORD.nameOn(about)} taken={(email) => taken(asked.id, email)} onSave={save} onClose={back}
          onRemove={asked.added ? () => {
            setPeople(people.filter((p) => p.id !== asked.id));
            back();
          } : undefined}
        />
      )}
      {open === CREW_ADD && <PersonSheet person={null} taken={(email) => taken(undefined, email)} onSave={save} onClose={back} />}
    </LayerPanel>
  );
}

/** One person in the new crew. A name from the game may be left without an email; anyone else needs one. */
function PersonSheet({ person, sub, taken, onSave, onRemove, onClose }: { person: Draft | null; sub?: string; taken: (email: string) => boolean; onSave: (next: Draft) => void; onRemove?: () => void; onClose: () => void }) {
  const { game } = useThisGame();
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  const [role, setRole] = useState<CrewRole>(person?.role ?? "member");
  const address = email.trim();
  const good = EMAIL.test(address);
  const twice = good && taken(address);
  // Asked once the typing stops.
  const [settled, settle] = useState(address);
  useEffect(() => {
    const timer = setTimeout(() => settle(address), CHECK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [address]);
  const check = trpc.gameCrew.checkEmail.useQuery({ gameId: game.id, email: settled }, { enabled: EMAIL.test(settled) && !taken(settled), staleTime: Infinity, retry: false });
  const says = !twice && good && settled === address && check.data && check.data !== "unknown" ? check.data : null;
  const optional = !!person && !person.added;
  const ready = !!name.trim() && (good ? !twice : optional && !address);
  const save = () => ready && onSave({ id: person?.id ?? crypto.randomUUID(), name: name.trim(), email: address, role: address ? role : "member", added: person?.added ?? true });
  const title = person?.name ?? NEW_CREW_WORD.addSomeone;
  return (
    <BottomSheet
      title={title}
      head={person && (
        <div className="mb-1 flex items-center gap-3">
          <Avatar name={person.name} plain={!person.email} size={48} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="truncate type-sheet-title">{person.name}</h2>
            {sub && <p className="type-sub text-quiet">{sub}</p>}
          </div>
        </div>
      )}
      onClose={onClose}
      action={<Button size="full" disabled={!ready} onClick={save}>{NEW_CREW_WORD.save}</Button>}
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <SectionLabel>{NEW_CREW_WORD.nameHere}</SectionLabel>
          <TextField autoFocus={!person} aria-label={NEW_CREW_WORD.nameHere} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="next" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <SectionLabel>{NEW_CREW_WORD.email}</SectionLabel>
          <TextField
            type="email" inputMode="email" aria-label={NEW_CREW_WORD.email} maxLength={320} autoComplete="off" autoCapitalize="none" enterKeyHint="done" value={email} onChange={(e) => setEmail(e.target.value)}
            className={twice ? "border-danger-line!" : says === "account" ? "border-pen-text!" : says === "none" ? "border-waiting-line!" : ""}
          />
          <p role="status" className={`flex min-h-[18px] items-center gap-1.5 type-sub ${twice ? "text-danger-text" : says === "none" ? "text-waiting-text" : "text-pen-text"}`}>
            {twice ? NEW_CREW_WORD.twice : says && <>{says === "account" && <Check aria-hidden="true" size={14} strokeWidth={3} className="shrink-0" />}{NEW_CREW_WORD.check[says]}</>}
          </p>
        </div>
        {(good || !optional) && (
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{NEW_CREW_WORD.role}</SectionLabel>
            <div role="radiogroup" aria-label={NEW_CREW_WORD.role} className="flex gap-2">
              {[...CREW_ROLES].sort((a) => (a === "member" ? -1 : 1)).map((r) => <Choice key={r} label={NEW_CREW_WORD.roles[r]} on={r === role} onPick={() => setRole(r)} />)}
            </div>
          </div>
        )}
        {onRemove && <Button kind="danger" className="self-start" onClick={onRemove}>{NEW_CREW_WORD.remove}</Button>}
        <button type="submit" hidden />
      </form>
    </BottomSheet>
  );
}
