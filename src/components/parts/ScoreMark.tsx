const LOOK = {
  double: "outline-[1.5px] outline-offset-[1.5px] outline-ink outline-solid",
  line: "border-[1.5px] border-ink",
} as const;

/** How far from par, as a printed card marks it. Null: plain, as at par or with no par to go by. */
export function markOf(score: number, par: number | null | undefined): "eagle" | "birdie" | "bogey" | "double" | null {
  if (par == null || score === par) return null;
  if (score < par) return score === par - 1 ? "birdie" : "eagle";
  return score === par + 1 ? "bogey" : "double";
}
const SHAPE = {
  eagle: `rounded-full ${LOOK.line} ${LOOK.double}`,
  birdie: `rounded-full ${LOOK.line}`,
  bogey: `rounded-[3px] ${LOOK.line}`,
  double: `rounded-[3px] ${LOOK.line} ${LOOK.double}`,
} as const;

/** `ds.score_mark`: a golf score with its shape, in Ink and never in color. `large` is the entry screen's box. */
export function ScoreMark({ score, par, large = false }: { score: number; par?: number | null; large?: boolean }) {
  const mark = markOf(score, par);
  return (
    <span data-mark={mark ?? undefined} className={`inline-flex items-center justify-center ${large ? "size-[30px] type-score" : "size-[22px] type-time"} ${mark ? SHAPE[mark] : ""}`}>
      {score}
    </span>
  );
}
