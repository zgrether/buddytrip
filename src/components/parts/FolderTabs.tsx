"use client";

/** `ds.folder_tabs`: the chosen one takes the page's color and rises into the band above it, like a file folder's. */
export function FolderTabs<T extends string>({ label, tabs, on, onPick, idFor }: { label: string; tabs: readonly { id: T; name: string }[]; on: T; onPick: (tab: T) => void; /** The panel they change. */ idFor: string }) {
  return (
    <div role="tablist" aria-label={label} className="grid gap-1 px-3 shadow-[inset_0_-6px_6px_-4px_rgba(0,0,0,.3)] xl:px-10" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 200px))` }}>
      {tabs.map(({ id, name }, i) => (
        <button
          key={id} type="button" role="tab" aria-selected={id === on} aria-controls={idFor} tabIndex={id === on ? 0 : -1} onClick={() => onPick(id)}
          onKeyDown={(e) => {
            const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            const next = (i + step + tabs.length) % tabs.length;
            onPick(tabs[next].id);
            (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
          }}
          className={`relative flex min-h-11 cursor-pointer items-center justify-center type-chip ${id === on ? "rounded-t-xl bg-page text-ink shadow-[0_-1px_3px_rgba(0,0,0,.3),0_-1px_2px_rgba(0,0,0,.2)] [clip-path:inset(-8px_-13px_0_-13px)]" : "text-quiet"}`}
        >
          {id === on && <Foot side="left" />}
          {name}
          {id === on && (
            <svg aria-hidden="true" width="58" height="7" viewBox="0 0 58 7" className="absolute bottom-[3px] left-1/2 -translate-x-1/2">
              <path d="M2 4.5C11 2.6 21 5.2 30 3.6S48 2.4 56 3.2" fill="none" stroke="var(--color-pen-text)" strokeWidth="3" strokeLinecap="round" />
            </svg>
          )}
          {id === on && <Foot side="right" />}
        </button>
      ))}
    </div>
  );
}

const Foot = ({ side }: { side: "left" | "right" }) => (
  <span
    aria-hidden="true" className={`pointer-events-none absolute bottom-0 size-[13px] ${side === "left" ? "-left-3" : "-right-3"}`}
    style={{ background: `radial-gradient(circle at ${side === "left" ? 0 : "100%"} 0, transparent 8px, color-mix(in srgb, var(--color-ink) 18%, transparent) 11.5px, var(--color-page) 12px)` }}
  />
);
