"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionPair } from "@/components/parts/ActionPair";
import { Avatar } from "@/components/parts/Avatar";
import { Button, TextButton } from "@/components/parts/Button";
import { Choice } from "@/components/parts/Choice";
import { CrewDot, CrewStrip } from "@/components/parts/CrewDot";
import { CrewLookFields } from "@/components/parts/CrewLookFields";
import { CrewMarks } from "@/components/parts/CrewMarks";
import { EmailField } from "@/components/parts/EmailField";
import { BottomSheet, LayerPanel, UNDER_SAVE } from "@/components/parts/Overlay";
import { PersonFace } from "@/components/parts/PersonFace";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { Problem } from "@/components/parts/SignedOutCard";
import { TextField } from "@/components/parts/TextField";
import { useKept } from "@/hooks/useKept";
import { useSettled } from "@/hooks/useSettled";
import { closeOverlay, stepBack, stepOverlay } from "@/hooks/useOverlay";
import { GOLF_FORMATS, isGolf, type GolfFormat } from "@/lib/golf";
import { FREE_SHEET } from "@/lib/sheets/library";
import { CREW_ROLES, type CrewColor, type CrewMark, type CrewRole } from "@/lib/storedNames";
import { useAuthUser } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc-client";
import { showToast } from "@/lib/toast";
import { looksLikeEmail } from "@/lib/typedEmail";
import { dayWords, GAME_CREW_WORD, NEW_CREW_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { rememberMade } from "./lastCrew";
import { CREW_ADD, CREW_ICON, CREW_NEW, crewMembersPath, crewPerson, crewPersonAt } from "./paths";

const LONGEST = 80;
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

interface Draft {
  /** The player, or for someone added here an id of its own. */
  id: string;
  name: string;
  email: string;
  role: CrewRole;
  added: boolean;
}

/** A new crew, from the Crews tab: me, and whoever is added here. Making it opens its Members, where the rest come in. */
export function NewCrew({ open }: { open: string }) {
  const router = useRouter();
  const utils = trpc.useUtils();
  // Made here, so one sent twice makes one crew.
  const [id] = useState(() => crypto.randomUUID());
  const make = trpc.crews.create.useMutation({
    onSuccess: () => {
      void utils.crews.mine.invalidate();
      void utils.crewPage.list.invalidate();
      closeOverlay(() => router.push(crewMembersPath(id)));
    },
  });
  return (
    <CrewForm
      open={open} first="" begin={[]} making={make}
      onMake={({ people, ...crew }) => make.mutate({ id, ...crew, people: people.map(({ name, email, role }) => ({ name, email, role })) })}
    />
  );
}

/** A crew made from this game. A name with no email stays a name on the game. */
export function NewCrewFrom({ open }: { open: string }) {
  const { game, title, reload } = useThisGame();
  const utils = trpc.useUtils();
  const user = useAuthUser();
  // Made here, so the server can tell a crew made now from one the game already had.
  const [id] = useState(() => crypto.randomUUID());
  const golf = isGolf(game);
  const played = new Date(game.finishedAt ?? game.startedAt ?? game.serverTime);
  // "Scrabble · Dec 3", and golf's "Stroke play · Pine Ridge".
  const about = `${golf && !game.name ? GOLF_FORMATS[game.gameTypeId as GolfFormat].name : title} · ${(golf && game.courseName) || dayWords(played)}`;
  const make = trpc.gameCrew.make.useMutation({
    onSuccess: ({ crewId }, sent) => {
      if (user) rememberMade(user.id, game.id, crewId);
      showToast(GAME_CREW_WORD.added(sent.name), "info");
      void utils.crews.mine.invalidate();
      closeOverlay(() => void reload());
    },
  });
  return (
    <CrewForm
      open={open} from={{ gameId: game.id, about }} making={make}
      first={(golf ? NEW_CREW_WORD.golfOn(played) : !game.name && game.sheet === FREE_SHEET.id ? NEW_CREW_WORD.gameNight : NEW_CREW_WORD.nightOf(title)).slice(0, LONGEST)}
      begin={game.players.filter((p) => p.id !== game.meId).map((p) => ({ id: p.id, name: p.name, email: "", role: "member", added: false }))}
      onMake={({ people, ...crew }) => make.mutate({ gameId: game.id, crewId: id, ...crew, people: people.map(({ id, name, email, role, added }) => ({ ...(!added && { id }), name, email, role })) })}
    />
  );
}

/** What a new crew is called and looks like, and who's in it. */
function CrewForm({ open, first, begin, from, making, onMake }: {
  open: string;
  /** What it's called, and who's in it, to begin with. */
  first: string;
  begin: Draft[];
  /** The game it's made from. */
  from?: { gameId: string; about: string };
  making: { isPending: boolean; isSuccess: boolean; error: { message: string } | null };
  onMake: (crew: { name: string; color: CrewColor; mark: CrewMark; people: Draft[] }) => void;
}) {
  const { data: me } = trpc.users.getMe.useQuery();
  const [name, setName] = useKept("crewName", first);
  const [color, setColor] = useKept<CrewColor>("crewColor", "default");
  const [mark, setMark] = useKept<CrewMark>("crewMark", "pmdf");
  const [people, setPeople] = useKept("crewPeople", begin);
  const busy = making.isPending || making.isSuccess;
  const withEmail = people.filter((p) => p.email);
  // What each sheet asked already, so this asks again only after signing back in.
  const checks = trpc.useQueries((t) => withEmail.map((p) => t.gameCrew.checkEmail({ gameId: from?.gameId, email: p.email }, { staleTime: Infinity, retry: false })));
  const emailed = (sends: boolean) => withEmail.filter((_, i) => checks[i].data?.sends === sends).map((p) => p.name);
  const [will, wont] = [emailed(true), emailed(false)];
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
          <Problem error={making.error} className="text-center" />
          {(will.length > 0 || wont.length > 0) && <p className="text-center type-sub break-words text-quiet">{[will.length > 0 && NEW_CREW_WORD.willEmail(will), wont.length > 0 && NEW_CREW_WORD.wontEmail(wont)].filter(Boolean).join(" ")}</p>}
          <Button
            size="full"
            // A game's names become people only with an email, and a crew made from it is for them.
            disabled={!name.trim() || (!!from && !people.some((p) => p.email)) || busy}
            onClick={() => onMake({ name: name.trim(), color, mark, people: withEmail })}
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
        <CrewLookFields color={color} mark={mark} onColor={setColor} onIcon={() => stepOverlay(CREW_ICON)} />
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
        {from && <p className="type-sub text-quiet">{NEW_CREW_WORD.goesIn(from.about)}</p>}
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
          key={asked.id} gameId={from?.gameId} person={asked} sub={asked.added || !from ? undefined : NEW_CREW_WORD.nameOn(from.about)} taken={(email) => taken(asked.id, email)} onSave={save} onClose={back}
          onRemove={asked.added ? () => {
            setPeople(people.filter((p) => p.id !== asked.id));
            back();
          } : undefined}
        />
      )}
      {open === CREW_ADD && <PersonSheet gameId={from?.gameId} person={null} taken={(email) => taken(undefined, email)} onSave={save} onClose={back} />}
    </LayerPanel>
  );
}

