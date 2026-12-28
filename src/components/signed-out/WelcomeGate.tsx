"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useFreeSheet } from "@/hooks/useFreeSheet";
import { useAuthUser } from "@/lib/auth-context";
import { isLater, isUnnamed, WELCOME } from "@/lib/welcome";

/** On Home: someone who left before saving their sheet or saying their name goes back to it. It asks no server. */
export function WelcomeGate() {
  const user = useAuthUser();
  const sheet = useFreeSheet();
  const router = useRouter();
  useEffect(() => {
    if (user && ((sheet && !isLater()) || isUnnamed())) router.replace(WELCOME);
  }, [user, sheet, router]);
  return null;
}
