"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { useAuthUser } from "@/lib/auth-context";
import { unsavedOnPhone } from "@/lib/entrySaver";
import { createClient } from "@/lib/supabase";
import { trpc } from "@/lib/trpc-client";
import { unsavedWords, YOU_WORD } from "@/lib/vocabulary";
import { HOME } from "./paths";
import { TabScreen } from "./TabScreen";

/** You, at /you: a name and Sign out, until its own phase. */
export function YouScreen() {
  const user = useAuthUser();
  const router = useRouter();
  const { data: me } = trpc.users.getMe.useQuery(undefined, { enabled: !!user });
  const [unsaved, setUnsaved] = useState(0);
  const signOut = useMutation({
    mutationFn: async () => {
      const { error } = await createClient().auth.signOut();
      if (error) throw error;
    },
    onSuccess: () => {
      router.replace(HOME);
      router.refresh();
    },
  });
  const ask = () => {
    const count = user ? unsavedOnPhone(user.id, localStorage) : 0;
    setUnsaved(count);
    if (!count) signOut.mutate();
  };
  const busy = signOut.isPending || signOut.isSuccess;
  return (
    <TabScreen tab="you">
      <div className="flex w-full max-w-[680px] flex-col gap-4 max-xl:mx-auto">
        <h1 className="px-1 pt-1 type-headline break-words">{me?.name}</h1>
        {unsaved > 0 ? (
          <ConfirmCard question={unsavedWords(unsaved)} line={YOU_WORD.unsavedLine} action={YOU_WORD.signOut} busy={busy} onConfirm={() => signOut.mutate()} onCancel={() => setUnsaved(0)} />
        ) : (
          <Button kind="outline" size="full" disabled={busy || !user} onClick={ask}>{YOU_WORD.signOut}</Button>
        )}
      </div>
    </TabScreen>
  );
}
