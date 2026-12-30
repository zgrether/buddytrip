import Link from "next/link";

/**
 * v1's legal footer: Privacy and Terms, under the pages still in v1's look. A page that wants it draws it, so a screen of
 * the rebuild never has it (Zach, 30 Dec). First open has the same links of its own, which Google's sign-in review needs.
 */
export function SiteFooter() {
  const link: React.CSSProperties = {
    fontSize: 12,
    color: "var(--color-bt-text-dim)",
    textDecoration: "none",
  };
  return (
    <footer
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        padding: "18px 16px calc(18px + env(safe-area-inset-bottom))",
        borderTop: "1px solid var(--color-bt-subtle-border)",
      }}
    >
      <span style={{ fontSize: 12, color: "var(--color-bt-text-dim)" }}>© 2026 BuddyTrip</span>
      <Link href="/privacy" style={link}>Privacy</Link>
      <Link href="/terms" style={link}>Terms</Link>
    </footer>
  );
}
