import { GameScreen } from "@/components/play/GameScreen";

export default async function GamePage({ params }: { params: Promise<{ gameId: string }> }) {
  return <GameScreen gameId={(await params).gameId} />;
}
