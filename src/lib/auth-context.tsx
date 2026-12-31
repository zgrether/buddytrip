"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { QueryClient } from "@tanstack/react-query";
import { handleAuthExpiry, mustStay, setNobody, signedInAgain } from "@/lib/authExpiry";
import { isSigningOut } from "@/lib/signOutHere";
import { isSignedOut } from "@/lib/signedOut";
import { createClient } from "@/lib/supabase";

const AuthContext = createContext<User | null>(null);

/** Whether the provider has completed initial auth resolution */
const AuthLoadedContext = createContext<boolean>(false);

export function AuthProvider({
  children,
  queryClient,
}: {
  children: React.ReactNode;
  queryClient: QueryClient;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    /** Whose page this is. */
    let whose: string | null = null;

    // getSession reads from local storage — instant, no network call
    supabase.auth.getSession().then(({ data: { session } }) => {
      whose ??= session?.user.id ?? null;
      setNobody(!whose);
      setUser(session?.user ?? null);
      setLoaded(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // It ended while they were in the middle of something: what's on the screen stays, with a card that says so (#1868).
      if (event === "SIGNED_OUT" && whose && !isSigningOut() && mustStay()) {
        setTimeout(() => void handleAuthExpiry());
        return;
      }
      if (session && isSignedOut()) {
        // Signed in again, in another tab. This page is still the first one's.
        if (session.user.id !== whose) return window.location.reload();
        signedInAgain();
        void queryClient.invalidateQueries();
      }
      whose = session?.user.id ?? null;
      setNobody(!whose);
      setUser(session?.user ?? null);
      setLoaded(true);

      if (event === "SIGNED_OUT") {
        queryClient.clear();
        // Nobody tapped Sign out here: it ended by itself, or in another tab. The screens have nobody to ask for now, so
        // nothing else would send them to sign in. Not from inside this callback, which the auth client waits for.
        if (!isSigningOut()) setTimeout(() => void handleAuthExpiry());
      }

      // NOTE: this used to consume a `pendingInviteToken` from sessionStorage
      // and re-navigate to /invite after sign-in. That hop is gone: the invite
      // destination now travels as `?next=` (login/page.tsx → /auth/callback),
      // which survives a confirmation email opened in a different tab, app, or
      // browser — the exact case sessionStorage cannot cross, and the one an
      // emailed invite always takes.
    });

    return () => subscription.unsubscribe();
  }, [queryClient]);

  return (
    <AuthContext.Provider value={user}>
      <AuthLoadedContext.Provider value={loaded}>
        {children}
      </AuthLoadedContext.Provider>
    </AuthContext.Provider>
  );
}

export function useAuthUser() {
  return useContext(AuthContext);
}

export function useAuthLoaded() {
  return useContext(AuthLoadedContext);
}
