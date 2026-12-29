import { CrewScreen } from "@/components/play/CrewScreen";

export default async function CrewPage({ params }: { params: Promise<{ crewId: string }> }) {
  const { crewId } = await params;
  return <CrewScreen key={crewId} crewId={crewId} />;
}
