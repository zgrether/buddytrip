import { GAME_STATE_WORD } from "@/lib/vocabulary";

/** `ds.review_badge`: a finished game that's open for corrections. It stands where the result would. */
export const InReview = () => (
  <span className="shrink-0 whitespace-nowrap rounded-md border border-waiting-line bg-waiting-wash px-[7px] py-[3px] type-label text-waiting-text">
    {GAME_STATE_WORD.inReview}
  </span>
);