/** One person in the new crew. A name from the game may be left without an email; anyone else needs one. */
function PersonSheet({ gameId, person, sub, taken, onSave, onRemove, onClose }: { gameId?: string; person: Draft | null; sub?: string; taken: (email: string) => boolean; onSave: (next: Draft) => void; onRemove?: () => void; onClose: () => void }) {
  const [name, setName] = useKept("personName", person?.name ?? "");
  const [email, setEmail] = useKept("personEmail", person?.email ?? "");
  const [role, setRole] = useKept<CrewRole>("personRole", person?.role ?? "member");
  const address = email.trim();
  const good = looksLikeEmail(address);
  const twice = good && taken(address);
  const settled = useSettled(address);
  const check = trpc.gameCrew.checkEmail.useQuery({ gameId, email: settled }, { enabled: looksLikeEmail(settled) && !taken(settled), staleTime: Infinity, retry: false });
  const says = !twice && good && settled === address && check.data ? check.data : null;
  const optional = !!person && !person.added;
  const next = { name: name.trim(), email: address, role: address ? role : "member" } as const;
  const was = person ?? { name: "", email: "", role: "member" };
  const same = next.name === was.name && next.email === was.email;
  const ready = !(same && next.role === was.role) && !!next.name && (good ? !twice : optional && !address);
  const save = () => ready && onSave({ id: person?.id ?? crypto.randomUUID(), ...next, added: person?.added ?? true });
  const title = person?.name ?? NEW_CREW_WORD.addSomeone;
  return (
    <BottomSheet
      title={title} stays={!same || role !== was.role}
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
      action={
        <>
          <ActionPair action={NEW_CREW_WORD.save} off={!ready} onAction={save} onCancel={onClose} />
          {onRemove && <TextButton danger className={UNDER_SAVE} onClick={onRemove}>{NEW_CREW_WORD.remove}</TextButton>}
        </>
      }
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
          <EmailField aria-label={NEW_CREW_WORD.email} value={email} onChange={(e) => setEmail(e.target.value)} bad={twice ? NEW_CREW_WORD.twice : null} says={says} />
        </div>
        {(good || !optional) && (
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{NEW_CREW_WORD.role}</SectionLabel>
            <div role="radiogroup" aria-label={NEW_CREW_WORD.role} className="flex gap-2">
              {[...CREW_ROLES].sort((a) => (a === "member" ? -1 : 1)).map((r) => <Choice key={r} label={NEW_CREW_WORD.roles[r]} on={r === role} onPick={() => setRole(r)} />)}
            </div>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </BottomSheet>
  );
}
