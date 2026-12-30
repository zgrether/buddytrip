import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";

export default function InviteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <SiteFooter />
    </>
  );
}
