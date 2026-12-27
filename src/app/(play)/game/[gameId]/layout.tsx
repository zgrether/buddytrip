import type { ReactNode } from "react";
import { GameProvider } from "@/components/play/GameProvider";

export default async function GameLayout({ children, params }: { children: ReactNode; params: Promise<{ gameId: string }> }) {
  return <GameProvider gameId={(await params).gameId}>{children}</GameProvider>;
}
