import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import Script from "next/script";
import { Providers } from "@/lib/providers";
import { SiteFooter } from "@/components/SiteFooter";
import { INSTALL_CAPTURE_SCRIPT } from "@/lib/pwaInstall";
import { siteUrl } from "@/lib/siteUrl";
import "./globals.css";

/** The one face (TYPOGRAPHY.md section 1): normal width for text, condensed for scores and labels. */
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", variable: "--font-archivo" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "BuddyTrip",
  description: "Group trip planning and competition app",
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.png', type: 'image/png' },
    ],
    // Proper brand-mark touch icon (PWA Phase 1) — replaces the old
    // precomposed file, which stays on disk for legacy crawler requests.
    apple: '/apple-touch-icon.png',
  },
  // iOS standalone (Home Screen) identity.
  //
  // `capable: true` does NOT emit `apple-mobile-web-app-capable`. Next 15.5.12's
  // `AppleWebAppMeta` emits the un-prefixed `mobile-web-app-capable` for it, and
  // the apple-prefixed string appears NOWHERE in `next/dist` — so this metadata
  // API cannot produce that tag at all. `tsc` is clean, the config reads
  // correctly, and the deployed `<head>` simply lacked it.
  //
  // CLAUDE.md #23: a declared behaviour the library does not deliver. The tell
  // was the same — the config says it arrived, the output says it didn't — and
  // the fix is the same: believe the output. The previous comment here asserted
  // the tag was present, which is how it went unnoticed.
  appleWebApp: {
    capable: true,
    title: "BuddyTrip",
  },
  // So the prefixed tag is set by hand, ALONGSIDE what the API emits. Both are
  // wanted: modern iOS reads `mobile-web-app-capable`, older versions and some
  // contexts still want the apple-prefixed one, and having both is the
  // documented safe state. Do not "de-duplicate" these — they are not duplicates.
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
};

// Browser and OS chrome color: Ink, like the app's own bands. A meta tag can't read a CSS variable, so it's typed.
export const viewport: Viewport = {
  themeColor: "#10121F",
  // WITHOUT this, iOS in standalone mode insets the layout viewport away from
  // the safe areas, and the region outside it — but inside the webview — is
  // painted with the BODY background. That was the reported "band" at the top
  // of every scoped route, and it took a colour diagnostic to find, because the
  // space is not in the DOM at all: no wrapper, padding or background could ever
  // have explained it (two rounds of theories tried).
  //
  // It also means every `env(safe-area-inset-*)` resolves to 0 until this is
  // set. Six rules in this codebase were written expecting real values and had
  // never once executed with one — see the PR for the audit of each.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={archivo.variable}>
      <body className="antialiased">
        {/* Capture beforeinstallprompt at the earliest possible point (before
            hydration) so the late-mounting install banner never misses it —
            PWA install follow-up. Runs on every route; the banner itself
            stays authenticated-only (inside TopNav). */}
        <Script id="bt-install-capture" strategy="beforeInteractive">
          {INSTALL_CAPTURE_SCRIPT}
        </Script>
        <Providers>
          {children}
          {/* Global legal footer — Privacy/Terms on every page incl. pre-auth
              login (Google verification). Hides itself on `/` (MarketingFooter
              carries the links there). */}
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
