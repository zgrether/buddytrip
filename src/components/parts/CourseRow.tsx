import { ChevronRight, Flag } from "lucide-react";
import { COURSE_WORD } from "@/lib/vocabulary";

/** `ds.course_row`: the course a round is played on, or the way to pick one. */
export function CourseRow({ course, onOpen }: { course: { name: string; about: string } | null; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 rounded-xl border-[1.5px] border-line bg-card py-1.5 pr-3.5 pl-2.5 text-left">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-team-green-tint"><Flag size={19} /></span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="line-clamp-2 type-row-title">{course?.name ?? COURSE_WORD.pick}</span>
        <span className="type-sub text-quiet">{course?.about ?? COURSE_WORD.pickHint}</span>
      </span>
      {course ? <span className="type-row-title text-pen-text">{COURSE_WORD.change}</span> : <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />}
    </button>
  );
}
