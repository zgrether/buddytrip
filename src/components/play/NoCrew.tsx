import Link from "next/link";
import { buttonLook } from "@/components/parts/Button";
import { CREWS_WORD } from "@/lib/vocabulary";
import { Failed } from "./Failed";
import { CREWS } from "./paths";
import { TabScreen } from "./TabScreen";

/** Not one of theirs, deleted, or it couldn't be read. */
export const NoCrew = ({ gone, onRetry }: { gone: boolean; onRetry: () => void }) => (
  <TabScreen tab="crews">
    {gone ? (
      <div className="flex flex-col items-start gap-3 px-1 pt-2">
        <div className="flex flex-col gap-1">
          <h1 className="type-sheet-title">{CREWS_WORD.gone}</h1>
          <p className="type-body text-quiet">{CREWS_WORD.goneLine}</p>
        </div>
        <Link replace href={CREWS} className={buttonLook("outline")}>{CREWS_WORD.toCrews}</Link>
      </div>
    ) : <Failed onRetry={onRetry} />}
  </TabScreen>
);
