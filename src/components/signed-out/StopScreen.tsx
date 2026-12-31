"use client";

import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/parts/Button";
import { SHEET_WORD, STOP_WORD } from "@/lib/vocabulary";
import type { StopLinkParts } from "@/server/lib/stopLink";
import { LinkScreen } from "./LinkScreen";
import { Problem } from "./SignedOutScreen";

/** `/stop` (p3-Stop, p3-Stopped, p3-StopUndone). `link` is null when it isn't one of ours, or `failed` to be read. */
export function StopScreen({ link, stopped = false, failed = false }: { link: StopLinkParts | null; stopped?: boolean; failed?: boolean }) {
  const router = useRouter();
  const [trying, start] = useTransition();
  const [now, setNow] = useState<"ask" | "stopped" | "allowed">(stopped ? "stopped" : "ask");
  const press = useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: async (method: "POST" | "DELETE") => {
      const answer = await fetch(`/stop/mail?${new URLSearchParams({ ...link })}`, { method });
      if (!answer.ok) throw new Error(`stop: ${answer.status}`);
    },
    onSuccess: (_, method) => setNow(method === "POST" ? "stopped" : "allowed"),
  });
  const problem = press.error && <Problem>{SHEET_WORD.notSaved}</Problem>;

  if (failed) {
    return (
      <LinkScreen>
        <Problem>{SHEET_WORD.notLoaded}</Problem>
        <Button kind="outline" size="full" disabled={trying} onClick={() => start(() => router.refresh())}>{SHEET_WORD.tryAgain}</Button>
      </LinkScreen>
    );
  }
  if (!link) return <LinkScreen><Says title={STOP_WORD.bad}>{STOP_WORD.badLine}</Says></LinkScreen>;
  if (now === "ask") {
    return (
      <LinkScreen>
        <Says title={STOP_WORD.ask}>{STOP_WORD.askLine}</Says>
        <AtTheEnd>{problem}<Button size="full" disabled={press.isPending} onClick={() => press.mutate("POST")}>{STOP_WORD.stop}</Button></AtTheEnd>
      </LinkScreen>
    );
  }
  return (
    <LinkScreen>
      <div role="status" className="flex flex-col items-center gap-3 pt-1 text-center">
        <Check aria-hidden="true" size={30} strokeWidth={2.6} className="text-pen-text" />
        {now === "stopped" ? <Says title={STOP_WORD.stopped}>{STOP_WORD.stoppedLine}</Says> : <Says title={STOP_WORD.allowed}>{STOP_WORD.allowedLine}</Says>}
      </div>
      {now === "stopped" && (
        <AtTheEnd>{problem}<Button kind="outline" size="full" disabled={press.isPending} onClick={() => press.mutate("DELETE")}>{STOP_WORD.allow}</Button></AtTheEnd>
      )}
    </LinkScreen>
  );
}

const Says = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1">
    <h1 className="type-headline">{title}</h1>
    <p className="type-body text-quiet">{children}</p>
  </div>
);

/** The bottom of a phone, and right under the words on a wide screen. */
const AtTheEnd = ({ children }: { children: ReactNode }) => <div className="mt-auto flex flex-col gap-3 lg:mt-0">{children}</div>;
