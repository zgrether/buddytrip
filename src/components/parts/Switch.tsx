/** `ds.switch`: on or off. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="-m-2.5 shrink-0 cursor-pointer p-2.5">
      <span className={`relative block h-[26px] w-11 rounded-full ${on ? "bg-pen" : "bg-line"}`}>
        <span className={`absolute top-[3px] size-5 rounded-full bg-card shadow-card-lift ${on ? "left-[21px]" : "left-[3px]"}`} />
      </span>
    </button>
  );
}
