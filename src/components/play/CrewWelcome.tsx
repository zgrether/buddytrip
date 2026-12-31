"use client";

import { Avatar } from "@/components/parts/Avatar";
import { Button } from "@/components/parts/Button";
import { CrewDot } from "@/components/parts/CrewDot";
import { FlipTile } from "@/components/parts/FlipTile";
import { WelcomeCard } from "@/components/parts/Overlay";
import type { PickableFace } from "@/components/parts/PersonFace";
import { dropOverlay } from "@/hooks/useOverlay";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { trpc } from "@/lib/trpc-client";
import { INVITED_WORD } from "@/lib/vocabulary";

/** How many fit across. */
const FACES = 4;

/** Over the crew's page, once, for someone who just joined by an invite (p-CrewWelcome). The numbers wait for the crew's first game. */
export function CrewWelcome({ crew, faces }: { crew: { id: string; name: string; color: CrewColor; mark: CrewMark }; faces: PickableFace[] }) {
  const { data: numbers, isPending } = trpc.crewPage.numbers.useQuery({ crewId: crew.id });
  // One card, and not one that grows under the thumb. When they couldn't be read, it goes without them.
  if (isPending) return null;
  const title = INVITED_WORD.welcome(crew.name);
  const tiles = numbers && [[numbers.played, INVITED_WORD.played(numbers.played)], [numbers.on, INVITED_WORD.on], [numbers.week, INVITED_WORD.week]] as const;
  return (
    <WelcomeCard label={title} onClose={() => dropOverlay()}>
      <CrewDot color={crew.color} mark={crew.mark} size={64} />
      <h2 className="max-w-full type-headline text-balance break-words">{title}</h2>
      <div className="flex justify-center gap-3.5">
        {faces.filter((f) => !f.pending).slice(0, FACES).map((f) => (
          <span key={f.id} className="flex w-[52px] flex-col items-center gap-1">
            <Avatar name={f.name} mark={f.mark} photo={f.photo} size={44} />
            <span className="max-w-full truncate type-meta text-quiet">{f.name}</span>
          </span>
        ))}
      </div>
      {tiles && !!(numbers.played || numbers.on) && (
        <div className="grid w-full grid-cols-3">
          {tiles.map(([value, name]) => (
            <span key={name} className="flex flex-col items-center gap-1.5">
              <FlipTile value={value} />
              <span className="type-meta text-quiet">{name}</span>
            </span>
          ))}
        </div>
      )}
      <Button size="full" className="w-full" onClick={() => dropOverlay()}>{INVITED_WORD.go}</Button>
    </WelcomeCard>
  );
}
