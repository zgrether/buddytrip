"use client";

import {
  QueryClient,
  QueryClientProvider,
  MutationCache,
  QueryCache,
} from "@tanstack/react-query";
import { httpBatchLink, httpLink, splitLink } from "@trpc/client";
import { useState } from "react";
import superjson from "superjson";
import { siteUrl } from "@/lib/siteUrl";
import { trpc } from "@/lib/trpc-client";
import { AuthProvider } from "@/lib/auth-context";
import { Toaster } from "@/components/Toaster";
import { SendWaiting } from "@/components/play/SendWaiting";
import { SignedOutWatch } from "@/components/play/SignedOutWatch";
import { ServiceWorkerRegistration } from "@/components/pwa/ServiceWorkerRegistration";
import { PwaEngagementTracker } from "@/components/pwa/PwaEngagementTracker";
import { showToast } from "@/lib/toast";
import { handleAuthExpiry, isUnauthorizedError } from "@/lib/authExpiry";
import { isConnectivityError, mutationErrorMessage, sayInWords } from "@/lib/mutationErrors";
import { pinHeaders } from "@/lib/apiFetch";
import { SHEET_WORD } from "@/lib/vocabulary";

const COULD_NOT_SAVE = "Couldn't save. Try again.";

/** In the browser a call goes to the page's own address. */
const apiBase = () => (typeof window !== "undefined" ? "" : siteUrl());

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        // EVERY failed mutation is surfaced, unless it opts out via
        // meta.suppressErrorToast (score/outcome writes do — they own per-cell
        // save UI).
        //
        // This used to toast ONLY connectivity failures, on the stated grounds
        // that "server-rejected mutations are handled at their call sites". For
        // the game lifecycle that was false: finalize / correct / re-lock all
        // sat behind empty `catch {}` blocks whose comments pointed back HERE.
        // Each comment delegated to the other and a server rejection reached
        // nobody — no toast, no message, no navigation. #784 made that
        // load-bearing by making `games.finish` throw on a failed results write,
        // converting a silent wrong success into a silent nothing.
        //
        // The default is now "say something", because the two failure modes are
        // not symmetric: a redundant toast beside a site's own inline error is
        // noise, and silence is a bug that looks exactly like success.
        mutationCache: new MutationCache({
          onError: (error, _vars, _ctx, mutation) => {
            const suppressed = (
              mutation.meta as { suppressErrorToast?: boolean } | undefined
            )?.suppressErrorToast;
            if (isUnauthorizedError(error)) {
              // Even where a screen says it itself: with the session over, the card by its button does (#1868).
              sayInWords(error);
              void handleAuthExpiry(true).then((session) => {
                if (session === "renewed") showToast(SHEET_WORD.notSaved);
                else if (session === "unknown") showToast(COULD_NOT_SAVE);
                else if (session === "public" && !suppressed) showToast(error.message);
              });
              return;
            }
            if (suppressed) return;
            showToast(
              isConnectivityError(error)
                ? COULD_NOT_SAVE
                : mutationErrorMessage(error)
            );
          },
        }),
        // A query that comes back UNAUTHORIZED (401) means the session died
        // out from under an in-flight poll. handleAuthExpiry self-heals a
        // recoverable session (one refresh) or, if it's truly gone, redirects
        // to /login so the poll loop tears down instead of firing forever
        // against a dead session (the mid-round silent-freeze bug).
        queryCache: new QueryCache({
          onError: (error) => {
            if (isUnauthorizedError(error)) {
              sayInWords(error);
              void handleAuthExpiry();
            }
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            // Supabase Realtime is the freshness source for live data —
            // window-focus refetch re-fired every stale shared query on each
            // tab return, duplicating coverage Realtime already provides.
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        /**
         * `games.configHash` gets its OWN un-batched link. Everything else keeps
         * batching.
         *
         * WHY. `httpBatchLink` groups every query that fires in the same tick into
         * one request, and **a batch resolves at the speed of its slowest member**.
         * `configHash` is a background sync probe (CLAUDE.md #16) — a fingerprint
         * polled every ~20s to notice another device's config change. Nothing
         * renders from it. But when it lands in the same tick as the queries a
         * surface actually needs, its latency becomes that surface's latency.
         *
         * Measured, opening a game's settings with `configHash` held for 20s:
         *   batched together → stepper paints at +21s
         *   split out        → stepper paints at +0.5s
         *
         * The coupling was always latent; it surfaced when the four-tab shell
         * started mounting a game panel's queries in one render pass instead of
         * two, which merged them into a single batch. Splitting the probe out
         * fixes the class rather than restoring the accidental tick ordering that
         * used to hide it — a slow `configHash` should never be able to hold up a
         * read someone is waiting on.
         *
         * Cost: one extra HTTP request per poll, on a request that was already
         * going out. Cheap for removing a whole category of head-of-line blocking.
         */
        splitLink({
          condition: (op) => op.path === "games.configHash",
          true: httpLink({
            url: `${apiBase()}/api/trpc`,
            transformer: superjson,
            headers: pinHeaders,
          }),
          false: httpBatchLink({
            url: `${apiBase()}/api/trpc`,
            transformer: superjson,
            headers: pinHeaders,
          }),
        }),
      ],
    })
  );

  return (
    <AuthProvider queryClient={queryClient}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          {children}
          <SendWaiting />
          <SignedOutWatch />
          <Toaster />
          <ServiceWorkerRegistration />
          <PwaEngagementTracker />
        </QueryClientProvider>
      </trpc.Provider>
    </AuthProvider>
  );
}
