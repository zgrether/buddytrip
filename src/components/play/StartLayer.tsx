"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { closeOverlay, useOverlay } from "@/hooks/useOverlay";
import { gamePath, startAt, type StartAt } from "./paths";
import { StartStep } from "./StartStep";
import { WhoStep } from "./WhoStep";

/** + Start, over whatever page it was opened on. A new page starts it afresh. */
export function StartLayer() {
  return <Layer key={usePathname()} />;
}

function Layer() {
  const { open } = useOverlay();
  const router = useRouter();
  /** The step Start was tapped on, kept up until the new game is there. */
  const [started, setStarted] = useState<StartAt | null>(null);
  const at = startAt(open) ?? started;
  if (at?.step === "what") return <StartStep crewsOpen={at.crews} />;
  if (at?.step !== "who") return null;
  return (
    <WhoStep
      sheetId={at.sheetId}
      crewId={at.crewId}
      onStarted={(gameId) => {
        setStarted(at);
        closeOverlay(() => router.push(gamePath(gameId)));
      }}
    />
  );
}
