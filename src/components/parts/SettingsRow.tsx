import { ChevronDown, ChevronRight, ChevronUp, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** `ds.settings_zone`: a section of a settings page. */
export function SettingsZone({ label, danger = false }: { label: string; danger?: boolean }) {
  return (
    <div className="mt-1.5 flex items-center gap-2.5">
      <h2 className={`type-section ${danger ? "text-danger-text" : "text-quiet"}`}>{label}</h2>
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
    </div>
  );
}

const TONE = {
  plain: { tile: "bg-raised text-ink", title: "text-ink" },
  done: { tile: "bg-chosen text-pen-text", title: "text-ink" },
  waiting: { tile: "bg-waiting-wash text-waiting-text", title: "text-waiting-text" },
  danger: { tile: "bg-danger-wash text-danger-text", title: "text-danger-text" },
} as const;

/** `ds.settings_row`: tapped, it does its thing, or with a `body` opens and closes in place. */
export function SettingsRow({ icon: Icon, title, sub, tone = "plain", onClick, open, disabled, children }: {
  icon: LucideIcon;
  title: ReactNode;
  sub?: ReactNode;
  tone?: keyof typeof TONE;
  onClick: () => void;
  /** Undefined where the row has no body. */
  open?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const Arrow = open === undefined ? ChevronRight : open ? ChevronUp : ChevronDown;
  return (
    <div className="shrink-0 overflow-hidden rounded-[14px] border-[1.5px] border-line bg-card">
      <button type="button" onClick={onClick} disabled={disabled} aria-expanded={open} className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left disabled:cursor-default">
        <span aria-hidden="true" className={`flex size-[38px] shrink-0 items-center justify-center rounded-[10px] ${TONE[tone].tile}`}><Icon size={18} /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className={`type-row-title ${TONE[tone].title}`}>{title}</span>
          {sub && <span className="type-sub text-quiet">{sub}</span>}
        </span>
        {!disabled && <Arrow aria-hidden="true" size={18} className="shrink-0 text-quiet" />}
      </button>
      {open && <div className="border-t border-page">{children}</div>}
    </div>
  );
}
