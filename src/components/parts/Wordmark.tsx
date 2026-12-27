/** `ds.wordmark`: PMDF and its blank, for the top of a band. */
export function Wordmark({ size = 26 }: { size?: number }) {
  return (
    <span role="img" aria-label="PMDF" className="inline-flex items-start text-paper">
      {/* art: the logo's own letters, not a text role */}
      <span aria-hidden="true" className="type-step" style={{ fontSize: size }}>PMDF</span>
      <svg aria-hidden="true" width="24" height="11" viewBox="0 0 24 11" className="ml-[5px]" style={{ marginTop: Math.round(size * 0.7) }}>
        <path d="M2.55 5.68 C4.3 5.17 8.2 5.93 12.5 5.55 S20.2 5.17 21.45 5.68" fill="none" stroke="var(--color-pen)" strokeWidth="2.55" strokeLinecap="round" />
      </svg>
    </span>
  );
}
