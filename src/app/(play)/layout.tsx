import { Suspense, type ReactNode } from "react";

/** The rebuild's own screens. */
export default function PlayLayout({ children }: { children: ReactNode }) {
  return <Suspense>{children}</Suspense>;
}
